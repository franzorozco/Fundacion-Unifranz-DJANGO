"""
Agentes especializados del módulo /colaboradores.

1. Agente de Salud del Roster (`analyze_collaborators_roster`):
   Analiza carga operativa, voluntarios ociosos disponibles, perfiles sin
   geolocalización/habilidades y brechas de habilidades frente a tareas y
   actividades abiertas.
2. Agente de Matchmaking por Colaborador (`match_collaborator_opportunities`):
   Evalúa tareas operativas y actividades de campaña abiertas para recomendar
   las mejores asignaciones para un colaborador según habilidades, ciudad,
   distancia Haversine, experiencia y disponibilidad.
3. Escáner Proactivo de Colaboradores (`run_collaborators_agents_scan`):
   Genera alertas proactivas en `AgentProactiveAlert` cuando hay sobrecarga o
   déficit crítico de habilidades en el roster.
"""
import math
import time
from collections import defaultdict

from django.contrib.auth import get_user_model

from agents.models import AgentExecutionTrace, AgentProactiveAlert
from campaigns.models import ActivityVolunteer, CampaignActivity
from task.models import Task, TaskVolunteer

User = get_user_model()

ACTIVE_TASK_STATUSES = (
    TaskVolunteer.VolunteerStatus.INVITED,
    TaskVolunteer.VolunteerStatus.PENDING,
    TaskVolunteer.VolunteerStatus.ACCEPTED,
    TaskVolunteer.VolunteerStatus.IN_PROGRESS,
)
ACTIVE_ACTIVITY_STATUSES = (
    ActivityVolunteer.Status.INVITED,
    ActivityVolunteer.Status.APPLIED,
    ActivityVolunteer.Status.APPROVED,
    ActivityVolunteer.Status.PRESENT,
)
OPEN_TASK_STATUSES = (Task.Status.OPEN, Task.Status.IN_PROGRESS)
OPEN_ACTIVITY_STATUSES = (
    CampaignActivity.ActivityStatus.PENDING,
    CampaignActivity.ActivityStatus.IN_PROGRESS,
    "active",
)


def _haversine_km(lat1, lng1, lat2, lng2):
    if None in (lat1, lng1, lat2, lng2):
        return None
    r = 6371.0
    p1 = math.radians(float(lat1))
    p2 = math.radians(float(lat2))
    dp = math.radians(float(lat2) - float(lat1))
    dl = math.radians(float(lng2) - float(lng1))
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(math.sqrt(a)), 1)


def _record_trace(agent_name, prompt_summary, output_summary, started_at):
    latency_ms = int((time.time() - started_at) * 1000)
    try:
        AgentExecutionTrace.objects.create(
            agent_name=agent_name,
            user_prompt=prompt_summary[:500],
            final_output=output_summary[:1000],
            latency_ms=latency_ms,
            success=True,
        )
    except Exception:
        pass


def analyze_collaborators_roster():
    started_at = time.time()
    volunteers = list(
        User.objects.filter(role__name__iexact="Voluntario", is_active=True)
        .select_related("profile")
        .prefetch_related("skills__skill", "availability", "donations")
        .order_by("id")
    )

    task_counts = defaultdict(int)
    for tv in TaskVolunteer.objects.filter(status__in=ACTIVE_TASK_STATUSES).values("volunteer_id"):
        task_counts[tv["volunteer_id"]] += 1

    act_counts = defaultdict(int)
    for av in ActivityVolunteer.objects.filter(status__in=ACTIVE_ACTIVITY_STATUSES).values("user_id"):
        act_counts[av["user_id"]] += 1

    overloaded = []
    idle_available = []
    incomplete_profiles = []
    available_skill_supply = defaultdict(int)
    verified_count = 0
    available_count = 0

    for u in volunteers:
        profile = getattr(u, "profile", None)
        is_avail = bool(profile.is_available) if profile else False
        if is_avail:
            available_count += 1
        if u.is_verified:
            verified_count += 1

        active_load = task_counts[u.id] + act_counts[u.id]
        skills = list(u.skills.all())
        full_name = f"{u.first_name or ''} {u.last_name or ''}".strip() or u.username

        if active_load >= 3:
            overloaded.append({
                "id": u.id,
                "name": full_name,
                "email": u.email,
                "active_assignments": active_load,
                "tasks": task_counts[u.id],
                "activities": act_counts[u.id],
                "available_hours_per_week": profile.available_hours_per_week if profile else 0,
            })

        if is_avail and active_load == 0:
            idle_available.append({
                "id": u.id,
                "name": full_name,
                "city": profile.ciudad if profile else "",
                "total_hours": profile.total_hours if profile else 0,
                "skills_count": len(skills),
            })

        missing_reasons = []
        if not profile or profile.lat is None or profile.lng is None:
            missing_reasons.append("Sin geolocalización")
        if len(skills) == 0:
            missing_reasons.append("Sin habilidades")
        if not (profile and profile.ciudad):
            missing_reasons.append("Sin ciudad")
        if missing_reasons:
            incomplete_profiles.append({
                "id": u.id,
                "name": full_name,
                "missing": missing_reasons,
            })

        if is_avail:
            for us in skills:
                available_skill_supply[us.skill.name] += 1

    # Demanda de habilidades en tareas y actividades abiertas
    demand_by_skill = defaultdict(int)
    open_tasks = list(
        Task.objects.filter(status__in=OPEN_TASK_STATUSES)
        .prefetch_related("required_skills")
    )
    for t in open_tasks:
        slots = max(0, (t.required_volunteers or 0) - (t.current_volunteers or 0))
        if slots > 0:
            for sk in t.required_skills.all():
                demand_by_skill[sk.name] += slots

    open_activities = list(
        CampaignActivity.objects.filter(status__in=OPEN_ACTIVITY_STATUSES)
        .prefetch_related("skill_requirements__skill")
    )
    for act in open_activities:
        slots = max(0, (act.required_volunteers or 0) - (act.assigned_volunteers or 0))
        if slots > 0:
            for req in act.skill_requirements.all():
                demand_by_skill[req.skill.name] += slots

    skill_gaps = []
    for skill_name, needed in demand_by_skill.items():
        supply = available_skill_supply.get(skill_name, 0)
        if supply < needed:
            skill_gaps.append({
                "skill": skill_name,
                "needed_slots": needed,
                "available_volunteers": supply,
                "deficit": needed - supply,
            })
    skill_gaps.sort(key=lambda x: x["deficit"], reverse=True)

    total = len(volunteers)
    score = 100
    if total == 0:
        score = 25
    else:
        score -= min(25, len(overloaded) * 8)
        score -= min(25, len(skill_gaps) * 6)
        incomplete_ratio = len(incomplete_profiles) / total
        score -= int(incomplete_ratio * 25)
        if available_count == 0:
            score -= 20
    score = max(10, min(100, score))

    if score >= 80:
        level, label = "low", "Roster Saludable"
    elif score >= 60:
        level, label = "medium", "Atención Moderada"
    elif score >= 40:
        level, label = "high", "Riesgo Operativo"
    else:
        level, label = "critical", "Estado Crítico"

    recommendations = []
    if idle_available:
        recommendations.append(
            f"Hay {len(idle_available)} voluntarios disponibles sin asignaciones activas; puedes convocarlos con Match IA."
        )
    if skill_gaps:
        top_skills = ", ".join(g["skill"] for g in skill_gaps[:3])
        recommendations.append(
            f"Déficit de cobertura en habilidades clave: {top_skills}. Prioriza certificar o reclutar en estas áreas."
        )
    if overloaded:
        recommendations.append(
            f"{len(overloaded)} colaboradores tienen 3 o más asignaciones simultáneas; redistribuye carga para evitar desgaste."
        )
    if incomplete_profiles:
        recommendations.append(
            f"{len(incomplete_profiles)} perfiles carecen de geolocalización o habilidades para ruteo inteligente."
        )

    payload = {
        "total_volunteers": total,
        "available_volunteers": available_count,
        "verified_volunteers": verified_count,
        "health_score": score,
        "health_level": level,
        "health_label": label,
        "overloaded": overloaded[:10],
        "idle_available": idle_available[:12],
        "incomplete_profiles": incomplete_profiles[:12],
        "skill_gaps": skill_gaps[:10],
        "recommendations": recommendations,
    }
    _record_trace(
        "collaborators_roster_agent",
        "Análisis de salud del roster de colaboradores",
        f"Score {score}/100 ({label}) - {total} voluntarios, {len(skill_gaps)} brechas",
        started_at,
    )
    return payload


def match_collaborator_opportunities(user_id):
    started_at = time.time()
    user = (
        User.objects.select_related("profile")
        .prefetch_related("skills__skill")
        .get(pk=user_id)
    )
    profile = getattr(user, "profile", None)
    user_skills = {us.skill_id: us for us in user.skills.all()}
    user_city = (profile.ciudad or "").strip().lower() if profile else ""
    u_lat = profile.lat if profile else None
    u_lng = profile.lng if profile else None
    max_km = (profile.max_distance_km or 15) if profile else 15

    existing_task_ids = set(
        TaskVolunteer.objects.filter(volunteer=user).values_list("task_id", flat=True)
    )
    existing_act_ids = set(
        ActivityVolunteer.objects.filter(user=user).values_list("activity_id", flat=True)
    )

    opportunities = []

    # 1. Tareas abiertas
    tasks = (
        Task.objects.filter(status__in=OPEN_TASK_STATUSES)
        .exclude(id__in=existing_task_ids)
        .prefetch_related("required_skills")
        .select_related("campaign")
    )
    for t in tasks:
        slots_left = max(0, (t.required_volunteers or 0) - (t.current_volunteers or 0))
        if slots_left <= 0:
            continue

        score = 35
        reasons = []
        req_skills = list(t.required_skills.all())
        if req_skills:
            matched = [sk for sk in req_skills if sk.id in user_skills]
            ratio = len(matched) / len(req_skills)
            score += int(ratio * 40)
            if matched:
                reasons.append(f"Coincide en {len(matched)}/{len(req_skills)} habilidades")
                if any(user_skills[sk.id].is_certified for sk in matched):
                    score += 8
                    reasons.append("Habilidad certificada")
        else:
            score += 20
            reasons.append("No exige habilidades técnicas específicas")

        t_city = (t.city or "").strip().lower()
        if user_city and t_city and user_city == t_city:
            score += 15
            reasons.append(f"Misma ciudad ({t.city})")

        if t.priority in (Task.Priority.URGENT, Task.Priority.HIGH):
            score += 10
            reasons.append(f"Prioridad {t.get_priority_display()}")

        if profile and profile.is_available:
            score += 5
        else:
            score -= 15
            reasons.append("Actualmente marcado como ocupado")

        opportunities.append({
            "kind": "task",
            "id": t.id,
            "title": t.title,
            "context": t.campaign.title if t.campaign else "Tarea Operativa",
            "city": t.city or "Sin ciudad",
            "priority": t.priority,
            "slots_left": slots_left,
            "score": max(5, min(100, score)),
            "reasons": reasons,
        })

    # 2. Actividades de campaña abiertas
    activities = (
        CampaignActivity.objects.filter(status__in=OPEN_ACTIVITY_STATUSES)
        .exclude(id__in=existing_act_ids)
        .select_related("campaign", "location")
        .prefetch_related("skill_requirements__skill")
    )
    for act in activities:
        slots_left = max(0, (act.required_volunteers or 0) - (act.assigned_volunteers or 0))
        if slots_left <= 0:
            continue

        score = 35
        reasons = []
        req_skills = list(act.skill_requirements.all())
        if req_skills:
            matched = [rs for rs in req_skills if rs.skill_id in user_skills]
            ratio = len(matched) / len(req_skills)
            score += int(ratio * 38)
            if matched:
                reasons.append(f"Coincide en {len(matched)}/{len(req_skills)} habilidades")
        else:
            score += 20
            reasons.append("Actividad abierta a todo perfil")

        loc = getattr(act, "location", None)
        act_city = (loc.city or "") if loc else ""
        dist = _haversine_km(u_lat, u_lng, loc.latitude if loc else None, loc.longitude if loc else None)
        if dist is not None:
            if dist <= max_km:
                score += 17
                reasons.append(f"A {dist} km (dentro de su radio)")
            else:
                score += 4
                reasons.append(f"Distancia {dist} km")
        elif user_city and act_city and user_city == act_city.strip().lower():
            score += 15
            reasons.append(f"Misma ciudad ({act_city})")

        if act.is_urgent or (act.priority or 1) >= 3:
            score += 10
            reasons.append("Actividad prioritaria/urgente")

        if profile and profile.is_available:
            score += 5
        else:
            score -= 15
            reasons.append("Actualmente marcado como ocupado")

        opportunities.append({
            "kind": "activity",
            "id": act.id,
            "title": act.title,
            "context": act.campaign.title if act.campaign else "Campaña",
            "city": act_city or "Sin ciudad",
            "priority": "urgent" if act.is_urgent else "medium",
            "slots_left": slots_left,
            "score": max(5, min(100, score)),
            "reasons": reasons,
        })

    opportunities.sort(key=lambda o: o["score"], reverse=True)
    full_name = f"{user.first_name or ''} {user.last_name or ''}".strip() or user.username
    result = {
        "collaborator_id": user.id,
        "collaborator_name": full_name,
        "is_available": bool(profile.is_available) if profile else False,
        "city": profile.ciudad if profile else "",
        "opportunities": opportunities[:15],
    }
    _record_trace(
        "collaborator_match_agent",
        f"Match de oportunidades para colaborador #{user.id} ({full_name})",
        f"{len(opportunities)} oportunidades evaluadas",
        started_at,
    )
    return result


def run_collaborators_agents_scan():
    roster = analyze_collaborators_roster()
    alerts_created = 0

    if roster["skill_gaps"]:
        top = roster["skill_gaps"][0]
        _, created = AgentProactiveAlert.objects.get_or_create(
            alert_type="collaborator_skill_gap",
            target_type="skill",
            target_id=0,
            is_resolved=False,
            defaults={
                "severity": "high" if top["deficit"] >= 3 else "medium",
                "title": f"Déficit de habilidad en colaboradores: {top['skill']}",
                "message": (
                    f"Se necesitan {top['needed_slots']} cupos con habilidad '{top['skill']}' "
                    f"y solo hay {top['available_volunteers']} voluntarios disponibles."
                ),
            },
        )
        if created:
            alerts_created += 1

    if roster["overloaded"]:
        _, created = AgentProactiveAlert.objects.get_or_create(
            alert_type="collaborator_overload",
            target_type="user",
            target_id=roster["overloaded"][0]["id"],
            is_resolved=False,
            defaults={
                "severity": "medium",
                "title": f"Sobrecarga operativa en {len(roster['overloaded'])} colaborador(es)",
                "message": (
                    f"{roster['overloaded'][0]['name']} tiene "
                    f"{roster['overloaded'][0]['active_assignments']} asignaciones activas simultáneas."
                ),
            },
        )
        if created:
            alerts_created += 1

    return {
        "roster": roster,
        "alerts_created": alerts_created,
    }

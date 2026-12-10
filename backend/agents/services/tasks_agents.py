"""
Agentes especializados del módulo /tasks.

1. Agente de Salud y Cobertura Operativa de Tareas (`analyze_tasks_health`):
   - Evalúa tareas abiertas y en progreso para detectar:
     a) Tareas urgentes o con fecha límite/programada próxima y déficit de voluntarios.
     b) Postulantes en estado `pending` esperando aprobación.
     c) Habilidades con mayor déficit frente a voluntarios disponibles.
     d) Tareas vencidas (deadline pasado y aún abiertas).
   - Registra trazas en `AgentExecutionTrace`.

2. Escáner Proactivo de Tareas (`run_tasks_agents_scan`):
   - Genera alertas en `AgentProactiveAlert` para tareas críticas sin cobertura.
"""
import time
from collections import defaultdict
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone

from agents.models import AgentExecutionTrace, AgentProactiveAlert
from task.models import Task, TaskVolunteer

User = get_user_model()

ACTIVE_TASK_STATUSES = (Task.Status.OPEN, Task.Status.IN_PROGRESS)


def _record_trace(agent_name, prompt, output, started_at):
    try:
        AgentExecutionTrace.objects.create(
            agent_name=agent_name,
            user_prompt=prompt[:500],
            final_output=output[:1000],
            latency_ms=int((time.time() - started_at) * 1000),
            success=True,
        )
    except Exception:
        pass


def analyze_tasks_health():
    started_at = time.time()
    now = timezone.now()
    soon = now + timedelta(hours=48)

    all_tasks = list(
        Task.objects.prefetch_related("required_skills", "volunteers__volunteer")
        .select_related("campaign")
        .order_by("-created_at")
    )
    active_tasks = [t for t in all_tasks if t.status in ACTIVE_TASK_STATUSES]

    available_volunteers = list(
        User.objects.filter(
            role__name__iexact="Voluntario",
            is_active=True,
            profile__is_available=True,
        ).prefetch_related("skills__skill")
    )
    skill_supply = defaultdict(int)
    for v in available_volunteers:
        for us in v.skills.all():
            skill_supply[us.skill.name] += 1

    understaffed = []
    overdue = []
    pending_reviews = []
    skill_demand = defaultdict(int)
    total_slots_needed = 0
    total_slots_filled = 0

    for t in active_tasks:
        req = t.required_volunteers or 0
        cur = t.current_volunteers or 0
        total_slots_needed += req
        total_slots_filled += min(req, cur)

        deficit = max(0, req - cur)
        is_soon = bool(
            (t.deadline and t.deadline <= soon)
            or (t.scheduled_date and t.scheduled_date <= soon)
        )
        is_overdue = bool(t.deadline and t.deadline < now)

        if is_overdue:
            overdue.append({
                "id": t.id,
                "title": t.title,
                "city": t.city or "Sin ciudad",
                "priority": t.priority,
                "deadline": t.deadline,
                "deficit": deficit,
            })

        if deficit > 0:
            for sk in t.required_skills.all():
                skill_demand[sk.name] += deficit

            if t.priority in (Task.Priority.URGENT, Task.Priority.HIGH) or is_soon:
                understaffed.append({
                    "id": t.id,
                    "title": t.title,
                    "city": t.city or "Sin ciudad",
                    "priority": t.priority,
                    "current_volunteers": cur,
                    "required_volunteers": req,
                    "deficit": deficit,
                    "is_soon": is_soon,
                    "campaign": t.campaign.title if t.campaign else None,
                })

        pending_cnt = sum(
            1 for v in t.volunteers.all() if v.status == TaskVolunteer.VolunteerStatus.PENDING
        )
        if pending_cnt > 0:
            pending_reviews.append({
                "id": t.id,
                "title": t.title,
                "pending_count": pending_cnt,
            })

    skill_gaps = []
    for sk_name, needed in skill_demand.items():
        sup = skill_supply.get(sk_name, 0)
        if sup < needed:
            skill_gaps.append({
                "skill": sk_name,
                "needed": needed,
                "available": sup,
                "deficit": needed - sup,
            })
    skill_gaps.sort(key=lambda x: x["deficit"], reverse=True)

    coverage_pct = round((total_slots_filled / total_slots_needed) * 100, 1) if total_slots_needed > 0 else 100.0
    score = 100
    score -= min(30, len(overdue) * 10)
    score -= min(30, len(understaffed) * 6)
    score -= min(20, len(pending_reviews) * 4)
    score -= min(20, len(skill_gaps) * 5)
    score = max(10, min(100, score))

    if score >= 80:
        level, label = "low", "Operación Saludable"
    elif score >= 60:
        level, label = "medium", "Atención Moderada"
    elif score >= 40:
        level, label = "high", "Riesgo de Cobertura"
    else:
        level, label = "critical", "Estado Crítico"

    recommendations = []
    if pending_reviews:
        total_p = sum(x["pending_count"] for x in pending_reviews)
        recommendations.append(
            f"Hay {total_p} postulante(s) pendientes en {len(pending_reviews)} tarea(s); revísalos para cubrir cupos."
        )
    if understaffed:
        recommendations.append(
            f"{len(understaffed)} tarea(s) prioritarias o próximas tienen déficit de voluntarios; usa 'Sugerir Voluntarios IA'."
        )
    if overdue:
        recommendations.append(
            f"{len(overdue)} tarea(s) superaron su fecha límite; reprograma o marca como completadas/canceladas."
        )
    if skill_gaps:
        top_sk = ", ".join(g["skill"] for g in skill_gaps[:3])
        recommendations.append(f"Habilidades con déficit en tareas abiertas: {top_sk}.")
    if not recommendations:
        recommendations.append("Todas las tareas activas cuentan con cobertura y plazos bajo control.")

    payload = {
        "total_tasks": len(all_tasks),
        "active_tasks": len(active_tasks),
        "coverage_pct": coverage_pct,
        "health_score": score,
        "health_level": level,
        "health_label": label,
        "understaffed": understaffed[:10],
        "overdue": overdue[:10],
        "pending_reviews": pending_reviews[:10],
        "skill_gaps": skill_gaps[:8],
        "recommendations": recommendations,
    }
    _record_trace(
        "tasks_health_agent",
        "Análisis de salud y cobertura operativa de tareas",
        f"Score {score}/100 ({label}) · Cobertura {coverage_pct}% · {len(understaffed)} con déficit",
        started_at,
    )
    return payload


def run_tasks_agents_scan():
    health = analyze_tasks_health()
    alerts_created = 0

    for item in health["understaffed"][:3]:
        _, created = AgentProactiveAlert.objects.get_or_create(
            alert_type="task_coverage_gap",
            target_type="task",
            target_id=item["id"],
            is_resolved=False,
            defaults={
                "severity": "high" if item["priority"] == "urgent" or item["is_soon"] else "medium",
                "title": f"Déficit de voluntarios en tarea '{item['title']}'",
                "message": (
                    f"Tiene {item['current_volunteers']}/{item['required_volunteers']} voluntarios "
                    f"(faltan {item['deficit']})."
                ),
            },
        )
        if created:
            alerts_created += 1

    return {
        "health": health,
        "alerts_created": alerts_created,
    }

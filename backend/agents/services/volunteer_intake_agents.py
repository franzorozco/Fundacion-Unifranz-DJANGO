"""
Agentes Especializados del Módulo /volunteer-requests (Admisión de Voluntarios).

Implementan evaluación multi-criterio, detección de riesgos operativos/médicos/SLA y
matching de onboarding sin depender de un LLM:

1. Agente Evaluador de Idoneidad y Screening (`rank_volunteer_applications`):
   Puntúa (0-100) cada postulación considerando completitud documental/legal, experiencia y
   ocupación con detección automática de áreas/habilidades, calidad de motivación/disponibilidad
   y ajuste geográfico frente al déficit real de voluntarios en su ciudad.
2. Agente Detector de Riesgos, Salud y SLA (`detect_volunteer_intake_risks`):
   Identifica postulaciones estancadas >48h en pendiente, declaraciones de salud que requieren
   asignación ligera/administrativa, documentación faltante o menores de edad.
3. Agente de Onboarding Inmediato (`recommend_onboarding_for_application`):
   Cruza ciudad, disponibilidad y habilidades inferidas del postulante contra tareas abiertas
   y actividades de campaña próximas para acelerar su primera asignación.
"""
from datetime import date, timedelta
from django.utils import timezone

from agents.models import AgentActionProposal, AgentProactiveAlert
from agents.services.action_executor import serialize_proposal
from agents.services.campaign_agents import _create_unique_proposal
from agents.services.embeddings import normalize_text, tokenize_spanish
from agents.services.inventory_agents import _clamp
from campaigns.models import CampaignActivity
from task.models import Task
from volunteer.models import VolunteerApplication

SKILL_KEYWORDS = {
    "Primeros Auxilios / Salud": {"enfermeria", "medico", "salud", "auxilios", "paramedico", "farmacia", "cruz", "roja"},
    "Logística y Transporte": {"logistica", "almacen", "inventario", "chofer", "conducir", "distribucion", "carga", "camion"},
    "Educación y Niñez": {"docente", "profesor", "educacion", "ninos", "pedagogia", "taller", "escuela", "tutor"},
    "Cocina y Alimentación": {"cocina", "nutricion", "alimentos", "comedor", "gastronomia", "viveres"},
    "Tecnología y Coordinación": {"sistemas", "administracion", "contabilidad", "comunicacion", "redes", "organizacion"},
}


def _compute_city_volunteer_demand() -> dict:
    """Calcula déficit de cupos de voluntarios por ciudad normalizada desde tareas y actividades activas."""
    demand = {}
    open_tasks = Task.objects.filter(
        is_deleted=False,
        is_active=True,
        status__in=[Task.Status.OPEN, Task.Status.IN_PROGRESS],
    )
    for t in open_tasks:
        gap = max(0, (t.required_volunteers or 0) - (t.current_volunteers or 0))
        if gap <= 0:
            continue
        city_key = normalize_text(t.city or "").strip()
        if city_key:
            demand[city_key] = demand.get(city_key, 0) + gap

    open_acts = CampaignActivity.objects.filter(
        status__in=[CampaignActivity.ActivityStatus.PENDING, CampaignActivity.ActivityStatus.IN_PROGRESS]
    ).select_related("campaign", "location")
    for act in open_acts:
        gap = max(0, (act.required_volunteers or 0) - (act.assigned_volunteers or 0))
        if gap <= 0:
            continue
        loc = getattr(act, "location", None)
        city_raw = (loc.city if loc and loc.city else act.campaign.city) or ""
        city_key = normalize_text(city_raw).strip()
        if city_key:
            demand[city_key] = demand.get(city_key, 0) + gap

    return demand


def _infer_skills(application: VolunteerApplication) -> list:
    tokens = set(tokenize_spanish(f"{application.ocupacion} {application.experiencia} {application.motivacion}"))
    detected = []
    for label, kw_set in SKILL_KEYWORDS.items():
        if tokens & kw_set:
            detected.append(label)
    return detected or ["Apoyo General en Campo"]


def _age_years(birth_date) -> int:
    if not birth_date:
        return 0
    today = date.today()
    return today.year - birth_date.year - ((today.month, today.day) < (birth_date.month, birth_date.day))


def score_volunteer_application(app: VolunteerApplication, demand_by_city: dict = None, now=None) -> dict:
    now = now or timezone.now()
    demand_by_city = demand_by_city if demand_by_city is not None else _compute_city_volunteer_demand()
    reasons = []

    # A. Completitud documental y legal (0 - 25 pts)
    doc_pts = 0
    if app.accepted_terms and app.accepted_verification:
        doc_pts += 8
    if app.carnet_identidad:
        doc_pts += 8
    else:
        reasons.append("Falta adjuntar imagen/PDF de carnet de identidad.")
    if app.foto_actual:
        doc_pts += 4
    if (app.contacto_emergencia or "").strip() and (app.telefono_emergencia or "").strip():
        doc_pts += 5

    # B. Experiencia y perfil ocupacional (0 - 30 pts)
    exp_text = (app.experiencia or "").strip()
    detected_skills = _infer_skills(app)
    exp_pts = 10
    if len(exp_text) >= 60:
        exp_pts = 22
    elif len(exp_text) >= 20:
        exp_pts = 16
    if detected_skills and detected_skills[0] != "Apoyo General en Campo":
        exp_pts = min(30, exp_pts + 8)
        reasons.append(f"Áreas detectadas: {', '.join(detected_skills[:3])}.")

    # C. Motivación y disponibilidad (0 - 25 pts)
    mot_len = len((app.motivacion or "").strip())
    mot_pts = 15 if mot_len >= 60 else 11 if mot_len >= 25 else 6
    avail_pts = 10 if app.disponibilidad in (
        VolunteerApplication.Availability.WEEKENDS,
        VolunteerApplication.Availability.MORNING,
        VolunteerApplication.Availability.AFTERNOON,
    ) else 7
    comp_pts = mot_pts + avail_pts

    # D. Ajuste a demanda geográfica real (0 - 20 pts)
    city_key = normalize_text(app.ciudad or "").strip()
    city_gap = demand_by_city.get(city_key, 0)
    if city_gap >= 5:
        demand_pts = 20
        reasons.append(f"Alta demanda operativa en {app.ciudad} ({city_gap} cupos abiertos).")
    elif city_gap >= 1:
        demand_pts = 14
        reasons.append(f"Demanda activa en {app.ciudad} ({city_gap} cupo(s) abierto(s)).")
    else:
        demand_pts = 6

    total_score = int(_clamp(round(doc_pts + exp_pts + comp_pts + demand_pts), 0, 100))
    wait_hours = max((now - app.created_at).total_seconds() / 3600.0, 0.0) if app.created_at else 0.0
    age = _age_years(app.fecha_nacimiento)

    tier = "high" if total_score >= 75 else "medium" if total_score >= 55 else "low"
    recommended_action = (
        "Aprobar o agendar entrevista prioritaria"
        if total_score >= 75
        else "Pasar a revisión / entrevista estándar"
        if total_score >= 55
        else "Solicitar completar documentación o validar motivación"
    )

    return {
        "application_id": app.id,
        "full_name": f"{app.nombre} {app.apellido}".strip(),
        "email": app.user.email if app.user_id else "",
        "ciudad": app.ciudad,
        "ocupacion": app.ocupacion,
        "disponibilidad": app.disponibilidad,
        "status": app.status,
        "status_label": app.get_status_display(),
        "age": age,
        "has_health_note": bool((app.salud or "").strip()),
        "has_id_doc": bool(app.carnet_identidad),
        "wait_hours": round(wait_hours, 1),
        "suitability_score": total_score,
        "tier": tier,
        "detected_skills": detected_skills,
        "city_volunteer_gap": city_gap,
        "recommended_action": recommended_action,
        "breakdown": {
            "documentation": doc_pts,
            "experience_skills": exp_pts,
            "motivation_availability": comp_pts,
            "demand_fit": demand_pts,
        },
        "reasons": reasons,
    }


def rank_volunteer_applications(status_filter: str = "open", limit: int = 30) -> dict:
    qs = VolunteerApplication.objects.select_related("user").all()
    if status_filter == "open":
        qs = qs.filter(
            status__in=[
                VolunteerApplication.Status.PENDING,
                VolunteerApplication.Status.UNDER_REVIEW,
                VolunteerApplication.Status.INTERVIEW_SCHEDULED,
            ]
        )
    elif status_filter != "all":
        qs = qs.filter(status=status_filter)

    demand = _compute_city_volunteer_demand()
    now = timezone.now()
    scored = [score_volunteer_application(app, demand_by_city=demand, now=now) for app in qs]
    scored.sort(key=lambda x: x["suitability_score"], reverse=True)

    return {
        "count": len(scored),
        "high_fit_count": sum(1 for x in scored if x["suitability_score"] >= 75),
        "city_demand": demand,
        "applications": scored[:limit],
    }


def detect_volunteer_intake_risks(sla_hours: int = 48, limit: int = 25) -> dict:
    now = timezone.now()
    open_apps = list(
        VolunteerApplication.objects.select_related("user")
        .filter(
            status__in=[
                VolunteerApplication.Status.PENDING,
                VolunteerApplication.Status.UNDER_REVIEW,
                VolunteerApplication.Status.INTERVIEW_SCHEDULED,
            ]
        )
        .order_by("created_at")
    )

    sla_breaches = []
    health_alerts = []
    doc_alerts = []

    for app in open_apps:
        wait_h = max((now - app.created_at).total_seconds() / 3600.0, 0.0) if app.created_at else 0.0
        full_name = f"{app.nombre} {app.apellido}".strip()

        if app.status == VolunteerApplication.Status.PENDING and wait_h >= sla_hours:
            sla_breaches.append({
                "application_id": app.id,
                "full_name": full_name,
                "ciudad": app.ciudad,
                "wait_hours": round(wait_h, 1),
                "severity": "high" if wait_h >= 72 else "medium",
            })

        health_text = (app.salud or "").strip()
        if health_text and normalize_text(health_text) not in ("ninguna", "ninguno", "no", "sin observaciones", "sano", "buena"):
            health_alerts.append({
                "application_id": app.id,
                "full_name": full_name,
                "ciudad": app.ciudad,
                "health_note": health_text,
                "guidance": "Asignar tareas de coordinación, registro o logística ligera.",
            })

        age = _age_years(app.fecha_nacimiento)
        missing = []
        if not app.carnet_identidad:
            missing.append("Carnet de identidad")
        if not (app.accepted_terms and app.accepted_verification):
            missing.append("Consentimiento legal")
        if age and age < 18:
            missing.append(f"Menor de edad ({age} años - requiere tutor)")
        if missing:
            doc_alerts.append({
                "application_id": app.id,
                "full_name": full_name,
                "ciudad": app.ciudad,
                "issues": missing,
            })

    return {
        "sla_breaches": sla_breaches[:limit],
        "sla_breaches_count": len(sla_breaches),
        "health_alerts": health_alerts[:limit],
        "health_alerts_count": len(health_alerts),
        "doc_alerts": doc_alerts[:limit],
        "doc_alerts_count": len(doc_alerts),
    }


def recommend_onboarding_for_application(application: VolunteerApplication, limit: int = 5) -> dict:
    """Sugiere tareas abiertas y actividades de campaña compatibles para onboarding inmediato."""
    app_city = normalize_text(application.ciudad or "").strip()
    detected_skills = _infer_skills(application)
    profile_tokens = set(tokenize_spanish(f"{application.ocupacion} {application.experiencia} {application.ciudad}"))

    tasks_out = []
    for t in Task.objects.filter(
        is_deleted=False, is_active=True, status__in=[Task.Status.OPEN, Task.Status.IN_PROGRESS]
    ):
        gap = max(0, (t.required_volunteers or 0) - (t.current_volunteers or 0))
        if gap <= 0:
            continue
        score = 30
        reasons = []
        if normalize_text(t.city or "").strip() == app_city and app_city:
            score += 40
            reasons.append(f"Misma ciudad ({t.city}).")
        task_toks = set(tokenize_spanish(f"{t.title} {t.description}"))
        overlap = profile_tokens & task_toks
        if overlap:
            score += min(30, len(overlap) * 10)
            reasons.append(f"Afinidad temática: {', '.join(list(overlap)[:3])}.")
        tasks_out.append({
            "kind": "task",
            "id": t.id,
            "title": t.title,
            "city": t.city,
            "open_slots": gap,
            "match_score": int(_clamp(score, 0, 100)),
            "reasons": reasons or ["Cupo operativo disponible."],
        })

    acts_out = []
    for act in CampaignActivity.objects.filter(
        status__in=[CampaignActivity.ActivityStatus.PENDING, CampaignActivity.ActivityStatus.IN_PROGRESS]
    ).select_related("campaign", "location"):
        gap = max(0, (act.required_volunteers or 0) - (act.assigned_volunteers or 0))
        if gap <= 0:
            continue
        loc = getattr(act, "location", None)
        city_raw = (loc.city if loc and loc.city else act.campaign.city) or ""
        score = 30
        reasons = []
        if normalize_text(city_raw).strip() == app_city and app_city:
            score += 40
            reasons.append(f"Misma ciudad ({city_raw}).")
        act_toks = set(tokenize_spanish(f"{act.title} {act.description or ''} {act.campaign.title}"))
        overlap = profile_tokens & act_toks
        if overlap:
            score += min(30, len(overlap) * 10)
            reasons.append(f"Afinidad: {', '.join(list(overlap)[:3])}.")
        acts_out.append({
            "kind": "activity",
            "id": act.id,
            "title": act.title,
            "campaign_title": act.campaign.title,
            "city": city_raw,
            "open_slots": gap,
            "match_score": int(_clamp(score, 0, 100)),
            "reasons": reasons or ["Actividad de campaña con cupos."],
        })

    combined = sorted(tasks_out + acts_out, key=lambda x: x["match_score"], reverse=True)
    return {
        "application_id": application.id,
        "full_name": f"{application.nombre} {application.apellido}".strip(),
        "ciudad": application.ciudad,
        "detected_skills": detected_skills,
        "matches_count": len(combined),
        "recommendations": combined[:limit],
    }


def propose_approve_volunteer(application_id: int, user, reason: str = "") -> list:
    app = VolunteerApplication.objects.select_related("user").get(id=application_id)
    scored = score_volunteer_application(app)
    final_reason = reason.strip() or (
        f"Score de idoneidad {scored['suitability_score']}/100 en {app.ciudad}. "
        + " ".join(scored["reasons"][:2])
    )
    p = _create_unique_proposal(
        AgentActionProposal.ActionType.APPROVE_VOLUNTEER_APPLICATION,
        f"Aprobar postulación #{app.id}: {app.nombre} {app.apellido}",
        final_reason,
        {"application_id": app.id, "reason": final_reason},
        user,
        "volunteer_intake_agent",
        ["application_id"],
    )
    return [serialize_proposal(p)] if p else []


def run_volunteer_intake_agents_scan() -> dict:
    risks = detect_volunteer_intake_risks(sla_hours=48, limit=15)
    created_ids = []
    for item in risks["sla_breaches"]:
        title = f"Postulación voluntariado >48h sin revisar: #{item['application_id']}"
        if AgentProactiveAlert.objects.filter(title=title, is_resolved=False).exists():
            continue
        alert = AgentProactiveAlert.objects.create(
            severity=(
                AgentProactiveAlert.Severity.HIGH
                if item["severity"] == "high"
                else AgentProactiveAlert.Severity.MEDIUM
            ),
            category=AgentProactiveAlert.Category.VOLUNTEER,
            title=title,
            summary=(
                f"El postulante {item['full_name']} ({item['ciudad']}) lleva {item['wait_hours']}h "
                "esperando evaluación inicial. Revisar en /volunteer-requests."
            ),
            target_route="/volunteer-requests",
            metadata={"application_id": item["application_id"], "wait_hours": item["wait_hours"]},
        )
        created_ids.append(alert.id)
    return {"new_alerts_created": len(created_ids), "alert_ids": created_ids}

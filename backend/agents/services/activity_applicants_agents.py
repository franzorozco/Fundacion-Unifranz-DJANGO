"""
Agentes Especializados del Módulo /solicitudes (Postulantes a Actividades de Campaña).

Implementan selección óptima basada en perfil/habilidades/cupos, detección de
conflictos de horario y prevención de cuellos de botella operativos:

1. Agente de Selección Óptima y Balanceo por Actividad (`analyze_activity_applicants_queue`):
   Evalúa postulantes en estado `applied` agrupados por actividad con `VolunteerMatchingEngine`,
   calcula cupos disponibles reales, detecta traslapes horarios frente a otras actividades ya
   aprobadas y recomienda el conjunto óptimo de candidatos a aprobar.
2. Agente Detector de Riesgos y Cuellos de Botella (`detect_activity_applicant_risks`):
   Identifica actividades próximas (<72h) con postulantes pendientes, postulaciones estancadas
   >48h sin respuesta y choques de horario entre múltiples actividades.
"""
from datetime import timedelta
from django.utils import timezone

from agents.models import AgentActionProposal, AgentProactiveAlert
from agents.services.action_executor import serialize_proposal
from agents.services.campaign_agents import _create_unique_proposal
from agents.services.matching_engine import VolunteerMatchingEngine
from campaigns.models import ActivityVolunteer, CampaignActivity

ACTIVE_SLOT_STATUSES = (
    ActivityVolunteer.Status.APPROVED,
    ActivityVolunteer.Status.PRESENT,
    ActivityVolunteer.Status.COMPLETED,
)


def _times_overlap(a_start, a_end, b_start, b_end) -> bool:
    if not a_start or not b_start:
        return False
    a_e = a_end or (a_start + timedelta(hours=2))
    b_e = b_end or (b_start + timedelta(hours=2))
    return a_start < b_e and b_start < a_e


def _user_schedule_conflicts(user_id: int, target_activity: CampaignActivity, approved_by_user: dict) -> list:
    if not target_activity.start_time:
        return []
    conflicts = []
    for existing in approved_by_user.get(user_id, []):
        if existing.activity_id == target_activity.id:
            continue
        if _times_overlap(
            target_activity.start_time,
            target_activity.end_time,
            existing.activity.start_time,
            existing.activity.end_time,
        ):
            conflicts.append({
                "activity_id": existing.activity_id,
                "activity_title": existing.activity.title,
                "start_time": existing.activity.start_time.isoformat(),
            })
    return conflicts


def _build_approved_map() -> dict:
    by_user = {}
    approved = (
        ActivityVolunteer.objects.filter(status__in=[ActivityVolunteer.Status.APPROVED, ActivityVolunteer.Status.PRESENT])
        .select_related("activity")
    )
    for av in approved:
        by_user.setdefault(av.user_id, []).append(av)
    return by_user


def analyze_activity_applicants_queue(activity_id: int = None) -> dict:
    pending_qs = (
        ActivityVolunteer.objects.filter(status=ActivityVolunteer.Status.APPLIED)
        .select_related("user", "user__profile", "activity", "activity__campaign", "activity__location")
        .prefetch_related("user__skills", "activity__skill_requirements__skill")
        .order_by("applied_at")
    )
    if activity_id:
        pending_qs = pending_qs.filter(activity_id=activity_id)

    pending_list = list(pending_qs)
    if not pending_list:
        return {"activities_count": 0, "pending_total": 0, "queues": []}

    approved_by_user = _build_approved_map()
    by_activity = {}
    for av in pending_list:
        by_activity.setdefault(av.activity_id, []).append(av)

    queues = []
    for act_id, applicants in by_activity.items():
        activity = applicants[0].activity
        active_count = ActivityVolunteer.objects.filter(
            activity=activity, status__in=ACTIVE_SLOT_STATUSES
        ).count()
        remaining_slots = max(0, (activity.required_volunteers or 1) - active_count)

        engine = VolunteerMatchingEngine(activity, is_campaign_activity=True, evaluate_age=True)
        evaluated = []
        for av in applicants:
            ev = engine.evaluate_single(av.user, recommended_threshold=60, heading_style="campaign")
            conflicts = _user_schedule_conflicts(av.user_id, activity, approved_by_user)
            full_name = f"{av.user.first_name or ''} {av.user.last_name or ''}".strip() or av.user.username
            evaluated.append({
                "activity_volunteer_id": av.id,
                "user_id": av.user_id,
                "username": av.user.username,
                "full_name": full_name,
                "email": av.user.email,
                "applied_at": av.applied_at.isoformat() if av.applied_at else None,
                "match_score": ev["score"],
                "is_recommended": ev["is_recommended"],
                "reasoning": ev["reasoning"],
                "has_conflict": len(conflicts) > 0,
                "conflicts": conflicts,
            })

        # Priorizar sin conflicto y por mayor match score
        evaluated.sort(key=lambda x: (not x["has_conflict"], x["match_score"]), reverse=True)

        optimal_ids = [
            c["activity_volunteer_id"]
            for c in evaluated
            if not c["has_conflict"] and c["match_score"] >= 50
        ][:remaining_slots]

        queues.append({
            "activity_id": activity.id,
            "activity_title": activity.title,
            "campaign_title": activity.campaign.title if activity.campaign_id else None,
            "start_time": activity.start_time.isoformat() if activity.start_time else None,
            "required_volunteers": activity.required_volunteers,
            "active_volunteers": active_count,
            "remaining_slots": remaining_slots,
            "pending_count": len(evaluated),
            "optimal_recommended_ids": optimal_ids,
            "candidates": evaluated,
        })

    queues.sort(key=lambda q: (q["remaining_slots"] > 0, q["pending_count"]), reverse=True)
    return {
        "activities_count": len(queues),
        "pending_total": len(pending_list),
        "queues": queues,
    }


def detect_activity_applicant_risks(horizon_hours: int = 72, stale_hours: int = 48) -> dict:
    now = timezone.now()
    horizon_end = now + timedelta(hours=horizon_hours)
    pending = list(
        ActivityVolunteer.objects.filter(status=ActivityVolunteer.Status.APPLIED)
        .select_related("user", "activity", "activity__campaign")
        .order_by("applied_at")
    )

    approved_by_user = _build_approved_map()
    urgent_by_act = {}
    stale_applicants = []
    schedule_conflicts = []

    for av in pending:
        act = av.activity
        wait_h = max((now - av.applied_at).total_seconds() / 3600.0, 0.0) if av.applied_at else 0.0
        full_name = f"{av.user.first_name or ''} {av.user.last_name or ''}".strip() or av.user.username

        if act.start_time and now <= act.start_time <= horizon_end:
            entry = urgent_by_act.setdefault(
                act.id,
                {
                    "activity_id": act.id,
                    "activity_title": act.title,
                    "campaign_title": act.campaign.title if act.campaign_id else None,
                    "hours_to_start": round((act.start_time - now).total_seconds() / 3600.0, 1),
                    "pending_applicants": 0,
                },
            )
            entry["pending_applicants"] += 1

        if wait_h >= stale_hours:
            stale_applicants.append({
                "activity_volunteer_id": av.id,
                "volunteer_name": full_name,
                "activity_title": act.title,
                "wait_hours": round(wait_h, 1),
            })

        conflicts = _user_schedule_conflicts(av.user_id, act, approved_by_user)
        if conflicts:
            schedule_conflicts.append({
                "activity_volunteer_id": av.id,
                "volunteer_name": full_name,
                "target_activity": act.title,
                "conflicting_with": conflicts,
            })

    urgent_queues = sorted(urgent_by_act.values(), key=lambda x: x["hours_to_start"])
    return {
        "urgent_queues": urgent_queues,
        "urgent_count": len(urgent_queues),
        "stale_applicants": stale_applicants,
        "stale_count": len(stale_applicants),
        "schedule_conflicts": schedule_conflicts,
        "conflicts_count": len(schedule_conflicts),
    }


def propose_approve_activity_volunteer(activity_volunteer_id: int, user, reason: str = "") -> list:
    av = ActivityVolunteer.objects.select_related("user", "activity").get(id=activity_volunteer_id)
    final_reason = reason.strip() or (
        f"Candidato recomendado por Agente de Selección para '{av.activity.title}'."
    )
    p = _create_unique_proposal(
        AgentActionProposal.ActionType.APPROVE_ACTIVITY_VOLUNTEER,
        f"Aprobar a {av.user.username} en '{av.activity.title}'",
        final_reason,
        {"activity_volunteer_id": av.id, "reason": final_reason},
        user,
        "activity_applicants_agent",
        ["activity_volunteer_id"],
    )
    return [serialize_proposal(p)] if p else []


def run_solicitudes_agents_scan() -> dict:
    risks = detect_activity_applicant_risks(horizon_hours=48, stale_hours=48)
    created_ids = []
    for uq in risks["urgent_queues"]:
        title = f"Postulantes sin evaluar en actividad próxima: #{uq['activity_id']}"
        if AgentProactiveAlert.objects.filter(title=title, is_resolved=False).exists():
            continue
        alert = AgentProactiveAlert.objects.create(
            severity=AgentProactiveAlert.Severity.HIGH,
            category=AgentProactiveAlert.Category.CAMPAIGN,
            title=title,
            summary=(
                f"La actividad '{uq['activity_title']}' inicia en {uq['hours_to_start']}h y tiene "
                f"{uq['pending_applicants']} postulante(s) pendiente(s) de evaluación."
            ),
            target_route="/solicitudes",
            metadata={"activity_id": uq["activity_id"], "pending_applicants": uq["pending_applicants"]},
        )
        created_ids.append(alert.id)
    return {"new_alerts_created": len(created_ids), "alert_ids": created_ids}

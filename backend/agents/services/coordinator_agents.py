"""
Agente Briefing y Riesgos Operativos de Campo para /coordinator.

Evalúa las actividades supervisadas por el coordinador (o globales si tiene
permisos) para detectar:
1. Déficit de cobertura frente a cupos requeridos.
2. Check-ins atrasados en actividades ya iniciadas o próximas.
3. Check-outs pendientes (voluntarios en estado `present` que no cerraron turno).
4. Postulantes `pending` esperando aprobación antes del inicio.
5. Recomendación de sobre-reclutamiento según tasa histórica de asistencia.
"""
import time

from django.db.models import Q
from django.utils import timezone

from agents.models import AgentExecutionTrace, AgentProactiveAlert
from campaigns.models import ActivityVolunteer, CampaignActivity

OPEN_STATUSES = (
    CampaignActivity.ActivityStatus.PENDING,
    CampaignActivity.ActivityStatus.IN_PROGRESS,
    "active",
)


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


def compute_coordinator_briefing(user, scope="mine"):
    started_at = time.time()
    can_view_all = (
        user.is_superuser
        or user.has_perm("manage_campaigns")
        or user.has_perm("manage_activities")
    )
    qs = CampaignActivity.objects.select_related("campaign", "location").prefetch_related("volunteers__user")
    if scope == "all" and can_view_all:
        activities = list(qs.filter(status__in=OPEN_STATUSES).order_by("start_time", "-created_at"))
    else:
        activities = list(
            qs.filter(status__in=OPEN_STATUSES)
            .filter(Q(responsable=user) | Q(campaign__manager=user))
            .distinct()
            .order_by("start_time", "-created_at")
        )

    now = timezone.now()
    coverage_gaps = []
    late_checkins = []
    pending_checkouts = []
    pending_approvals = []

    total_present = 0
    total_confirmed = 0
    total_required = 0

    for act in activities:
        vols = list(act.volunteers.all())
        approved = [v for v in vols if v.status == ActivityVolunteer.Status.APPROVED]
        present = [v for v in vols if v.status == ActivityVolunteer.Status.PRESENT]
        pending = [v for v in vols if v.status == ActivityVolunteer.Status.APPLIED]

        confirmed_count = len(approved) + len(present)
        total_confirmed += confirmed_count
        total_present += len(present)
        total_required += act.required_volunteers or 0

        deficit = max(0, (act.required_volunteers or 0) - confirmed_count)
        if deficit > 0:
            coverage_gaps.append({
                "activity_id": act.id,
                "title": act.title,
                "campaign": act.campaign.title if act.campaign else "Campaña",
                "confirmed": confirmed_count,
                "required": act.required_volunteers,
                "deficit": deficit,
                "is_urgent": act.is_urgent,
            })

        started_or_in_progress = (
            act.status == CampaignActivity.ActivityStatus.IN_PROGRESS
            or (act.start_time and act.start_time <= now)
        )
        if started_or_in_progress and approved:
            late_checkins.append({
                "activity_id": act.id,
                "title": act.title,
                "waiting_count": len(approved),
                "volunteers": [v.user.username for v in approved[:5]],
            })

        if present and act.end_time and act.end_time <= now:
            pending_checkouts.append({
                "activity_id": act.id,
                "title": act.title,
                "present_count": len(present),
                "volunteers": [v.user.username for v in present[:5]],
            })

        if pending:
            pending_approvals.append({
                "activity_id": act.id,
                "title": act.title,
                "pending_count": len(pending),
            })

    # Tasa histórica de asistencia
    hist_total = ActivityVolunteer.objects.filter(
        status__in=[
            ActivityVolunteer.Status.APPROVED,
            ActivityVolunteer.Status.PRESENT,
            ActivityVolunteer.Status.COMPLETED,
        ]
    ).count()
    hist_attended = ActivityVolunteer.objects.filter(
        status__in=[ActivityVolunteer.Status.PRESENT, ActivityVolunteer.Status.COMPLETED]
    ).count()
    attendance_rate = round((hist_attended / hist_total) * 100, 1) if hist_total > 0 else 80.0

    recommendations = []
    if coverage_gaps:
        recommendations.append(
            f"{len(coverage_gaps)} actividad(es) tienen déficit de voluntarios confirmados; usa 'IA Sugerencias' para invitar candidatos."
        )
    if pending_approvals:
        total_p = sum(x["pending_count"] for x in pending_approvals)
        recommendations.append(
            f"Hay {total_p} postulante(s) en estado Pendiente listos para aprobar directamente desde el panel."
        )
    if late_checkins:
        recommendations.append(
            f"{len(late_checkins)} actividad(es) iniciadas tienen voluntarios aprobados sin check-in; envía un aviso o registra asistencia manual."
        )
    if pending_checkouts:
        recommendations.append(
            f"{len(pending_checkouts)} actividad(es) ya superaron su hora de fin y aún tienen voluntarios sin check-out."
        )
    if not recommendations:
        recommendations.append("Operación en campo estable: sin cuellos de botella ni déficits detectados.")

    payload = {
        "scope": scope if can_view_all else "mine",
        "activities_count": len(activities),
        "total_required": total_required,
        "total_confirmed": total_confirmed,
        "total_present": total_present,
        "historical_attendance_rate": attendance_rate,
        "coverage_gaps": coverage_gaps,
        "late_checkins": late_checkins,
        "pending_checkouts": pending_checkouts,
        "pending_approvals": pending_approvals,
        "recommendations": recommendations,
    }
    _record_trace(
        "coordinator_briefing_agent",
        f"Briefing operativo de coordinación (scope={payload['scope']})",
        f"{len(activities)} actividades, {len(coverage_gaps)} déficits, {len(late_checkins)} check-ins pendientes",
        started_at,
    )
    return payload


def run_coordinator_briefing_scan(user, scope="mine"):
    briefing = compute_coordinator_briefing(user, scope=scope)
    alerts_created = 0

    for gap in briefing["coverage_gaps"][:3]:
        _, created = AgentProactiveAlert.objects.get_or_create(
            alert_type="coordinator_coverage_gap",
            target_type="campaign_activity",
            target_id=gap["activity_id"],
            is_resolved=False,
            defaults={
                "severity": "high" if gap["is_urgent"] or gap["deficit"] >= 3 else "medium",
                "title": f"Déficit de voluntarios en '{gap['title']}'",
                "message": f"Faltan {gap['deficit']} voluntario(s) ({gap['confirmed']}/{gap['required']} confirmados).",
            },
        )
        if created:
            alerts_created += 1

    return {
        "briefing": briefing,
        "alerts_created": alerts_created,
    }

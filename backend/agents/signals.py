"""
Agentes Proactivos en Segundo Plano (Nivel 5) mediante Django Signals y escáner de anomalías.
Reacciona automáticamente a eventos críticos (solicitudes urgentes, donaciones con recojo,
tareas urgentes, reportes críticos) generando AgentProactiveAlert + AgentActionProposal
listas para aprobación en 1 clic por administradores o coordinadores.
"""
import logging
from datetime import date, timedelta
from django.db.models.signals import post_save
from django.dispatch import receiver
from django.utils import timezone
from django.contrib.auth import get_user_model

from aid_requests.models import HelpRequest, HelpRequestVerificationReport
from donations.models import Donation
from task.models import Task
from campaigns.models import Campaign
from users.models import Notification
from agents.models import AgentActionProposal, AgentProactiveAlert
from agents.services.action_executor import create_action_proposal

logger = logging.getLogger(__name__)
User = get_user_model()


def _notify_coordinators(title: str, message: str, notif_type: str = Notification.NotificationType.INFO):
    """Notifica a administradores y coordinadores activos."""
    try:
        staff_users = User.objects.filter(
            is_active=True
        ).filter(
            role__name__in=["Admin", "Administrador", "Coordinador"]
        ).distinct()[:10]
        if not staff_users:
            staff_users = User.objects.filter(is_superuser=True, is_active=True)[:5]

        notifications = [
            Notification(
                user=u,
                title=title[:255],
                message=message,
                notification_type=notif_type,
            )
            for u in staff_users
        ]
        if notifications:
            Notification.objects.bulk_create(notifications)
    except Exception as e:
        logger.warning("[ProactiveAgent] Error enviando notificaciones: %s", e)


@receiver(post_save, sender=HelpRequest)
def on_help_request_created(sender, instance: HelpRequest, created: bool, **kwargs):
    """
    Reacciona automáticamente al crearse una solicitud de ayuda para damnificados
    o con alta necesidad, proponiendo un verificador en la misma ciudad.
    """
    if not created:
        return
    try:
        is_disaster = instance.request_type == HelpRequest.RequestType.DISASTER_VICTIM
        severity = (
            AgentProactiveAlert.Severity.CRITICAL
            if is_disaster
            else AgentProactiveAlert.Severity.MEDIUM
        )

        # Buscar un verificador/voluntario disponible en la misma ciudad
        candidate_verifier = (
            User.objects.filter(
                is_active=True,
                role__name__in=["Supervisor", "Voluntario", "Coordinador"],
                profile__ciudad__iexact=instance.ciudad,
            )
            .select_related("profile")
            .first()
        )

        proposal = None
        if candidate_verifier:
            proposal = create_action_proposal(
                action_type=AgentActionProposal.ActionType.ASSIGN_VERIFIER_TO_HELP_REQUEST,
                title=f"Asignar verificador {candidate_verifier.email} a solicitud #{instance.id}",
                description=(
                    f"El agente proactivo detectó una nueva solicitud ('{instance.title}') en {instance.ciudad} "
                    f"y encontró a {candidate_verifier.email} disponible en la misma ciudad."
                ),
                payload={
                    "help_request_id": instance.id,
                    "verifier_email": candidate_verifier.email,
                    "reason": f"Verificador sugerido automáticamente por coincidencia de ciudad ({instance.ciudad}).",
                },
                proposed_by_agent="proactive_help_request_agent",
            )

        summary = (
            f"Nueva solicitud #{instance.id} ('{instance.title}') de {instance.contact_name} en {instance.ciudad} "
            f"[{instance.get_request_type_display()}]. "
            + (
                f"Se preparó una propuesta para asignar a {candidate_verifier.email} como verificador."
                if candidate_verifier
                else "No se encontró verificador automático en esa ciudad; requiere asignación manual."
            )
        )

        AgentProactiveAlert.objects.create(
            severity=severity,
            category=AgentProactiveAlert.Category.HELP_REQUEST,
            title=f"Nueva solicitud de ayuda #{instance.id}: {instance.title[:120]}",
            summary=summary,
            recommended_action_proposal=proposal,
            target_route="/requests-verification",
            metadata={"help_request_id": instance.id, "ciudad": instance.ciudad},
        )

        if is_disaster:
            _notify_coordinators(
                title=f"[IA Crítico] Solicitud de damnificado #{instance.id}",
                message=summary,
                notif_type=Notification.NotificationType.INFO,
            )
    except Exception as e:
        logger.warning("[ProactiveAgent] Error en señal HelpRequest: %s", e)


@receiver(post_save, sender=HelpRequestVerificationReport)
def on_verification_report_created(sender, instance: HelpRequestVerificationReport, created: bool, **kwargs):
    """
    Si un verificador reporta urgencia ALTA o CRÍTICA, el agente activa una alerta crítica
    recordando el SLA de 48 horas y propone aprobar/verificar la solicitud.
    """
    if not created:
        return
    try:
        if instance.urgency_level not in (
            HelpRequestVerificationReport.UrgencyLevel.HIGH,
            HelpRequestVerificationReport.UrgencyLevel.CRITICAL,
        ):
            return

        hr = instance.help_request
        proposal = None
        if instance.recommendation == HelpRequestVerificationReport.Recommendation.APPROVE and hr.status != HelpRequest.Status.VERIFIED:
            proposal = create_action_proposal(
                action_type=AgentActionProposal.ActionType.UPDATE_HELP_REQUEST_STATUS,
                title=f"Marcar solicitud #{hr.id} ('{hr.title}') como Verificada",
                description=(
                    f"Reporte de verificación con urgencia {instance.get_urgency_level_display()} "
                    f"y recomendación 'Aprobar'. SLA institucional: atender en máximo 48 horas."
                ),
                payload={
                    "help_request_id": hr.id,
                    "new_status": HelpRequest.Status.VERIFIED,
                    "reason": f"Verificación en sitio aprobada con urgencia {instance.get_urgency_level_display()}.",
                },
                proposed_by_agent="proactive_verification_agent",
            )

        summary = (
            f"La solicitud #{hr.id} ('{hr.title}') fue verificada con urgencia "
            f"{instance.get_urgency_level_display().upper()}. Según políticas institucionales debe atenderse en <= 48h."
        )

        AgentProactiveAlert.objects.create(
            severity=AgentProactiveAlert.Severity.CRITICAL,
            category=AgentProactiveAlert.Category.HELP_REQUEST,
            title=f"Urgencia {instance.get_urgency_level_display()}: Solicitud #{hr.id}",
            summary=summary,
            recommended_action_proposal=proposal,
            target_route="/requests-verification",
            metadata={"help_request_id": hr.id, "urgency": instance.urgency_level},
        )

        _notify_coordinators(
            title=f"[IA Urgente 48h] Solicitud #{hr.id} verificada",
            message=summary,
            notif_type=Notification.NotificationType.INFO,
        )
    except Exception as e:
        logger.warning("[ProactiveAgent] Error en señal HelpRequestVerificationReport: %s", e)


@receiver(post_save, sender=Task)
def on_urgent_task_created(sender, instance: Task, created: bool, **kwargs):
    """
    Cuando se crea una tarea URGENTE, el agente evalúa automáticamente al mejor voluntario
    disponible y crea una propuesta lista para invitarlo en 1 clic.
    """
    if not created or instance.priority != Task.Priority.URGENT:
        return
    try:
        from task.agents import VolunteerMatchmakerAgent

        volunteers = User.objects.filter(
            role__name__iexact="Voluntario",
            profile__is_available=True,
        ).select_related("profile").prefetch_related("skills__skill")

        best_candidate = None
        best_score = -1
        best_reasons = []
        matcher = VolunteerMatchmakerAgent(instance, volunteers, is_campaign_activity=False)
        for v in volunteers:
            score, reasons = matcher._score_volunteer(v)
            if score > best_score:
                best_score = score
                best_candidate = v
                best_reasons = reasons

        proposal = None
        if best_candidate and best_score >= 50:
            proposal = create_action_proposal(
                action_type=AgentActionProposal.ActionType.ASSIGN_VOLUNTEER_TO_TASK,
                title=f"Invitar a {best_candidate.email} a tarea urgente #{instance.id}",
                description=f"Mejor match automático ({best_score}%): {'; '.join(best_reasons)}",
                payload={
                    "task_id": instance.id,
                    "volunteer_email": best_candidate.email,
                    "reason": f"Recomendado automáticamente por el agente (Match {best_score}%).",
                },
                proposed_by_agent="proactive_task_agent",
            )

        summary = (
            f"Se creó la tarea URGENTE #{instance.id} ('{instance.title}'). "
            + (
                f"Mejor voluntario detectado: {best_candidate.email} (Match {best_score}%)."
                if best_candidate
                else "No hay voluntarios disponibles actualmente para cubrirla."
            )
        )

        AgentProactiveAlert.objects.create(
            severity=AgentProactiveAlert.Severity.HIGH,
            category=AgentProactiveAlert.Category.TASK,
            title=f"Tarea urgente #{instance.id} sin cubrir: {instance.title[:100]}",
            summary=summary,
            recommended_action_proposal=proposal,
            target_route="/tasks",
            metadata={"task_id": instance.id, "best_score": best_score},
        )
    except Exception as e:
        logger.warning("[ProactiveAgent] Error en señal Task: %s", e)


@receiver(post_save, sender=Donation)
def on_donation_created(sender, instance: Donation, created: bool, **kwargs):
    """
    Si ingresa una donación que requiere recojo o un aporte monetario alto sin campaña asignada,
    el agente genera una alerta proactiva (y propone vincularla a la campaña activa más rezagada).
    """
    if not created:
        return
    try:
        money = float(instance.money_amount or 0)
        if not instance.requires_pickup and money < 500:
            return

        proposal = None
        if money >= 500 and not instance.campaign_id:
            # Buscar campaña activa más rezagada con meta > 0
            lagging = None
            lowest_pct = 999.0
            for c in Campaign.objects.filter(status=Campaign.CampaignStatus.ACTIVE, goal_amount__gt=0):
                pct = float(c.progress_percentage())
                if pct < lowest_pct:
                    lowest_pct = pct
                    lagging = c

            if lagging:
                proposal = create_action_proposal(
                    action_type=AgentActionProposal.ActionType.LINK_DONATION_TO_CAMPAIGN,
                    title=f"Vincular donación #{instance.id} (${money:.2f}) a campaña '{lagging.title}'",
                    description=f"La campaña '{lagging.title}' es la más rezagada actualmente ({lowest_pct:.1f}% de meta).",
                    payload={
                        "donation_id": instance.id,
                        "campaign_id": lagging.id,
                        "reason": f"Asignación estratégica a la campaña activa con menor porcentaje de avance ({lowest_pct:.1f}%).",
                    },
                    proposed_by_agent="proactive_donation_agent",
                )

        if instance.requires_pickup:
            title = f"Donación #{instance.id} requiere recojo logístico"
            summary = f"El donante {instance.donor.email} registró una donación con recojo en: {instance.pickup_address or 'Sin dirección'}."
            severity = AgentProactiveAlert.Severity.HIGH
        else:
            title = f"Donación monetaria destacada #{instance.id} (${money:.2f})"
            summary = (
                f"Se recibió un aporte de ${money:.2f} de {instance.donor.email} sin campaña asignada."
                + (f" Se propone destinarlo a '{proposal.payload.get('campaign_id')}'." if proposal else "")
            )
            severity = AgentProactiveAlert.Severity.INFO

        AgentProactiveAlert.objects.create(
            severity=severity,
            category=AgentProactiveAlert.Category.DONATION,
            title=title,
            summary=summary,
            recommended_action_proposal=proposal,
            target_route="/incoming-donations",
            metadata={"donation_id": instance.id, "money_amount": money, "requires_pickup": instance.requires_pickup},
        )
    except Exception as e:
        logger.warning("[ProactiveAgent] Error en señal Donation: %s", e)


def run_proactive_scan(notify: bool = False) -> dict:
    """
    Escaneo proactivo bajo demanda o programado (Nivel 5) que detecta anomalías operativas:
    1. Campañas activas con < 40% de meta y <= 10 días para cerrar.
    2. Solicitudes de ayuda pendientes con > 48 horas sin atención (adjunta propuesta de verificador si existe).
    3. Tareas abiertas de prioridad alta/urgente con déficit de voluntarios.
    Si `notify=True` y se crean alertas nuevas, notifica a coordinadores/administradores.
    """
    created_alerts = []
    today = date.today()

    # 1. Campañas rezagadas
    for c in Campaign.objects.filter(status=Campaign.CampaignStatus.ACTIVE, goal_amount__gt=0):
        pct = float(c.progress_percentage())
        days_left = (c.end_date - today).days if c.end_date else None
        if pct < 40.0 and (days_left is None or days_left <= 10):
            already_exists = AgentProactiveAlert.objects.filter(
                is_resolved=False,
                category=AgentProactiveAlert.Category.CAMPAIGN,
                metadata__campaign_id=c.id,
            ).exists()
            if not already_exists:
                alert = AgentProactiveAlert.objects.create(
                    severity=AgentProactiveAlert.Severity.HIGH,
                    category=AgentProactiveAlert.Category.CAMPAIGN,
                    title=f"Campaña rezagada: '{c.title}' ({pct:.1f}%)",
                    summary=(
                        f"La campaña '{c.title}' lleva ${float(c.collected_amount or 0):.2f} de "
                        f"${float(c.goal_amount or 0):.2f} ({pct:.1f}%)"
                        + (f" y cierra en {days_left} día(s)." if days_left is not None else ".")
                    ),
                    target_route="/campaigns",
                    metadata={"campaign_id": c.id, "progress_pct": round(pct, 1), "days_left": days_left},
                )
                created_alerts.append(alert.id)

    # 2. Solicitudes pendientes > 48h
    cutoff = timezone.now() - timedelta(hours=48)
    for hr in HelpRequest.objects.filter(status=HelpRequest.Status.PENDING, created_at__lt=cutoff)[:10]:
        already_exists = AgentProactiveAlert.objects.filter(
            is_resolved=False,
            category=AgentProactiveAlert.Category.HELP_REQUEST,
            metadata__help_request_id=hr.id,
            metadata__sla_breach=True,
        ).exists()
        if not already_exists:
            candidate_verifier = (
                User.objects.filter(
                    is_active=True,
                    role__name__in=["Supervisor", "Voluntario", "Coordinador"],
                    profile__ciudad__iexact=hr.ciudad,
                )
                .select_related("profile")
                .first()
            )
            proposal = None
            if candidate_verifier:
                proposal = create_action_proposal(
                    action_type=AgentActionProposal.ActionType.ASSIGN_VERIFIER_TO_HELP_REQUEST,
                    title=f"Asignar verificador {candidate_verifier.email} a solicitud #{hr.id} (SLA >48h)",
                    description=f"Propuesta automática por exceder 48h en {hr.ciudad}.",
                    payload={
                        "help_request_id": hr.id,
                        "verifier_email": candidate_verifier.email,
                        "reason": f"Asignación proactiva por SLA >48h en {hr.ciudad}.",
                    },
                    proposed_by_agent="proactive_cron_scanner",
                )

            alert = AgentProactiveAlert.objects.create(
                severity=AgentProactiveAlert.Severity.CRITICAL,
                category=AgentProactiveAlert.Category.HELP_REQUEST,
                title=f"SLA excedido (>48h): Solicitud #{hr.id} sin asignar",
                summary=(
                    f"La solicitud #{hr.id} ('{hr.title}') de {hr.contact_name} en {hr.ciudad} "
                    f"lleva más de 48 horas en estado Pendiente sin verificador asignado."
                ),
                recommended_action_proposal=proposal,
                target_route="/requests-verification",
                metadata={"help_request_id": hr.id, "sla_breach": True},
            )
            created_alerts.append(alert.id)

    # 3. Tareas prioritarias con déficit de voluntarios
    for t in Task.objects.filter(
        is_deleted=False,
        status=Task.Status.OPEN,
        priority__in=[Task.Priority.HIGH, Task.Priority.URGENT],
    )[:10]:
        if t.current_volunteers < t.required_volunteers:
            already_exists = AgentProactiveAlert.objects.filter(
                is_resolved=False,
                category=AgentProactiveAlert.Category.TASK,
                metadata__task_id=t.id,
            ).exists()
            if not already_exists:
                gap = t.required_volunteers - t.current_volunteers
                alert = AgentProactiveAlert.objects.create(
                    severity=AgentProactiveAlert.Severity.MEDIUM,
                    category=AgentProactiveAlert.Category.TASK,
                    title=f"Tarea '{t.title}' requiere {gap} voluntario(s) más",
                    summary=f"La tarea #{t.id} ({t.get_priority_display()}) tiene {t.current_volunteers}/{t.required_volunteers} voluntarios.",
                    target_route="/tasks",
                    metadata={"task_id": t.id, "gap": gap},
                )
                created_alerts.append(alert.id)

    # 4. Escáner de salud de campañas y riesgo de ausentismo en actividades próximas
    try:
        from agents.services.campaign_agents import run_campaign_agents_scan
        camp_scan = run_campaign_agents_scan()
        created_alerts.extend(camp_scan.get("health_alerts", []))
        created_alerts.extend(camp_scan.get("attendance_alerts", []))
    except Exception as e:
        logger.warning("[ProactiveAgent] Error en escáner de campañas: %s", e)

    # 5. Escáner de inventario (déficits críticos y donaciones estancadas sin distribuir)
    try:
        from agents.services.inventory_agents import run_inventory_agents_scan
        inv_scan = run_inventory_agents_scan()
        created_alerts.extend(inv_scan.get("alert_ids", []))
    except Exception as e:
        logger.warning("[ProactiveAgent] Error en escáner de inventario: %s", e)

    # 6. Escáner de solicitudes de ayuda (SLA de verificación y duplicados)
    try:
        from agents.services.help_request_agents import run_help_requests_agents_scan
        hr_scan = run_help_requests_agents_scan()
        created_alerts.extend(hr_scan.get("alert_ids", []))
    except Exception as e:
        logger.warning("[ProactiveAgent] Error en escáner de solicitudes: %s", e)

    # 7. Escáner de admisión de voluntarios (postulaciones pendientes >48h)
    try:
        from agents.services.volunteer_intake_agents import run_volunteer_intake_agents_scan
        vol_scan = run_volunteer_intake_agents_scan()
        created_alerts.extend(vol_scan.get("alert_ids", []))
    except Exception as e:
        logger.warning("[ProactiveAgent] Error en escáner de postulaciones de voluntariado: %s", e)

    # 8. Escáner de postulantes a actividades próximas sin evaluar
    try:
        from agents.services.activity_applicants_agents import run_solicitudes_agents_scan
        sol_scan = run_solicitudes_agents_scan()
        created_alerts.extend(sol_scan.get("alert_ids", []))
    except Exception as e:
        logger.warning("[ProactiveAgent] Error en escáner de solicitudes a actividades: %s", e)

    if notify and created_alerts:
        _notify_coordinators(
            title=f"[IA Proactivo] {len(created_alerts)} nueva(s) alerta(s) detectada(s)",
            message=(
                f"El escáner automático detectó {len(created_alerts)} anomalía(s) operativa(s). "
                "Revísalas en el Panel AgentOps (/agent-ops)."
            ),
            notif_type=Notification.NotificationType.INFO,
        )

    return {"new_alerts_created": len(created_alerts), "alert_ids": created_alerts, "notified": bool(notify and created_alerts)}

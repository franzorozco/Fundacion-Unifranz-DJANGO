"""
Motor de ejecución controlada de acciones propuestas por el Agente (Nivel 4 - Human-in-the-Loop).
Valida permisos RBAC, ejecuta en transacción atómica y registra auditoría + notificaciones.
"""
from django.db import transaction
from django.utils import timezone
from django.contrib.auth import get_user_model

from agents.models import AgentActionProposal
from task.models import Task, TaskVolunteer, TaskHistory
from aid_requests.models import HelpRequest, HelpRequestVerificationAssignment
from donations.models import Donation, DonationTracking
from campaigns.models import (
    Campaign,
    CampaignActivity,
    CampaignAnnouncement,
    ActivityVolunteer,
    ActivitySkillRequirement,
)
from users.models import Notification, Skill

User = get_user_model()


ACTION_PERMISSION_MAP = {
    AgentActionProposal.ActionType.ASSIGN_VOLUNTEER_TO_TASK: "manage_tasks",
    AgentActionProposal.ActionType.CREATE_TASK_DRAFT: "manage_tasks",
    AgentActionProposal.ActionType.UPDATE_HELP_REQUEST_STATUS: "manage_help_requests",
    AgentActionProposal.ActionType.ASSIGN_VERIFIER_TO_HELP_REQUEST: "manage_help_requests",
    AgentActionProposal.ActionType.LINK_DONATION_TO_CAMPAIGN: "manage_donations",
    AgentActionProposal.ActionType.SEND_NOTIFICATION: "use_ai_agent",
    AgentActionProposal.ActionType.CREATE_CAMPAIGN_ACTIVITIES: "manage_campaigns",
    AgentActionProposal.ActionType.PUBLISH_CAMPAIGN_ANNOUNCEMENT: "manage_campaigns",
    AgentActionProposal.ActionType.EXTEND_CAMPAIGN_DEADLINE: "manage_campaigns",
    AgentActionProposal.ActionType.INVITE_VOLUNTEER_TO_ACTIVITY: "manage_activities",
    AgentActionProposal.ActionType.DISTRIBUTE_DONATION_TO_HELP_REQUEST: "manage_donations",
    AgentActionProposal.ActionType.APPROVE_VOLUNTEER_APPLICATION: "manage_volunteers",
    AgentActionProposal.ActionType.APPROVE_ACTIVITY_VOLUNTEER: "manage_solicitudes",
}


def user_can_execute_proposal(user, proposal: AgentActionProposal) -> bool:
    if not user or not user.is_authenticated:
        return False
    if user.is_superuser:
        return True
    req_perm = proposal.required_permission or ACTION_PERMISSION_MAP.get(proposal.action_type, "view_admin_dashboard")
    if proposal.action_type == AgentActionProposal.ActionType.APPROVE_ACTIVITY_VOLUNTEER:
        return (
            user.has_perm(req_perm)
            or user.has_perm("manage_activities")
            or user.has_perm("manage_campaigns")
            or user.has_perm("view_admin_dashboard")
        )
    return user.has_perm(req_perm) or user.has_perm("view_admin_dashboard")


def create_action_proposal(
    *,
    action_type: str,
    title: str,
    description: str,
    payload: dict,
    requested_by=None,
    conversation=None,
    proposed_by_agent: str = "react_agent",
) -> AgentActionProposal:
    required_permission = ACTION_PERMISSION_MAP.get(action_type, "view_admin_dashboard")
    return AgentActionProposal.objects.create(
        conversation=conversation,
        proposed_by_agent=proposed_by_agent,
        action_type=action_type,
        title=title[:255],
        description=description,
        payload=payload,
        required_permission=required_permission,
        requested_by=requested_by,
        status=AgentActionProposal.Status.PENDING,
    )


def serialize_proposal(proposal: AgentActionProposal) -> dict:
    return {
        "id": proposal.id,
        "proposed_by_agent": proposal.proposed_by_agent,
        "action_type": proposal.action_type,
        "action_type_label": proposal.get_action_type_display(),
        "title": proposal.title,
        "description": proposal.description,
        "payload": proposal.payload,
        "status": proposal.status,
        "status_label": proposal.get_status_display(),
        "required_permission": proposal.required_permission,
        "requested_by_email": proposal.requested_by.email if proposal.requested_by else "Sistema Proactivo",
        "reviewed_by_email": proposal.reviewed_by.email if proposal.reviewed_by else None,
        "execution_result": proposal.execution_result,
        "created_at": proposal.created_at.isoformat() if proposal.created_at else None,
        "executed_at": proposal.executed_at.isoformat() if proposal.executed_at else None,
    }


def reject_action_proposal(proposal: AgentActionProposal, reviewer) -> AgentActionProposal:
    if proposal.status != AgentActionProposal.Status.PENDING:
        raise ValueError(f"La propuesta #{proposal.id} ya fue procesada ({proposal.get_status_display()}).")
    if not user_can_execute_proposal(reviewer, proposal):
        raise PermissionError("No tienes permisos suficientes para rechazar esta acción.")

    proposal.status = AgentActionProposal.Status.REJECTED
    proposal.reviewed_by = reviewer
    proposal.executed_at = timezone.now()
    proposal.execution_result = {"message": "Acción rechazada por el usuario."}
    proposal.save(update_fields=["status", "reviewed_by", "executed_at", "execution_result"])
    return proposal


def execute_action_proposal(proposal: AgentActionProposal, reviewer) -> AgentActionProposal:
    """
    Ejecuta una propuesta aprobada en transacción atómica.
    """
    if proposal.status != AgentActionProposal.Status.PENDING:
        raise ValueError(f"La propuesta #{proposal.id} ya fue procesada ({proposal.get_status_display()}).")

    if not user_can_execute_proposal(reviewer, proposal):
        raise PermissionError(
            f"No tienes el permiso requerido ('{proposal.required_permission}') para ejecutar esta acción."
        )

    payload = proposal.payload or {}

    try:
        with transaction.atomic():
            if proposal.action_type == AgentActionProposal.ActionType.ASSIGN_VOLUNTEER_TO_TASK:
                result = _exec_assign_volunteer_to_task(payload, reviewer)
            elif proposal.action_type == AgentActionProposal.ActionType.CREATE_TASK_DRAFT:
                result = _exec_create_task(payload, reviewer)
            elif proposal.action_type == AgentActionProposal.ActionType.UPDATE_HELP_REQUEST_STATUS:
                result = _exec_update_help_request_status(payload, reviewer)
            elif proposal.action_type == AgentActionProposal.ActionType.ASSIGN_VERIFIER_TO_HELP_REQUEST:
                result = _exec_assign_verifier(payload, reviewer)
            elif proposal.action_type == AgentActionProposal.ActionType.LINK_DONATION_TO_CAMPAIGN:
                result = _exec_link_donation_to_campaign(payload, reviewer)
            elif proposal.action_type == AgentActionProposal.ActionType.SEND_NOTIFICATION:
                result = _exec_send_notification(payload, reviewer)
            elif proposal.action_type == AgentActionProposal.ActionType.CREATE_CAMPAIGN_ACTIVITIES:
                result = _exec_create_campaign_activities(payload, reviewer)
            elif proposal.action_type == AgentActionProposal.ActionType.PUBLISH_CAMPAIGN_ANNOUNCEMENT:
                result = _exec_publish_campaign_announcement(payload, reviewer)
            elif proposal.action_type == AgentActionProposal.ActionType.EXTEND_CAMPAIGN_DEADLINE:
                result = _exec_extend_campaign_deadline(payload, reviewer)
            elif proposal.action_type == AgentActionProposal.ActionType.INVITE_VOLUNTEER_TO_ACTIVITY:
                result = _exec_invite_volunteer_to_activity(payload, reviewer)
            elif proposal.action_type == AgentActionProposal.ActionType.DISTRIBUTE_DONATION_TO_HELP_REQUEST:
                result = _exec_distribute_donation_to_help_request(payload, reviewer)
            elif proposal.action_type == AgentActionProposal.ActionType.APPROVE_VOLUNTEER_APPLICATION:
                result = _exec_approve_volunteer_application(payload, reviewer)
            elif proposal.action_type == AgentActionProposal.ActionType.APPROVE_ACTIVITY_VOLUNTEER:
                result = _exec_approve_activity_volunteer(payload, reviewer)
            else:
                raise ValueError(f"Tipo de acción no soportado: {proposal.action_type}")

            proposal.status = AgentActionProposal.Status.EXECUTED
            proposal.reviewed_by = reviewer
            proposal.executed_at = timezone.now()
            proposal.execution_result = result
            proposal.save(update_fields=["status", "reviewed_by", "executed_at", "execution_result"])
            return proposal

    except Exception as e:
        proposal.status = AgentActionProposal.Status.FAILED
        proposal.reviewed_by = reviewer
        proposal.executed_at = timezone.now()
        proposal.execution_result = {"error": str(e)}
        proposal.save(update_fields=["status", "reviewed_by", "executed_at", "execution_result"])
        raise


def _exec_assign_volunteer_to_task(payload: dict, reviewer) -> dict:
    task = Task.objects.get(id=payload["task_id"])
    volunteer = User.objects.get(email=payload["volunteer_email"])

    tv, created = TaskVolunteer.objects.get_or_create(
        task=task,
        volunteer=volunteer,
        defaults={
            "status": TaskVolunteer.VolunteerStatus.INVITED,
            "admin_comment": payload.get("reason", "Invitado vía Asistente IA"),
        },
    )
    if not created and tv.status in (TaskVolunteer.VolunteerStatus.PENDING, TaskVolunteer.VolunteerStatus.REJECTED):
        tv.status = TaskVolunteer.VolunteerStatus.INVITED
        tv.admin_comment = payload.get("reason", tv.admin_comment)
        tv.save(update_fields=["status", "admin_comment"])

    TaskHistory.objects.create(
        task=task,
        changed_by=reviewer,
        action="Voluntario invitado (Asistente IA)",
        description=f"Se invitó a {volunteer.email}. Motivo: {payload.get('reason', 'Recomendación IA')}",
    )

    Notification.objects.create(
        user=volunteer,
        title=f"Invitación a tarea: {task.title}",
        message=f"Has sido invitado a participar en la tarea '{task.title}'. {payload.get('reason', '')}",
        notification_type=Notification.NotificationType.TASK,
    )

    return {
        "message": f"Voluntario {volunteer.email} invitado correctamente a la tarea #{task.id} ('{task.title}').",
        "task_id": task.id,
        "task_volunteer_id": tv.id,
    }


def _exec_create_task(payload: dict, reviewer) -> dict:
    campaign = None
    if payload.get("campaign_id"):
        campaign = Campaign.objects.filter(id=payload["campaign_id"]).first()

    priority = payload.get("priority", Task.Priority.MEDIUM)
    valid_priorities = {c[0] for c in Task.Priority.choices}
    if priority not in valid_priorities:
        priority = Task.Priority.MEDIUM

    task = Task.objects.create(
        title=payload["title"][:255],
        description=payload.get("description", ""),
        city=payload.get("city") or "",
        required_volunteers=max(1, int(payload.get("required_volunteers", 1))),
        priority=priority,
        campaign=campaign,
        created_by=reviewer,
        updated_by=reviewer,
    )

    TaskHistory.objects.create(
        task=task,
        changed_by=reviewer,
        action="Tarea creada (Asistente IA)",
        description=f"Tarea creada tras confirmación del usuario {reviewer.email}.",
    )

    return {
        "message": f"Tarea #{task.id} ('{task.title}') creada exitosamente.",
        "task_id": task.id,
        "route": "/tasks",
    }


def _exec_update_help_request_status(payload: dict, reviewer) -> dict:
    hr = HelpRequest.objects.get(id=payload["help_request_id"])
    new_status = payload["new_status"]
    valid_statuses = {c[0] for c in HelpRequest.Status.choices}
    if new_status not in valid_statuses:
        raise ValueError(f"Estado inválido '{new_status}'. Válidos: {', '.join(valid_statuses)}")

    old_status = hr.status
    hr.status = new_status
    hr.save(update_fields=["status", "updated_at"])

    Notification.objects.create(
        user=hr.user,
        title=f"Actualización de tu solicitud: {hr.title}",
        message=f"Tu solicitud de ayuda pasó de '{old_status}' a '{hr.get_status_display()}'. {payload.get('reason', '')}",
        notification_type=Notification.NotificationType.INFO,
    )

    return {
        "message": f"Solicitud #{hr.id} actualizada de '{old_status}' a '{new_status}'.",
        "help_request_id": hr.id,
        "new_status": new_status,
    }


def _exec_assign_verifier(payload: dict, reviewer) -> dict:
    hr = HelpRequest.objects.get(id=payload["help_request_id"])
    verifier = User.objects.get(email=payload["verifier_email"])

    assignment = HelpRequestVerificationAssignment.objects.create(
        help_request=hr,
        verifier=verifier,
        assigned_by=reviewer,
        status=HelpRequestVerificationAssignment.AssignmentStatus.PENDING,
    )
    if hr.status == HelpRequest.Status.PENDING:
        hr.status = HelpRequest.Status.ASSIGNED
        hr.save(update_fields=["status", "updated_at"])

    Notification.objects.create(
        user=verifier,
        title=f"Verificación asignada: {hr.title}",
        message=f"Se te asignó verificar la solicitud #{hr.id} en {hr.ciudad}. {payload.get('reason', '')}",
        notification_type=Notification.NotificationType.TASK,
    )

    return {
        "message": f"Verificador {verifier.email} asignado a la solicitud #{hr.id}.",
        "assignment_id": assignment.id,
        "help_request_id": hr.id,
    }


def _exec_link_donation_to_campaign(payload: dict, reviewer) -> dict:
    donation = Donation.objects.get(id=payload["donation_id"])
    campaign = Campaign.objects.get(id=payload["campaign_id"])

    donation.campaign = campaign
    donation.destination_type = Donation.DestinationType.CAMPAIGN
    donation.save(update_fields=["campaign", "destination_type"])

    DonationTracking.objects.create(
        donation=donation,
        event=DonationTracking.EventType.SORTED,
        description=f"Vinculada a campaña '{campaign.title}' (#{campaign.id}) por {reviewer.email} vía Asistente IA.",
    )

    return {
        "message": f"Donación #{donation.id} vinculada exitosamente a la campaña '{campaign.title}'.",
        "donation_id": donation.id,
        "campaign_id": campaign.id,
    }


def _exec_send_notification(payload: dict, reviewer) -> dict:
    recipient = User.objects.get(email=payload["recipient_email"])
    notif_type = payload.get("notification_type", Notification.NotificationType.INFO)
    valid_types = {c[0] for c in Notification.NotificationType.choices}
    if notif_type not in valid_types:
        notif_type = Notification.NotificationType.INFO

    notif = Notification.objects.create(
        user=recipient,
        title=payload["title"][:255],
        message=payload["message"],
        notification_type=notif_type,
    )

    return {
        "message": f"Notificación enviada a {recipient.email}.",
        "notification_id": notif.id,
    }


# ---------------------------------------------------------------------------
# Acciones del módulo /campaigns (agentes de campaña)
# ---------------------------------------------------------------------------
def _exec_create_campaign_activities(payload: dict, reviewer) -> dict:
    """Crea en bloque las actividades planificadas por el Asistente de Campaña (con habilidades)."""
    from datetime import datetime, time, timedelta
    from django.utils import timezone

    campaign = Campaign.objects.get(id=payload["campaign_id"])
    base_date = campaign.start_date if campaign.start_date and campaign.start_date >= timezone.localdate() else timezone.localdate()

    created = []
    skipped_skills = set()
    for item in payload.get("activities", []):
        offset = max(0, int(item.get("offset_days", 0) or 0))
        duration = max(1, int(item.get("duration_hours", 3) or 3))
        start = timezone.make_aware(datetime.combine(base_date + timedelta(days=offset), time(9, 0)))
        activity = CampaignActivity.objects.create(
            campaign=campaign,
            title=str(item["title"])[:255],
            description=item.get("description", ""),
            start_time=start,
            end_time=start + timedelta(hours=duration),
            required_volunteers=max(1, int(item.get("required_volunteers", 1) or 1)),
            is_urgent=bool(item.get("is_urgent", False)),
            requires_transport=bool(item.get("requires_transport", False)),
            notes_admin="Creada por el Asistente de Campaña IA tras confirmación humana.",
        )
        for skill_name in item.get("skills", []) or []:
            skill = Skill.objects.filter(name__iexact=str(skill_name).strip()).first()
            if not skill:
                skipped_skills.add(str(skill_name))
                continue
            ActivitySkillRequirement.objects.get_or_create(
                activity=activity,
                skill=skill,
                defaults={"required_level": 50, "is_mandatory": False},
            )
        created.append({"id": activity.id, "title": activity.title})

    campaign.total_activities = campaign.activities.count()
    campaign.save(update_fields=["total_activities"])

    return {
        "message": f"Se crearon {len(created)} actividad(es) en la campaña '{campaign.title}'.",
        "campaign_id": campaign.id,
        "activities": created,
        "skipped_skills": sorted(skipped_skills),
        "route": "/campaigns",
    }


def _exec_publish_campaign_announcement(payload: dict, reviewer) -> dict:
    campaign = Campaign.objects.get(id=payload["campaign_id"])
    announcement = CampaignAnnouncement.objects.create(
        campaign=campaign,
        title=str(payload["title"])[:255],
        content=payload["content"],
        is_urgent=bool(payload.get("is_urgent", False)),
        created_by=reviewer,
    )

    volunteer_ids = (
        ActivityVolunteer.objects.filter(
            activity__campaign=campaign,
            status__in=[
                ActivityVolunteer.Status.INVITED,
                ActivityVolunteer.Status.APPLIED,
                ActivityVolunteer.Status.APPROVED,
                ActivityVolunteer.Status.PRESENT,
            ],
        )
        .values_list("user_id", flat=True)
        .distinct()[:100]
    )
    Notification.objects.bulk_create([
        Notification(
            user_id=uid,
            title=f"Comunicado: {announcement.title}"[:255],
            message=announcement.content[:500],
            notification_type=Notification.NotificationType.ANNOUNCEMENT,
        )
        for uid in volunteer_ids
    ])

    return {
        "message": f"Comunicado '{announcement.title}' publicado en la campaña '{campaign.title}'.",
        "announcement_id": announcement.id,
        "campaign_id": campaign.id,
        "notified_volunteers": len(volunteer_ids),
    }


def _exec_extend_campaign_deadline(payload: dict, reviewer) -> dict:
    from datetime import date

    campaign = Campaign.objects.get(id=payload["campaign_id"])
    new_end = payload["new_end_date"]
    if isinstance(new_end, str):
        new_end = date.fromisoformat(new_end)

    if new_end <= date.today():
        raise ValueError("La nueva fecha de cierre debe ser posterior a hoy.")
    if campaign.end_date and new_end <= campaign.end_date:
        raise ValueError("La nueva fecha de cierre debe ser posterior a la fecha actual de cierre.")

    old_end = campaign.end_date
    campaign.end_date = new_end
    campaign.save(update_fields=["end_date", "updated_at"])

    return {
        "message": (
            f"Campaña '{campaign.title}': cierre extendido de "
            f"{old_end.isoformat() if old_end else 'sin fecha'} a {new_end.isoformat()}."
        ),
        "campaign_id": campaign.id,
        "old_end_date": old_end.isoformat() if old_end else None,
        "new_end_date": new_end.isoformat(),
    }


def _exec_invite_volunteer_to_activity(payload: dict, reviewer) -> dict:
    activity = CampaignActivity.objects.select_related("campaign").get(id=payload["activity_id"])
    if payload.get("volunteer_id"):
        volunteer = User.objects.get(id=payload["volunteer_id"])
    else:
        volunteer = User.objects.get(email=payload["volunteer_email"])

    relation, created = ActivityVolunteer.objects.get_or_create(
        activity=activity,
        user=volunteer,
        defaults={"status": ActivityVolunteer.Status.INVITED, "admin_comment": payload.get("reason", "")},
    )
    if not created and relation.status != ActivityVolunteer.Status.INVITED:
        raise ValueError(
            f"{volunteer.email} ya está asociado a la actividad con estado '{relation.get_status_display()}'."
        )

    Notification.objects.create(
        user=volunteer,
        title=f"Invitación a actividad: {activity.title}"[:255],
        message=(
            f"Has sido invitado a participar en '{activity.title}' de la campaña '{activity.campaign.title}' "
            f"por tu compatibilidad. {payload.get('reason', '')}"
        ),
        notification_type=Notification.NotificationType.ACTIVITY,
    )

    return {
        "message": f"Invitación enviada a {volunteer.email} para la actividad '{activity.title}'.",
        "activity_id": activity.id,
        "volunteer_id": volunteer.id,
    }


def _exec_distribute_donation_to_help_request(payload: dict, reviewer) -> dict:
    """
    Entrega física de una donación del inventario hacia un solicitante de ayuda (HelpRequest).
    Marca la donación como distribuida, registra DonationTracking, actualiza HelpRequest y notifica.
    """
    donation = Donation.objects.get(id=payload["donation_id"])
    hr = HelpRequest.objects.select_related("user").get(id=payload["help_request_id"])

    if donation.status in (
        Donation.DonationStatus.DISTRIBUTED,
        Donation.DonationStatus.REJECTED,
        Donation.DonationStatus.CANCELLED,
    ):
        raise ValueError(
            f"La donación #{donation.id} no está disponible en inventario (estado actual: {donation.get_status_display()})."
        )

    reason = (payload.get("reason") or "Asignación aprobada mediante Agente Logístico IA.").strip()
    donation.status = Donation.DonationStatus.DISTRIBUTED
    donation.save(update_fields=["status"])

    DonationTracking.objects.create(
        donation=donation,
        event="distributed",
        description=(
            f"Entregado a solicitante #{hr.id} ({hr.contact_name} - {hr.ciudad}). "
            f"Autorizado por {reviewer.email}. {reason}"
        ),
    )

    hr_updated = False
    if payload.get("mark_completed", True) and hr.status not in (
        HelpRequest.Status.COMPLETED,
        HelpRequest.Status.REJECTED,
    ):
        hr.status = HelpRequest.Status.COMPLETED
        hr.save(update_fields=["status", "updated_at"])
        hr_updated = True

    if hr.user_id:
        Notification.objects.create(
            user=hr.user,
            title=f"Entrega asignada para tu solicitud: {hr.title}"[:255],
            message=(
                f"La donación #{donation.id} ha sido asignada para entrega en {hr.ciudad} "
                f"({hr.direccion}). {reason}"
            ),
            notification_type=Notification.NotificationType.DONATION,
        )

    return {
        "message": (
            f"Donación #{donation.id} marcada como Distribuida hacia la solicitud #{hr.id} "
            f"({hr.contact_name}, {hr.ciudad})."
        ),
        "donation_id": donation.id,
        "help_request_id": hr.id,
        "help_request_completed": hr_updated,
        "route": "/inventario-donaciones",
    }


def _exec_approve_volunteer_application(payload: dict, reviewer) -> dict:
    from volunteer.models import VolunteerApplication
    from volunteer.views import approve_volunteer_application_instance

    application = VolunteerApplication.objects.get(id=payload["application_id"])
    reason = (payload.get("reason") or "Aprobación recomendada por el Agente Evaluador de Voluntariado.").strip()
    approve_volunteer_application_instance(application, reviewer, admin_comment=reason)

    return {
        "message": (
            f"Postulación #{application.id} de {application.nombre} {application.apellido} aprobada. "
            "Rol 'Voluntario' y perfil operativo habilitados."
        ),
        "application_id": application.id,
        "user_id": application.user_id,
        "route": "/volunteer-requests",
    }


def _exec_approve_activity_volunteer(payload: dict, reviewer) -> dict:
    av = ActivityVolunteer.objects.select_related("activity", "user").get(id=payload["activity_volunteer_id"])
    activity = av.activity
    reason = (payload.get("reason") or "Aprobado por Agente de Selección de Postulantes.").strip()

    if av.status != ActivityVolunteer.Status.APPROVED:
        active_count = ActivityVolunteer.objects.filter(
            activity=activity,
            status__in=[
                ActivityVolunteer.Status.APPROVED,
                ActivityVolunteer.Status.PRESENT,
                ActivityVolunteer.Status.COMPLETED,
            ],
        ).count()
        if active_count >= activity.required_volunteers:
            raise ValueError(
                f"La actividad '{activity.title}' ya completó su cupo ({activity.required_volunteers} voluntarios)."
            )
        av.status = ActivityVolunteer.Status.APPROVED
        av.approved_at = timezone.now()
        av.admin_comment = reason
        av.save(update_fields=["status", "approved_at", "admin_comment"])

        activity.assigned_volunteers = active_count + 1
        activity.save(update_fields=["assigned_volunteers"])

        Notification.objects.create(
            user=av.user,
            title=f"Postulación aprobada: {activity.title}"[:255],
            message=f"Tu postulación a '{activity.title}' fue aprobada por {reviewer.username}. {reason}",
            notification_type=Notification.NotificationType.ACTIVITY,
        )

    return {
        "message": f"{av.user.username} aprobado en '{activity.title}'.",
        "activity_volunteer_id": av.id,
        "activity_id": activity.id,
        "route": "/solicitudes",
    }

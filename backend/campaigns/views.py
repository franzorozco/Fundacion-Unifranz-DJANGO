from rest_framework import viewsets, permissions
from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError as DRFValidationError

from .models import (
    Campaign,
    CampaignActivity,
    CampaignAnnouncement,
    CampaignExpense,
    CampaignResourceAllocation,
)
from .serializers import (
    CampaignSerializer,
    CampaignActivitySerializer,
    ActivityLocationSerializer,
    ActivityLocation,
    CampaignAnnouncementSerializer,
    CampaignExpenseSerializer,
    CampaignResourceAllocationSerializer,
)
from users.models import Notification
from .services.campaign_service import CampaignService
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.permissions import IsAuthenticatedOrReadOnly
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.decorators import api_view, permission_classes
from .models import CampaignActivity, ActivityVolunteer
from rest_framework.permissions import IsAuthenticated
from django.shortcuts import get_object_or_404
from donations.models import Donation, DonationItem
from .models import ActivitySkillRequirement
from .serializers import ActivityVolunteerSerializer
class IsCampaignManagerOrAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        if not (request.user and request.user.is_authenticated):
            return False
        if view.action == "create":
            return request.user.is_superuser or request.user.has_perm("manage_campaigns")
        return True

    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return True
        return (
            request.user.is_superuser or
            request.user.has_perm("manage_campaigns") or
            obj.manager == request.user or
            obj.created_by == request.user
        )

class IsActivityResponsableOrAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        if not (request.user and request.user.is_authenticated):
            return False
        if view.action == "create":
            campaign_id = request.data.get("campaign")
            if campaign_id:
                try:
                    campaign = Campaign.objects.get(id=campaign_id)
                    if campaign.manager == request.user or campaign.created_by == request.user:
                        return True
                except Campaign.DoesNotExist:
                    pass
            return (
                request.user.is_superuser or
                request.user.has_perm("manage_activities") or
                request.user.has_perm("manage_campaigns")
            )
        return True

    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return True
        activity = obj if isinstance(obj, CampaignActivity) else getattr(obj, "activity", None)
        if not activity:
            return request.user.is_superuser or request.user.has_perm("manage_activities") or request.user.has_perm("manage_campaigns")
        return (
            request.user.is_superuser or
            request.user.has_perm("manage_activities") or
            request.user.has_perm("manage_campaigns") or
            activity.responsable == request.user or
            activity.campaign.manager == request.user or
            activity.campaign.created_by == request.user
        )

class IsActivityVolunteerOwnerOrCoordinatorOrAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        return request.user and request.user.is_authenticated

    def has_object_permission(self, request, view, obj):
        if obj.user == request.user:
            if request.method in permissions.SAFE_METHODS or request.method == "DELETE":
                return True
        return (
            request.user.is_superuser or
            request.user.has_perm("manage_activities") or
            request.user.has_perm("manage_campaigns") or
            request.user.has_perm("manage_solicitudes") or
            obj.activity.responsable == request.user or
            obj.activity.campaign.manager == request.user or
            obj.activity.campaign.created_by == request.user
        )

class CampaignViewSet(viewsets.ModelViewSet): 
    queryset = Campaign.objects.all()
    serializer_class = CampaignSerializer
    permission_classes = [IsCampaignManagerOrAdmin]
    parser_classes = (MultiPartParser, FormParser)

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=True, methods=["get"])
    def activities(self, request, pk=None):
        activities = CampaignActivity.objects.filter(campaign_id=pk)
        serializer = CampaignActivitySerializer(activities, many=True)
        return Response(serializer.data)

class ActivityViewSet(viewsets.ModelViewSet):
    queryset = CampaignActivity.objects.all()
    serializer_class = CampaignActivitySerializer
    permission_classes = [IsActivityResponsableOrAdmin]

    def create(self, request, *args, **kwargs):
        campaign_id = request.data.get("campaign")

        if not campaign_id:
            return Response({"error": "campaign requerido"}, status=400)

        try:
            campaign = Campaign.objects.get(id=campaign_id)
        except Campaign.DoesNotExist:
            return Response({"error": "campaign no existe"}, status=404)

        activity = CampaignService.add_activity(campaign, request.data.copy())

        serializer = self.get_serializer(activity)
        return Response(serializer.data, status=201)



class CampaignActivityViewSet(viewsets.ModelViewSet):
    queryset = CampaignActivity.objects.all()
    serializer_class = CampaignActivitySerializer
    permission_classes = [IsActivityResponsableOrAdmin]


class ActivityLocationViewSet(viewsets.ModelViewSet):
    queryset = ActivityLocation.objects.all()
    serializer_class = ActivityLocationSerializer
    permission_classes = [IsActivityResponsableOrAdmin]
    
class ActivityVolunteerViewSet(viewsets.ModelViewSet):
    queryset = ActivityVolunteer.objects.all()
    serializer_class = ActivityVolunteerSerializer
    permission_classes = [IsAuthenticated, IsActivityVolunteerOwnerOrCoordinatorOrAdmin]

    def get_queryset(self):
        user = self.request.user
        if not user or not user.is_authenticated:
            return ActivityVolunteer.objects.none()
        if (
            user.is_superuser
            or user.has_perm("manage_activities")
            or user.has_perm("manage_campaigns")
            or user.has_perm("manage_solicitudes")
        ):
            return ActivityVolunteer.objects.select_related(
                "user", "user__profile", "activity", "activity__campaign"
            ).all()
        from django.db import models
        return ActivityVolunteer.objects.filter(
            models.Q(user=user) |
            models.Q(activity__responsable=user) |
            models.Q(activity__campaign__manager=user) |
            models.Q(activity__campaign__created_by=user)
        ).select_related("user", "user__profile", "activity", "activity__campaign").distinct()

    def _sync_activity_volunteers_count(self, activity):
        count = ActivityVolunteer.objects.filter(
            activity=activity,
            status__in=[
                ActivityVolunteer.Status.APPROVED,
                ActivityVolunteer.Status.PRESENT,
                ActivityVolunteer.Status.COMPLETED,
            ],
        ).count()
        activity.assigned_volunteers = count
        activity.save(update_fields=["assigned_volunteers"])
        return count

    def perform_update(self, serializer):
        old_status = serializer.instance.status
        new_status = serializer.validated_data.get("status", old_status)
        activity = serializer.instance.activity

        if new_status == ActivityVolunteer.Status.APPROVED and old_status != ActivityVolunteer.Status.APPROVED:
            active_count = ActivityVolunteer.objects.filter(
                activity=activity,
                status__in=[
                    ActivityVolunteer.Status.APPROVED,
                    ActivityVolunteer.Status.PRESENT,
                    ActivityVolunteer.Status.COMPLETED,
                ],
            ).count()
            if active_count >= activity.required_volunteers:
                raise DRFValidationError({
                    "detail": f"La actividad '{activity.title}' ya alcanzó su cupo máximo ({activity.required_volunteers} voluntarios)."
                })

        instance = serializer.save()
        if new_status != old_status:
            if new_status == ActivityVolunteer.Status.APPROVED and not instance.approved_at:
                instance.approved_at = timezone.now()
                instance.save(update_fields=["approved_at"])
            self._sync_activity_volunteers_count(activity)

            if new_status in (ActivityVolunteer.Status.APPROVED, ActivityVolunteer.Status.REJECTED):
                status_txt = "aprobada" if new_status == ActivityVolunteer.Status.APPROVED else "rechazada"
                comment_txt = f" Comentario: {instance.admin_comment}" if instance.admin_comment else ""
                Notification.objects.create(
                    user=instance.user,
                    title=f"Postulación {status_txt}: {activity.title}"[:255],
                    message=f"Tu postulación a la actividad '{activity.title}' fue {status_txt}.{comment_txt}",
                    notification_type=Notification.NotificationType.ACTIVITY,
                )

    @action(detail=False, methods=["post"])
    def bulk_decide(self, request):
        """
        Aprueba o rechaza múltiples postulaciones en lote validando permisos y cupos.
        """
        user = request.user
        if not (
            user.is_superuser
            or user.has_perm("manage_activities")
            or user.has_perm("manage_campaigns")
            or user.has_perm("manage_solicitudes")
        ):
            return Response({"error": "No tienes permisos para evaluar postulaciones en lote."}, status=403)

        ids = request.data.get("ids") or []
        decision = request.data.get("status")
        comment = (request.data.get("admin_comment") or "").strip()
        if decision not in (ActivityVolunteer.Status.APPROVED, ActivityVolunteer.Status.REJECTED):
            return Response({"error": "Estado inválido. Usa 'approved' o 'rejected'."}, status=400)
        if not comment:
            return Response({"error": "Debes indicar un comentario administrativo."}, status=400)

        updated = []
        skipped = []
        apps = ActivityVolunteer.objects.select_related("activity", "user").filter(
            id__in=ids, status=ActivityVolunteer.Status.APPLIED
        )
        for av in apps:
            if decision == ActivityVolunteer.Status.APPROVED:
                cur_count = ActivityVolunteer.objects.filter(
                    activity=av.activity,
                    status__in=[
                        ActivityVolunteer.Status.APPROVED,
                        ActivityVolunteer.Status.PRESENT,
                        ActivityVolunteer.Status.COMPLETED,
                    ],
                ).count()
                if cur_count >= av.activity.required_volunteers:
                    skipped.append({"id": av.id, "reason": "Cupo completo en la actividad"})
                    continue
                av.approved_at = timezone.now()
            av.status = decision
            av.admin_comment = comment
            av.save()
            self._sync_activity_volunteers_count(av.activity)

            status_txt = "aprobada" if decision == ActivityVolunteer.Status.APPROVED else "rechazada"
            Notification.objects.create(
                user=av.user,
                title=f"Postulación {status_txt}: {av.activity.title}"[:255],
                message=f"Tu postulación a '{av.activity.title}' fue {status_txt}. {comment}",
                notification_type=Notification.NotificationType.ACTIVITY,
            )
            updated.append(av.id)

        return Response({"updated_ids": updated, "skipped": skipped}, status=200)

@api_view(["GET"])
def activities_map(request):
    activities = CampaignActivity.objects.select_related("location").all()
    serializer = CampaignActivitySerializer(activities, many=True)
    return Response(serializer.data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def apply_to_activity(request, pk):
    if not (request.user.is_superuser or request.user.has_perm("participate_activities")):
        return Response({"error": "No tienes el permiso necesario para participar en actividades de campañas."}, status=403)

    activity = get_object_or_404(CampaignActivity, id=pk)

    volunteer, created = ActivityVolunteer.objects.get_or_create(
        activity=activity,
        user=request.user,
        defaults={
            "status": ActivityVolunteer.Status.APPLIED
        }
    )

    if not created:
        return Response(
            {"message": "Ya estás postulado a esta actividad"},
            status=400
        )

    return Response({"message": "Postulación exitosa"})


@api_view(["POST", "PUT"])
@permission_classes([IsAuthenticated])
def activity_location(request, pk):
    activity = get_object_or_404(CampaignActivity, pk=pk)
    if not (
        request.user.is_superuser or
        request.user.has_perm("manage_activities") or
        request.user.has_perm("manage_campaigns") or
        activity.responsable == request.user or
        activity.campaign.manager == request.user or
        activity.campaign.created_by == request.user
    ):
        return Response({"error": "No tienes permiso para modificar la ubicación de esta actividad."}, status=403)

    location = CampaignService.set_location(activity, request.data)

    return Response({
        "message": "Ubicación guardada",
        "location_id": location.id
    })

@api_view(["DELETE"])
@permission_classes([IsAuthenticated])
def api_cancel_application(request, pk):
    application = get_object_or_404(ActivityVolunteer, id=pk)
    if not (
        request.user.is_superuser or
        application.user == request.user or
        request.user.has_perm("manage_activities") or
        request.user.has_perm("manage_campaigns") or
        application.activity.responsable == request.user or
        application.activity.campaign.manager == request.user or
        application.activity.campaign.created_by == request.user
    ):
        return Response({"error": "No tienes permiso para cancelar esta postulación."}, status=403)
    application.delete()
    return Response({"ok": True})
    
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def activity_skills(request, pk):
    activity = get_object_or_404(CampaignActivity, pk=pk)
    if not (
        request.user.is_superuser or
        request.user.has_perm("manage_activities") or
        request.user.has_perm("manage_campaigns") or
        activity.responsable == request.user or
        activity.campaign.manager == request.user or
        activity.campaign.created_by == request.user
    ):
        return Response({"error": "No tienes permiso para modificar los requisitos de esta actividad."}, status=403)

    skills = request.data.get("skills", [])

    # limpiar
    ActivitySkillRequirement.objects.filter(activity=activity).delete()

    for s in skills:
        ActivitySkillRequirement.objects.create(
            activity=activity,
            skill_id=s["skill_id"],
            required_level=s.get("required_level", 50),
            is_mandatory=s.get("is_mandatory", True),
        )

    return Response({"message": "Skills guardadas"})

from django.core.exceptions import ValidationError

@api_view(["POST"])
@permission_classes([IsAuthenticated])
def record_attendance(request, token):
    try:
        activity = get_object_or_404(CampaignActivity, attendance_token=token)
    except ValidationError:
        return Response({"error": "Código QR inválido o mal formateado."}, status=400)
    
    # Manejar caso en que el voluntario no está postulado en lugar de lanzar 404 genérico
    volunteer = ActivityVolunteer.objects.filter(activity=activity, user=request.user).first()
    if not volunteer:
        return Response({"error": "No estás asignado a esta actividad. Postúlate primero."}, status=403)
    
    if volunteer.status == ActivityVolunteer.Status.COMPLETED:
        return Response({"message": "Asistencia y finalización ya confirmadas anteriormente."}, status=200)

    # Option A: Mark as present (in progress)
    from django.utils import timezone
    volunteer.status = ActivityVolunteer.Status.PRESENT
    volunteer.arrived_at = timezone.now()
    volunteer.save()
    
    return Response({"message": "¡Llegada registrada! Tarea en progreso."})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def record_completion(request, token):
    try:
        activity = get_object_or_404(CampaignActivity, completion_token=token)
    except ValidationError:
        return Response({"error": "Código QR de finalización inválido o mal formateado."}, status=400)
    
    volunteer = ActivityVolunteer.objects.filter(activity=activity, user=request.user).first()
    if not volunteer:
        return Response({"error": "No estás asignado a esta actividad. Postúlate primero."}, status=403)
    
    if volunteer.status == ActivityVolunteer.Status.COMPLETED:
        return Response({"message": "Finalización ya confirmada anteriormente."}, status=200)

    if volunteer.status != ActivityVolunteer.Status.PRESENT:
        return Response({"error": "Debes marcar tu asistencia de llegada primero antes de finalizar."}, status=400)

    # Mark as completed and calculate exact hours
    from django.utils import timezone
    now = timezone.now()
    
    # Calculate difference
    if volunteer.arrived_at:
        duration_seconds = (now - volunteer.arrived_at).total_seconds()
        # If they complete in less than 1 minute, give them at least 1 minute.
        if duration_seconds < 60:
            duration_seconds = 60
    else:
        # Fallback just in case
        duration_seconds = 2 * 3600  # 2 hours

    hours = duration_seconds / 3600.0
    
    volunteer.status = ActivityVolunteer.Status.COMPLETED
    volunteer.hours_contributed = round(hours, 2)
    volunteer.completed_at = now
    volunteer.save()
    
    # Format message for frontend
    total_minutes = int(duration_seconds // 60)
    display_hours = total_minutes // 60
    display_minutes = total_minutes % 60
    
    time_str = f"{display_hours} horas y {display_minutes} minutos" if display_hours > 0 else f"{display_minutes} minutos"
    
    return Response({
        "message": f"¡Tarea Completada! Has acumulado {time_str} de voluntariado.",
        "hours": display_hours,
        "minutes": display_minutes
    })

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def coordinator_activities(request):
    from django.db.models import Q
    scope = request.query_params.get("scope", "mine")
    can_view_all = (
        request.user.is_superuser
        or request.user.has_perm("manage_campaigns")
        or request.user.has_perm("manage_activities")
    )
    qs = CampaignActivity.objects.select_related("campaign", "location", "responsable").prefetch_related(
        "volunteers__user", "skill_requirements__skill"
    ).order_by("-created_at")

    if scope == "all" and can_view_all:
        activities = qs
    else:
        activities = qs.filter(
            Q(responsable=request.user) | Q(campaign__manager=request.user)
        ).distinct()

    serializer = CampaignActivitySerializer(activities, many=True)
    return Response(serializer.data)


def _has_coordinator_activity_perm(user, activity):
    return (
        user.is_superuser
        or activity.responsable == user
        or (activity.campaign and activity.campaign.manager == user)
        or user.has_perm("manage_campaigns")
        or user.has_perm("manage_activities")
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def coordinator_mark_attendance(request, pk):
    # pk is the ActivityVolunteer ID
    volunteer = get_object_or_404(ActivityVolunteer.objects.select_related("activity", "user"), id=pk)

    if not _has_coordinator_activity_perm(request.user, volunteer.activity):
        return Response({"error": "No tienes permiso para modificar esta actividad."}, status=403)

    action = request.data.get("action")
    from django.utils import timezone
    from users.models import VolunteerProfile
    now = timezone.now()

    if action == "approve":
        if volunteer.status != ActivityVolunteer.Status.APPLIED:
            return Response({"error": "Solo se pueden aprobar postulantes en estado Postulado."}, status=400)
        volunteer.status = ActivityVolunteer.Status.APPROVED
        volunteer.save(update_fields=["status"])
        Notification.objects.create(
            user=volunteer.user,
            title="Postulación Aprobada",
            message=f"Fuiste aprobado para participar en '{volunteer.activity.title}'.",
            notification_type=Notification.NotificationType.ACTIVITY,
        )
        return Response({"message": "Postulante aprobado exitosamente."})

    if action == "mark_absent":
        if volunteer.status not in (ActivityVolunteer.Status.APPROVED, ActivityVolunteer.Status.APPLIED):
            return Response({"error": "No se puede marcar ausencia en el estado actual."}, status=400)
        volunteer.status = ActivityVolunteer.Status.REJECTED
        volunteer.save(update_fields=["status"])
        return Response({"message": "Registro actualizado a ausente/rechazado."})

    if action == "check_in":
        if volunteer.status != ActivityVolunteer.Status.APPROVED:
            return Response({"error": "El voluntario no está en estado Aprobado."}, status=400)
        volunteer.status = ActivityVolunteer.Status.PRESENT
        volunteer.arrived_at = now
        volunteer.save(update_fields=["status", "arrived_at"])
        return Response({"message": "Check-in manual registrado exitosamente."})

    if action == "check_out":
        if volunteer.status != ActivityVolunteer.Status.PRESENT:
            return Response({"error": "El voluntario debe marcar check-in antes de finalizar."}, status=400)

        if volunteer.arrived_at:
            duration_seconds = (now - volunteer.arrived_at).total_seconds()
            if duration_seconds < 60:
                duration_seconds = 60
        else:
            duration_seconds = 2 * 3600

        hours = round(duration_seconds / 3600.0, 2)
        volunteer.status = ActivityVolunteer.Status.COMPLETED
        volunteer.hours_contributed = hours
        volunteer.completed_at = now
        volunteer.save(update_fields=["status", "hours_contributed", "completed_at"])

        profile, _ = VolunteerProfile.objects.get_or_create(
            user=volunteer.user, defaults={"ciudad": "", "pais": ""}
        )
        profile.total_hours = (profile.total_hours or 0) + max(1, int(round(hours)))
        profile.save(update_fields=["total_hours"])
        return Response({"message": f"Check-out registrado ({hours}h acreditadas)."})

    return Response({"error": "Acción inválida."}, status=400)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def coordinator_activity_status(request, pk):
    activity = get_object_or_404(CampaignActivity.objects.select_related("campaign"), pk=pk)
    if not _has_coordinator_activity_perm(request.user, activity):
        return Response({"error": "No tienes permiso para cambiar el estado."}, status=403)

    new_status = request.data.get("status")
    valid = {c[0] for c in CampaignActivity.ActivityStatus.choices}
    if new_status not in valid:
        return Response({"error": "Estado inválido."}, status=400)

    activity.status = new_status
    activity.save(update_fields=["status"])

    if new_status == CampaignActivity.ActivityStatus.IN_PROGRESS:
        for av in activity.volunteers.filter(status=ActivityVolunteer.Status.APPROVED).select_related("user"):
            Notification.objects.create(
                user=av.user,
                title="Actividad Iniciada",
                message=f"La actividad '{activity.title}' ha iniciado. Recuerda registrar tu llegada con el QR.",
                notification_type=Notification.NotificationType.ACTIVITY,
            )

    return Response({"id": activity.id, "status": activity.status})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def coordinator_broadcast(request, pk):
    activity = get_object_or_404(CampaignActivity.objects.select_related("campaign"), pk=pk)
    if not _has_coordinator_activity_perm(request.user, activity):
        return Response({"error": "No tienes permiso para enviar avisos en esta actividad."}, status=403)

    title = (request.data.get("title") or "").strip() or f"Aviso: {activity.title}"
    message = (request.data.get("message") or "").strip()
    if not message:
        return Response({"error": "El mensaje es obligatorio."}, status=400)

    recipients = activity.volunteers.filter(
        status__in=[
            ActivityVolunteer.Status.APPROVED,
            ActivityVolunteer.Status.PRESENT,
            ActivityVolunteer.Status.INVITED,
        ]
    ).select_related("user")

    sent = 0
    for av in recipients:
        Notification.objects.create(
            user=av.user,
            title=title,
            message=message,
            notification_type=Notification.NotificationType.ACTIVITY,
        )
        sent += 1

    return Response({"sent": sent, "message": f"Aviso enviado a {sent} voluntario(s)."})


class CampaignAnnouncementViewSet(viewsets.ModelViewSet):
    queryset = CampaignAnnouncement.objects.all()
    serializer_class = CampaignAnnouncementSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = CampaignAnnouncement.objects.all()
        campaign_id = self.request.query_params.get("campaign_id")
        if campaign_id:
            queryset = queryset.filter(campaign_id=campaign_id)
        return queryset

    def perform_create(self, serializer):
        # 1. Save the announcement with current user as author
        announcement = serializer.save(created_by=self.request.user)
        
        # 2. Get the campaign and verify authorization
        campaign = announcement.campaign
        role_name = self.request.user.role.name.lower() if self.request.user.role else ""
        is_manager = campaign.manager == self.request.user
        is_creator = campaign.created_by == self.request.user
        is_admin = self.request.user.is_superuser or role_name in ["admin", "administrador"]
        
        if not (is_manager or is_creator or is_admin or self.request.user.has_perm("users.publish_announcements")):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("No tienes permisos para publicar comunicados en esta campaña.")
from task.agents import VolunteerMatchmakerAgent
from users.models import User, Notification

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def suggest_volunteers_for_activity(request, pk):
    activity = get_object_or_404(CampaignActivity, pk=pk)
    if not (request.user.is_superuser or request.user.has_perm("manage_activities") or request.user.has_perm("manage_campaigns") or activity.responsable == request.user or activity.campaign.manager == request.user or activity.campaign.created_by == request.user):
        return Response({"error": "No tienes permiso."}, status=403)
        
    volunteers = User.objects.filter(is_active=True, role__permissions__codename='participate_activities').select_related('profile').prefetch_related('skills').distinct()
    agent = VolunteerMatchmakerAgent(target=activity, volunteers=volunteers, is_campaign_activity=True)
    ranked = agent.suggest()
    
    result = []
    for r in ranked:
        v = r["volunteer"]
        result.append({
            "id": v.id,
            "username": v.username,
            "email": v.email,
            "telefono": getattr(v, 'telefono', None),
            "city": getattr(getattr(v, 'profile', None), 'ciudad', None),
            "experience_level": getattr(getattr(v, 'profile', None), 'experience_level', 1),
            "agent_score": r["score"],
            "agent_reasoning": r["reasoning"],
            "is_recommended": r["is_recommended"],
        })
    return Response(result)

@api_view(["POST"])
@permission_classes([IsAuthenticated])
def invite_volunteer_to_activity(request, pk):
    activity = get_object_or_404(CampaignActivity, pk=pk)
    if not (request.user.is_superuser or request.user.has_perm("manage_activities") or request.user.has_perm("manage_campaigns") or activity.responsable == request.user or activity.campaign.manager == request.user or activity.campaign.created_by == request.user):
        return Response({"error": "No tienes permiso."}, status=403)

    volunteer_id = request.data.get("volunteer_id")
    volunteer = get_object_or_404(User, id=volunteer_id)
    
    relation, created = ActivityVolunteer.objects.get_or_create(
        activity=activity,
        user=volunteer,
        defaults={"status": ActivityVolunteer.Status.INVITED}
    )
    
    if not created and relation.status != ActivityVolunteer.Status.INVITED:
        return Response({"error": f"El voluntario ya está asociado con estado: {relation.status}"}, status=400)
        
    relation.status = ActivityVolunteer.Status.INVITED
    relation.save()
    
    Notification.objects.create(
        user=volunteer,
        title="Invitación a Actividad",
        message=f"Has sido invitado a participar en la actividad '{activity.title}' por tu compatibilidad.",
        notification_type=Notification.NotificationType.ACTIVITY
    )
    
    return Response({"message": "Invitación enviada exitosamente."})

@api_view(["POST"])
@permission_classes([IsAuthenticated])
def respond_activity_invitation(request, pk):
    activity = get_object_or_404(CampaignActivity, pk=pk)
    try:
        relation = ActivityVolunteer.objects.get(activity=activity, user=request.user, status=ActivityVolunteer.Status.INVITED)
    except ActivityVolunteer.DoesNotExist:
        return Response({"error": "No tienes una invitación pendiente para esta actividad."}, status=404)
        
    action = request.data.get("action")
    if action == "accept":
        relation.status = ActivityVolunteer.Status.APPROVED
        relation.save()
        return Response({"message": "Invitación aceptada. ¡Gracias por participar!"})
    elif action == "reject":
        relation.delete()
        return Response({"message": "Invitación rechazada."})
    else:
        return Response({"error": "Acción inválida."}, status=400)


def _user_can_manage_campaign_resources(user, campaign):
    if not (user and user.is_authenticated):
        return False
    return (
        user.is_superuser
        or user.has_perm("manage_campaigns")
        or user.has_perm("manage_donations")
        or campaign.manager_id == user.id
        or campaign.created_by_id == user.id
    )


class CampaignExpenseViewSet(viewsets.ModelViewSet):
    """
    Control Presupuestario Real y Libro de Egresos / Gastos por campaña.
    """
    queryset = CampaignExpense.objects.select_related("campaign", "activity", "created_by", "approved_by").all()
    serializer_class = CampaignExpenseSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = super().get_queryset()
        campaign_id = self.request.query_params.get("campaign_id")
        if campaign_id:
            qs = qs.filter(campaign_id=campaign_id)
        status_filter = self.request.query_params.get("status")
        if status_filter:
            qs = qs.filter(status=status_filter)
        return qs

    def perform_create(self, serializer):
        campaign = serializer.validated_data["campaign"]
        if not _user_can_manage_campaign_resources(self.request.user, campaign):
            raise PermissionDenied("No tienes permisos para registrar egresos en esta campaña.")
        initial_status = serializer.validated_data.get("status", CampaignExpense.Status.APPROVED)
        approved_by = (
            self.request.user
            if initial_status in (CampaignExpense.Status.APPROVED, CampaignExpense.Status.PAID)
            else None
        )
        serializer.save(created_by=self.request.user, approved_by=approved_by)

    def perform_update(self, serializer):
        if not _user_can_manage_campaign_resources(self.request.user, serializer.instance.campaign):
            raise PermissionDenied("No tienes permisos para modificar este egreso.")
        serializer.save()

    def perform_destroy(self, instance):
        if not _user_can_manage_campaign_resources(self.request.user, instance.campaign):
            raise PermissionDenied("No tienes permisos para eliminar este egreso.")
        instance.delete()

    @action(detail=True, methods=["patch", "post"])
    def set_status(self, request, pk=None):
        expense = self.get_object()
        if not _user_can_manage_campaign_resources(request.user, expense.campaign):
            return Response({"error": "No tienes permisos para aprobar o pagar egresos."}, status=403)
        new_status = request.data.get("status")
        valid_statuses = {c[0] for c in CampaignExpense.Status.choices}
        if new_status not in valid_statuses:
            return Response({"error": f"Estado inválido. Opciones: {sorted(valid_statuses)}"}, status=400)
        expense.status = new_status
        if new_status in (CampaignExpense.Status.APPROVED, CampaignExpense.Status.PAID):
            expense.approved_by = request.user
        expense.save(update_fields=["status", "approved_by", "updated_at"])
        return Response(self.get_serializer(expense).data)


class CampaignResourceAllocationViewSet(viewsets.ModelViewSet):
    """
    Kardex y Actas de Entrega de Inventario Físico de Campaña:
    controla stock comprometido, en tránsito y entregado sin sobrepasar existencias.
    """
    queryset = CampaignResourceAllocation.objects.select_related(
        "campaign", "donation_item", "donation_item__donation", "activity", "task", "allocated_by"
    ).all()
    serializer_class = CampaignResourceAllocationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = super().get_queryset()
        campaign_id = self.request.query_params.get("campaign_id")
        if campaign_id:
            qs = qs.filter(campaign_id=campaign_id)
        return qs

    def perform_create(self, serializer):
        campaign = serializer.validated_data["campaign"]
        if not _user_can_manage_campaign_resources(self.request.user, campaign):
            raise PermissionDenied("No tienes permisos para despachar recursos de esta campaña.")

        donation_item = serializer.validated_data.get("donation_item")
        qty = serializer.validated_data.get("quantity_allocated", 1)
        item_name = (serializer.validated_data.get("item_name") or "").strip()

        if donation_item is not None:
            if donation_item.donation.campaign_id != campaign.id:
                raise DRFValidationError({"detail": "El artículo seleccionado no pertenece a esta campaña."})
            if donation_item.donation.status != Donation.DonationStatus.DISTRIBUTED:
                raise DRFValidationError({
                    "detail": "Confirma primero la recepción física del lote en la sede de campaña antes de entregarlo."
                })
            committed = (
                CampaignResourceAllocation.objects.filter(donation_item=donation_item)
                .exclude(status=CampaignResourceAllocation.AllocationStatus.CANCELLED)
                .aggregate(total=Sum("quantity_allocated"))["total"]
                or 0
            )
            available = donation_item.quantity - committed
            if qty > available:
                raise DRFValidationError({
                    "detail": f"Stock insuficiente para '{donation_item.name}': disponible {max(0, available)}, solicitado {qty}."
                })
            if not item_name:
                item_name = donation_item.name

        status_val = serializer.validated_data.get("status", CampaignResourceAllocation.AllocationStatus.DISPATCHED)
        delivered_at = timezone.now() if status_val == CampaignResourceAllocation.AllocationStatus.DELIVERED else None
        serializer.save(
            allocated_by=self.request.user,
            item_name=item_name or "Recurso de campaña",
            delivered_at=delivered_at,
        )

    @action(detail=True, methods=["patch", "post"])
    def set_status(self, request, pk=None):
        allocation = self.get_object()
        if not _user_can_manage_campaign_resources(request.user, allocation.campaign):
            return Response({"error": "No tienes permisos para actualizar esta entrega."}, status=403)
        new_status = request.data.get("status")
        valid_statuses = {c[0] for c in CampaignResourceAllocation.AllocationStatus.choices}
        if new_status not in valid_statuses:
            return Response({"error": f"Estado inválido. Opciones: {sorted(valid_statuses)}"}, status=400)
        allocation.status = new_status
        if new_status == CampaignResourceAllocation.AllocationStatus.DELIVERED and not allocation.delivered_at:
            allocation.delivered_at = timezone.now()
        allocation.save(update_fields=["status", "delivered_at"])
        return Response(self.get_serializer(allocation).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def campaign_resources_summary(request, pk):
    """
    Resumen financiero real y Kardex de existencias disponibles por campaña.
    GET /api/campaigns/<pk>/resources-summary/
    """
    campaign = get_object_or_404(Campaign, pk=pk)
    if not _user_can_manage_campaign_resources(request.user, campaign):
        return Response({"error": "No tienes permiso para ver los recursos de esta campaña."}, status=403)

    campaign_donations = (
        Donation.objects.filter(campaign=campaign)
        .select_related("donor")
        .prefetch_related("items")
    )

    donations_money_accepted = float(
        campaign_donations.filter(
            status__in=[Donation.DonationStatus.ACCEPTED, Donation.DonationStatus.DISTRIBUTED],
            money_amount__gt=0,
        ).aggregate(total=Sum("money_amount"))["total"]
        or 0
    )
    collected_field = float(campaign.collected_amount or 0)
    total_funds_raised = round(max(donations_money_accepted, collected_field), 2)

    expenses_qs = CampaignExpense.objects.filter(campaign=campaign)
    expenses_committed = float(
        expenses_qs.filter(
            status__in=[CampaignExpense.Status.APPROVED, CampaignExpense.Status.PAID]
        ).aggregate(total=Sum("amount"))["total"]
        or 0
    )
    expenses_pending = float(
        expenses_qs.filter(status=CampaignExpense.Status.PENDING).aggregate(total=Sum("amount"))["total"] or 0
    )
    available_balance = round(total_funds_raised - expenses_committed, 2)
    execution_pct = round((expenses_committed / total_funds_raised) * 100, 1) if total_funds_raised > 0 else 0.0

    by_category = []
    for cat_code, cat_label in CampaignExpense.Category.choices:
        cat_sum = float(
            expenses_qs.filter(
                category=cat_code,
                status__in=[CampaignExpense.Status.APPROVED, CampaignExpense.Status.PAID],
            ).aggregate(total=Sum("amount"))["total"]
            or 0
        )
        if cat_sum > 0:
            by_category.append({"category": cat_code, "label": cat_label, "total": round(cat_sum, 2)})

    # Kardex por artículo físico recibido o comprometido para la campaña
    alloc_by_item = {}
    for alloc in CampaignResourceAllocation.objects.filter(campaign=campaign).exclude(
        status=CampaignResourceAllocation.AllocationStatus.CANCELLED
    ):
        if alloc.donation_item_id:
            entry = alloc_by_item.setdefault(alloc.donation_item_id, {"allocated": 0, "delivered": 0})
            entry["allocated"] += alloc.quantity_allocated
            if alloc.status == CampaignResourceAllocation.AllocationStatus.DELIVERED:
                entry["delivered"] += alloc.quantity_allocated

    kardex_items = []
    for d in campaign_donations.filter(
        status__in=[Donation.DonationStatus.ACCEPTED, Donation.DonationStatus.DISTRIBUTED]
    ).order_by("-created_at"):
        for item in d.items.all():
            alloc_info = alloc_by_item.get(item.id, {"allocated": 0, "delivered": 0})
            available_qty = max(0, item.quantity - alloc_info["allocated"])
            kardex_items.append({
                "id": item.id,
                "donation_id": d.id,
                "donation_status": d.status,
                "donor_username": d.donor.username if d.donor else "Anónimo",
                "received_at": d.created_at,
                "name": item.name,
                "description": item.description,
                "condition": item.condition,
                "estimated_value": float(item.estimated_value or 0),
                "quantity_total": item.quantity,
                "quantity_allocated": alloc_info["allocated"],
                "quantity_delivered": alloc_info["delivered"],
                "quantity_available": available_qty,
            })

    return Response({
        "campaign": {
            "id": campaign.id,
            "title": campaign.title,
            "city": campaign.city,
            "status": campaign.status,
            "goal_amount": float(campaign.goal_amount or 0),
        },
        "finance": {
            "goal_amount": float(campaign.goal_amount or 0),
            "donations_money_accepted": round(donations_money_accepted, 2),
            "total_funds_raised": total_funds_raised,
            "expenses_committed": round(expenses_committed, 2),
            "expenses_pending": round(expenses_pending, 2),
            "available_balance": available_balance,
            "execution_pct": execution_pct,
            "by_category": by_category,
        },
        "kardex": {
            "items": kardex_items,
            "total_received_units": sum(
                i["quantity_total"] for i in kardex_items if i["donation_status"] == Donation.DonationStatus.DISTRIBUTED
            ),
            "total_in_transit_units": sum(
                i["quantity_total"] for i in kardex_items if i["donation_status"] == Donation.DonationStatus.ACCEPTED
            ),
            "total_available_units": sum(
                i["quantity_available"] for i in kardex_items if i["donation_status"] == Donation.DonationStatus.DISTRIBUTED
            ),
            "total_delivered_units": sum(i["quantity_delivered"] for i in kardex_items),
        },
    })

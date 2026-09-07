from rest_framework import viewsets, permissions

from .models import Campaign, CampaignActivity, CampaignAnnouncement
from .serializers import CampaignSerializer, CampaignActivitySerializer, ActivityLocationSerializer, ActivityLocation, CampaignAnnouncementSerializer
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
        if user.is_superuser or user.has_perm("manage_activities") or user.has_perm("manage_campaigns"):
            return ActivityVolunteer.objects.select_related("user", "activity").all()
        from django.db import models
        return ActivityVolunteer.objects.filter(
            models.Q(user=user) | 
            models.Q(activity__responsable=user) |
            models.Q(activity__campaign__manager=user) |
            models.Q(activity__campaign__created_by=user)
        ).select_related("user", "activity").distinct()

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
    # Fetch activities where this user is the responsable
    activities = CampaignActivity.objects.filter(responsable=request.user).prefetch_related(
        'volunteers__user', 'campaign'
    )
    serializer = CampaignActivitySerializer(activities, many=True)
    return Response(serializer.data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def coordinator_mark_attendance(request, pk):
    # pk is the ActivityVolunteer ID
    volunteer = get_object_or_404(ActivityVolunteer, id=pk)
    
    # Ensure the user making this request is the responsable for the activity
    if volunteer.activity.responsable != request.user and not request.user.has_perm("manage_campaigns"):
        return Response({"error": "No tienes permiso para modificar esta actividad."}, status=403)
    
    action = request.data.get("action")
    from django.utils import timezone
    now = timezone.now()

    if action == "check_in":
        if volunteer.status != ActivityVolunteer.Status.APPROVED:
            return Response({"error": "El voluntario no está en estado Aprobado."}, status=400)
        volunteer.status = ActivityVolunteer.Status.PRESENT
        volunteer.arrived_at = now
        volunteer.save()
        return Response({"message": "Check-in manual registrado exitosamente."})

    elif action == "check_out":
        if volunteer.status != ActivityVolunteer.Status.PRESENT:
            return Response({"error": "El voluntario debe marcar check-in antes de finalizar."}, status=400)
        
        # Calculate time
        if volunteer.arrived_at:
            duration_seconds = (now - volunteer.arrived_at).total_seconds()
            if duration_seconds < 60: duration_seconds = 60
        else:
            duration_seconds = 2 * 3600
            
        hours = duration_seconds / 3600.0
        
        volunteer.status = ActivityVolunteer.Status.COMPLETED
        volunteer.hours_contributed = round(hours, 2)
        volunteer.completed_at = now
        volunteer.save()
        return Response({"message": "Check-out manual registrado exitosamente."})
    
    return Response({"error": "Acción inválida."}, status=400)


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

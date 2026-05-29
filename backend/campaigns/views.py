from rest_framework import viewsets, permissions

from .models import Campaign, CampaignActivity
from .serializers import CampaignSerializer, CampaignActivitySerializer, ActivityLocationSerializer, ActivityLocation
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
class CampaignViewSet(viewsets.ModelViewSet): 
    queryset = Campaign.objects.all()
    serializer_class = CampaignSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]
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
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]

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


class ActivityLocationViewSet(viewsets.ModelViewSet):
    queryset = ActivityLocation.objects.all()
    serializer_class = ActivityLocationSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]
    
class ActivityVolunteerViewSet(viewsets.ModelViewSet):
    queryset = ActivityVolunteer.objects.select_related("user", "activity").all()
    serializer_class = ActivityVolunteerSerializer
    permission_classes = [IsAuthenticated]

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

    location = CampaignService.set_location(activity, request.data)

    return Response({
        "message": "Ubicación guardada",
        "location_id": location.id
    })

@api_view(["DELETE"])
def api_cancel_application(request, pk):
    application = ActivityVolunteer.objects.get(id=pk)
    application.delete()
    return Response({"ok": True})
    
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def activity_skills(request, pk):
    activity = get_object_or_404(CampaignActivity, pk=pk)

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
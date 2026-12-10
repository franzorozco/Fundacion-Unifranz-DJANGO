from rest_framework import viewsets, permissions
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.decorators import api_view, permission_classes, action
from rest_framework.response import Response
from .permissions import HasUsersPermission, HasRolesPermission, HasSkillsPermission

from .models import Role, User, Permission, Skill, UserSkill, VolunteerProfile, Notification
from .serializers import (
    RoleSerializer,
    UserSerializer,
    PermissionSerializer,
    SkillSerializer,
    UserSkillSerializer,
    VolunteerProfileSerializer,
    NotificationSerializer
)

class PermissionViewSet(viewsets.ModelViewSet):
    queryset = Permission.objects.all().order_by('id')
    serializer_class = PermissionSerializer
    permission_classes = [IsAuthenticated]


class UserViewSet(viewsets.ModelViewSet):
    queryset = User.objects.all()
    serializer_class = UserSerializer

    def get_permissions(self):
        if self.action == "create":
            return [permissions.AllowAny()]
        if self.action in [
            "update",
            "partial_update",
            "destroy",
            "restore",
            "discharge_volunteer",
            "toggle_availability",
            "notify",
            "reactivate_volunteer",
        ]:
            return [permissions.IsAuthenticated(), HasUsersPermission()]
        return [permissions.IsAuthenticated()]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        
        if not user or not user.is_authenticated:
            return User.objects.none()

        # If they are superuser or have manage_users/manage_collaborators permission, they can query anything
        if user.is_superuser or user.has_perm("manage_users") or user.has_perm("manage_collaborators"):
            role = self.request.query_params.get('role')
            permission = self.request.query_params.get('permission')
            if role:
                queryset = queryset.filter(role__name__iexact=role)
            if permission:
                queryset = queryset.filter(role__permissions__codename=permission).distinct()
            return queryset
            
        # Otherwise, they can ONLY see users with role='Voluntario' or themselves
        from django.db.models import Q
        queryset = queryset.filter(
            Q(role__name__iexact='Voluntario') | 
            Q(id=user.id)
        )
        
        role = self.request.query_params.get('role')
        if role:
            queryset = queryset.filter(role__name__iexact=role)
            
        return queryset

    def destroy(self, request, *args, **kwargs):
        """Baja lógica (Soft Delete). Desactiva al usuario en lugar de borrarlo físicamente."""
        instance = self.get_object()
        instance.is_active = False
        instance.save()
        return Response({"status": "user deactivated"}, status=204)

    @action(detail=True, methods=['post'], url_path='restore')
    def restore(self, request, pk=None):
        """Restaura un usuario inactivo (Baja Lógica -> Activo)."""
        instance = self.get_object()
        instance.is_active = True
        instance.save()
        return Response({"status": "user restored"})

    @action(detail=True, methods=['post'], url_path='discharge-volunteer')
    def discharge_volunteer(self, request, pk=None):
        """Cambia el rol de un colaborador a 'Invitado' para darlo de baja operativamente."""
        instance = self.get_object()
        guest_role = Role.objects.filter(name__iexact="Invitado").first()
        if not guest_role:
            return Response({"error": "El rol 'Invitado' no existe en el sistema."}, status=400)

        instance.role = guest_role
        instance.is_active_volunteer = False
        instance.save(update_fields=["role", "is_active_volunteer"])

        Notification.objects.create(
            user=instance,
            title="Actualización de estado de voluntariado",
            message="Tu rol operativo de voluntario fue desactivado por coordinación. Puedes volver a postularte cuando lo desees.",
            notification_type=Notification.NotificationType.INFO,
        )
        return Response({"status": "volunteer discharged, role changed to guest"})

    @action(detail=True, methods=['post'], url_path='reactivate-volunteer')
    def reactivate_volunteer(self, request, pk=None):
        """Reactiva a un usuario como colaborador con rol 'Voluntario'."""
        instance = self.get_object()
        vol_role = Role.objects.filter(name__iexact="Voluntario").first()
        if not vol_role:
            return Response({"error": "El rol 'Voluntario' no existe en el sistema."}, status=400)

        instance.role = vol_role
        instance.is_active = True
        instance.is_active_volunteer = True
        instance.save(update_fields=["role", "is_active", "is_active_volunteer"])

        Notification.objects.create(
            user=instance,
            title="¡Bienvenido nuevamente como Voluntario!",
            message="Tu perfil de colaborador ha sido reactivado por coordinación.",
            notification_type=Notification.NotificationType.INFO,
        )
        return Response({"status": "volunteer reactivated"})

    @action(detail=True, methods=['post'], url_path='toggle-availability')
    def toggle_availability(self, request, pk=None):
        """Alterna o actualiza la disponibilidad operativa del colaborador."""
        instance = self.get_object()
        profile, _ = VolunteerProfile.objects.get_or_create(
            user=instance,
            defaults={"ciudad": "", "pais": ""}
        )
        explicit = request.data.get("is_available")
        if explicit is not None:
            profile.is_available = bool(explicit)
        else:
            profile.is_available = not profile.is_available
        profile.save(update_fields=["is_available"])
        return Response({
            "id": instance.id,
            "is_available": profile.is_available,
        })

    @action(detail=True, methods=['post'], url_path='notify')
    def notify(self, request, pk=None):
        """Envía una notificación directa al colaborador."""
        instance = self.get_object()
        title = (request.data.get("title") or "").strip()
        message = (request.data.get("message") or "").strip()
        notif_type = request.data.get("notification_type") or Notification.NotificationType.INFO
        valid_types = {c[0] for c in Notification.NotificationType.choices}
        if notif_type not in valid_types:
            notif_type = Notification.NotificationType.INFO

        if not title or not message:
            return Response({"error": "El título y mensaje son obligatorios."}, status=400)

        notif = Notification.objects.create(
            user=instance,
            title=title,
            message=message,
            notification_type=notif_type,
        )
        return Response(NotificationSerializer(notif).data, status=201)

    @action(detail=True, methods=['get'], url_path='donations')
    def donations(self, request, pk=None):
        """Lista las donaciones registradas por este colaborador."""
        instance = self.get_object()
        from donations.models import Donation
        qs = Donation.objects.filter(donor=instance).select_related("campaign").prefetch_related("items").order_by("-created_at")
        data = [
            {
                "id": d.id,
                "destination_type": d.destination_type,
                "campaign": d.campaign_id,
                "campaign_title": d.campaign.title if d.campaign else None,
                "status": d.status,
                "money_amount": float(d.money_amount) if getattr(d, "money_amount", None) is not None else None,
                "notes": getattr(d, "notes", "") or "",
                "items_count": d.items.count() if hasattr(d, "items") else 0,
                "created_at": d.created_at,
            }
            for d in qs
        ]
        return Response(data)


class RoleViewSet(viewsets.ModelViewSet):
    queryset = Role.objects.all()
    serializer_class = RoleSerializer
    permission_classes = [IsAuthenticated, HasRolesPermission]


class SkillViewSet(viewsets.ModelViewSet):
    queryset = Skill.objects.all().order_by("id")
    serializer_class = SkillSerializer

    def get_permissions(self):
        if self.action in ["list", "retrieve"]:
            return [permissions.IsAuthenticated()]
        return [permissions.IsAuthenticated(), HasSkillsPermission()]


class UserSkillViewSet(viewsets.ModelViewSet):
    queryset = UserSkill.objects.all()
    serializer_class = UserSkillSerializer
    permission_classes = [IsAuthenticated]


class VolunteerProfileViewSet(viewsets.ModelViewSet):
    queryset = VolunteerProfile.objects.all()
    serializer_class = VolunteerProfileSerializer
    permission_classes = [IsAuthenticated]


@api_view(['GET', 'PUT'])
@permission_classes([IsAuthenticated])
def me(request):
    user = request.user

    if request.method == 'GET':
        serializer = UserSerializer(user)
        return Response(serializer.data)

    if request.method == 'PUT':
        serializer = UserSerializer(user, data=request.data, partial=True)  # partial=True permite cambios parciales
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data)
        return Response(serializer.errors, status=400)


class NotificationViewSet(viewsets.ModelViewSet):
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Notification.objects.filter(user=self.request.user)

    @action(detail=True, methods=['post'], url_path='mark-read')
    def mark_read(self, request, pk=None):
        notification = self.get_object()
        notification.is_read = True
        notification.save()
        return Response({"status": "notification marked as read"})

    @action(detail=False, methods=['post'], url_path='mark-all-read')
    def mark_all_read(self, request):
        Notification.objects.filter(user=request.user, is_read=False).update(is_read=True)
        return Response({"status": "all notifications marked as read"})

    @action(detail=False, methods=['get'], url_path='unread-count')
    def unread_count(self, request):
        count = Notification.objects.filter(user=request.user, is_read=False).count()
        return Response({"count": count})

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def pending_invitations(request):
    user = request.user
    
    # Tareas
    from task.models import TaskVolunteer
    task_invites = TaskVolunteer.objects.filter(volunteer=user, status=TaskVolunteer.VolunteerStatus.INVITED)
    
    # Actividades de Campaña
    from campaigns.models import ActivityVolunteer
    campaign_invites = ActivityVolunteer.objects.filter(user=user, status=ActivityVolunteer.Status.INVITED)
    
    # Recojo de Donaciones
    from volunteer.models import VolunteerAssignment
    donation_invites = VolunteerAssignment.objects.filter(volunteer=user, status=VolunteerAssignment.AssignmentStatus.INVITED)
    
    data = {
        "tasks": [
            {
                "id": ti.task.id,
                "title": ti.task.title,
                "city": ti.task.city,
                "scheduled_date": ti.task.scheduled_date,
            } for ti in task_invites
        ],
        "campaign_activities": [
            {
                "id": ci.activity.id,
                "title": ci.activity.title,
                "campaign_title": ci.activity.campaign.title if ci.activity.campaign else None,
                "start_date": ci.activity.start_time,
            } for ci in campaign_invites
        ],
        "donations": [
            {
                "id": di.id, # the assignment id
                "title": di.title,
                "description": di.description,
                "scheduled_date": di.scheduled_date,
                "donation_id": di.donation.id if di.donation else None
            } for di in donation_invites
        ]
    }
    return Response(data)

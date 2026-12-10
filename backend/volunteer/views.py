from django.utils import timezone
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.parsers import (
    MultiPartParser,
    FormParser,
    JSONParser
)
from users.models import Notification, Role, VolunteerProfile


class HasVolunteerManagementPermission(permissions.BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and (
                user.is_superuser
                or user.is_staff
                or user.has_perm("manage_volunteers")
                or user.has_perm("manage_activities")
                or user.has_perm("view_admin_dashboard")
            )
        )


def _is_volunteer_manager(user):
    return bool(
        user
        and user.is_authenticated
        and (
            user.is_superuser
            or user.is_staff
            or user.has_perm("manage_volunteers")
            or user.has_perm("manage_activities")
            or user.has_perm("view_admin_dashboard")
        )
    )


def approve_volunteer_application_instance(application, reviewer, admin_comment=""):
    """
    Aplica la aprobación real de una postulación de voluntariado:
    actualiza estado, asigna rol Voluntario, inicializa VolunteerProfile y notifica al usuario.
    """
    application.status = VolunteerApplication.Status.APPROVED
    application.reviewed_by = reviewer
    application.reviewed_at = timezone.now()
    if admin_comment is not None:
        application.admin_comment = admin_comment
    application.save()

    user = application.user
    try:
        voluntario_role = Role.objects.get(name="Voluntario")
        user.role = voluntario_role
        user.save(update_fields=["role"])
    except Role.DoesNotExist:
        pass

    VolunteerProfile.objects.get_or_create(
        user=user,
        defaults={
            "ciudad": application.ciudad or "Cochabamba",
            "pais": "Bolivia",
            "is_available": True,
            "experience_level": 2 if (application.experiencia or "").strip() else 1,
        },
    )

    Notification.objects.create(
        user=user,
        title="Postulación de Voluntariado Aprobada",
        message=(
            f"¡Felicidades {application.nombre}! Tu solicitud #{application.id} fue aprobada. "
            f"Ya puedes postularte a actividades y tareas de la fundación."
        ),
        notification_type=Notification.NotificationType.INFO,
    )
    return application



from .models import (
    VolunteerApplication,
    VolunteerInterview
)
from .serializers import (
    VolunteerApplicationSerializer,
    VolunteerApplicationAdminSerializer,
    VolunteerInterviewSerializer
)

class VolunteerApplicationViewSet(
    viewsets.ModelViewSet
):
    parser_classes = (
        MultiPartParser,
        FormParser,
        JSONParser
    )

    # =====================================================
    # QUERYSET
    # =====================================================
    def get_queryset(self):
        user = self.request.user
        if _is_volunteer_manager(user):
            return VolunteerApplication.objects.select_related("user", "interview").all()

        return VolunteerApplication.objects.filter(
            user=user
        ).select_related("user", "interview")

    # =====================================================
    # SERIALIZER
    # =====================================================
    def get_serializer_class(self):
        if _is_volunteer_manager(self.request.user):
            return VolunteerApplicationAdminSerializer

        return VolunteerApplicationSerializer

    # =====================================================
    # PERMISSIONS
    # =====================================================
    def get_permissions(self):
        return [permissions.IsAuthenticated()]

    # =====================================================
    # CREATE
    # =====================================================
    def perform_create(self, serializer):

        existing_application = (
            VolunteerApplication.objects.filter(
                user=self.request.user,
                status__in=[
                    "pending",
                    "under_review",
                    "approved"
                ]
            ).exists()
        )

        if existing_application:
            raise permissions.PermissionDenied(
                "Ya tienes una solicitud activa."
            )

        serializer.save(
            user=self.request.user
        )

    # =====================================================
    # APPROVE
    # =====================================================
    @action(
        detail=True,
        methods=["patch"],
        permission_classes=[HasVolunteerManagementPermission]
    )
    def approve(self, request, pk=None):
        application = self.get_object()
        approve_volunteer_application_instance(
            application,
            request.user,
            admin_comment=request.data.get("admin_comment", ""),
        )
        return Response({
            "message": "Solicitud aprobada",
            "status": application.status,
        })

    # =====================================================
    # REJECT
    # =====================================================
    @action(
        detail=True,
        methods=["patch"],
        permission_classes=[HasVolunteerManagementPermission]
    )
    def reject(self, request, pk=None):
        application = self.get_object()
        comment = request.data.get("admin_comment", "")
        application.status = "rejected"
        application.reviewed_by = request.user
        application.reviewed_at = timezone.now()
        application.admin_comment = comment
        application.save()

        Notification.objects.create(
            user=application.user,
            title="Actualización de Postulación de Voluntariado",
            message=(
                f"Hola {application.nombre}, tu postulación #{application.id} fue marcada como no aprobada."
                + (f" Motivo: {comment}" if comment else "")
            ),
            notification_type=Notification.NotificationType.INFO,
        )
        return Response({
            "message": "Solicitud rechazada",
            "status": application.status,
        })

    # =====================================================
    # UNDER REVIEW
    # =====================================================
    @action(
        detail=True,
        methods=["patch"],
        permission_classes=[HasVolunteerManagementPermission]
    )
    def under_review(self, request, pk=None):
        application = self.get_object()
        application.status = "under_review"
        application.reviewed_by = request.user
        application.reviewed_at = timezone.now()
        application.save()
        Notification.objects.create(
            user=application.user,
            title="Postulación en Revisión",
            message=f"Tu postulación #{application.id} está siendo revisada por el equipo coordinador.",
            notification_type=Notification.NotificationType.INFO,
        )
        return Response({
            "message": "Solicitud en revisión",
            "status": application.status,
        })

    # =====================================================
    # SCHEDULE INTERVIEW
    # =====================================================

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[HasVolunteerManagementPermission]
    )
    def schedule_interview(
        self,
        request,
        pk=None
    ):

        application = self.get_object()
        interview_date = request.data.get(
            "interview_date"
        )
        interview_time = request.data.get(
            "interview_time"
        )
        location = request.data.get(
            "location"
        )
        notes = request.data.get(
            "notes",
            ""
        )

        # VALIDATIONS
        if not interview_date:
            return Response(
                {
                    "error":
                    "La fecha es requerida"
                },
                status=400
            )

        if not interview_time:
            return Response(
                {
                    "error":
                    "La hora es requerida"
                },
                status=400
            )

        # CREATE OR UPDATE INTERVIEW
        interview, created = (
            VolunteerInterview.objects.update_or_create(
                volunteer_application=application,

                defaults={
                    "scheduled_by":
                        request.user,
                    "interview_date":
                        interview_date,
                    "interview_time":
                        interview_time,
                    "location":
                        location,
                    "notes":
                        notes,
                    "status":
                        "scheduled"
                }
            )
        )

        # UPDATE APPLICATION

        application.status = (
            "interview_scheduled"
        )
        application.reviewed_by = (
            request.user
        )
        application.reviewed_at = (
            timezone.now()
        )
        application.save()

        Notification.objects.create(
            user=application.user,
            title="Entrevista de Voluntariado Agendada",
            message=(
                f"Tienes entrevista programada el {interview_date} a las {interview_time} "
                f"en {location or 'Sede Central'}. {notes or ''}"
            ),
            notification_type=Notification.NotificationType.TASK,
        )

        return Response({
            "message":
                "Entrevista agendada",
            "interview_id":
                interview.id
        })




class VolunteerInterviewViewSet(
    viewsets.ReadOnlyModelViewSet
):

    queryset = (
        VolunteerInterview.objects.filter(
            volunteer_application__status=
            "interview_scheduled"
        )
        .select_related(
            "volunteer_application",
            "volunteer_application__user"
        )
    )

    serializer_class = (
        VolunteerInterviewSerializer
    )

    permission_classes = [
        HasVolunteerManagementPermission
    ]

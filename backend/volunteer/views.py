from django.utils import timezone
from rest_framework.parsers import JSONParser
from rest_framework import viewsets
from rest_framework import permissions
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.parsers import (
    MultiPartParser,
    FormParser,
    JSONParser
)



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
        if user.is_staff:
            return VolunteerApplication.objects.all()

        return VolunteerApplication.objects.filter(
            user=user
        )

    # =====================================================
    # SERIALIZER
    # =====================================================
    def get_serializer_class(self):
        if self.request.user.is_staff:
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
        permission_classes=[permissions.IsAdminUser]
    )

    def approve(self, request, pk=None):
        application = self.get_object()
        application.status = "approved"
        application.reviewed_by = request.user
        application.reviewed_at = timezone.now()
        application.admin_comment = request.data.get(
            "admin_comment",
            ""
        )

        application.save()

        # Cambiar el rol del usuario a "Voluntario"
        from users.models import Role
        try:
            voluntario_role = Role.objects.get(name="Voluntario")
            user = application.user
            user.role = voluntario_role
            user.save()
        except Role.DoesNotExist:
            pass

        return Response({
            "message": "Solicitud aprobada"
        })

    # =====================================================
    # REJECT
    # =====================================================
    @action(
        detail=True,
        methods=["patch"],
        permission_classes=[permissions.IsAdminUser]
    )

    def reject(self, request, pk=None):
        application = self.get_object()
        application.status = "rejected"
        application.reviewed_by = request.user
        application.reviewed_at = timezone.now()
        application.admin_comment = request.data.get(
            "admin_comment",
            ""
        )

        application.save()
        return Response({
            "message": "Solicitud rechazada"
        })

    # =====================================================
    # UNDER REVIEW
    # =====================================================
    @action(
        detail=True,
        methods=["patch"],
        permission_classes=[permissions.IsAdminUser]
    )

    def under_review(self, request, pk=None):
        application = self.get_object()
        application.status = "under_review"
        application.reviewed_by = request.user
        application.reviewed_at = timezone.now()
        application.save()
        return Response({
            "message": "Solicitud en revisión"
        })

    # =====================================================
    # SCHEDULE INTERVIEW
    # =====================================================

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[permissions.IsAdminUser]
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
        permissions.IsAdminUser
    ]

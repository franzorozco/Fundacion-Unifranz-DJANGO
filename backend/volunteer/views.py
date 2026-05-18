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

from .models import VolunteerApplication

from .serializers import (
    VolunteerApplicationSerializer,
    VolunteerApplicationAdminSerializer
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

        # ADMIN
        if user.is_staff:
            return VolunteerApplication.objects.all()

        # USER NORMAL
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
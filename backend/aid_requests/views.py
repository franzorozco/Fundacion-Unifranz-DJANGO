from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.parsers import MultiPartParser, FormParser
from django.db import models
from django.db import transaction
from django.contrib.auth import get_user_model
from django.utils import timezone
from users.models import Notification

from .models import (
    HelpRequest,
    HelpRequestItem,
    HelpRequestVerificationAssignment,
    HelpRequestVerificationReport,
    HelpRequestVerificationPhoto
)
from .serializers import (
    HelpRequestSerializer,
    HelpRequestVerificationAssignmentSerializer,
    HelpRequestVerificationReportSerializer
)

User = get_user_model()

class HelpRequestViewSet(viewsets.ModelViewSet):
    queryset = HelpRequest.objects.all()
    serializer_class = HelpRequestSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user

        if user.is_superuser or user.has_perm("manage_help_requests"):
            return HelpRequest.objects.all()
        elif user.has_perm("verify_help_request"):
            # Return requests where they are verifiers OR requests they created
            assigned_request_ids = HelpRequestVerificationAssignment.objects.filter(
                verifier=user
            ).values_list("help_request_id", flat=True)
            return HelpRequest.objects.filter(
                models.Q(id__in=assigned_request_ids) | models.Q(user=user)
            ).distinct()
        else:
            # Standard users only see their own requests
            return HelpRequest.objects.filter(user=user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    @action(detail=True, methods=["post"], url_path="assign")
    def assign_verifiers(self, request, pk=None):
        """
        Coordinators/Admins can assign one or more supervisors to verify the help request.
        """
        help_request = self.get_object()
        user = request.user

        if not user.is_superuser and not user.has_perm("manage_help_requests"):
            return Response(
                {"error": "No tienes permisos para asignar verificadores"},
                status=status.HTTP_403_FORBIDDEN
            )

        verifier_ids = request.data.get("verifier_ids", [])
        if not verifier_ids:
            return Response(
                {"error": "Debe proporcionar al menos un ID de verificador (verifier_ids)"},
                status=status.HTTP_400_BAD_REQUEST
            )

        supervisors = User.objects.filter(id__in=verifier_ids, role__permissions__codename="verify_help_request").distinct()
        if not supervisors.exists():
            return Response(
                {"error": "Ninguno de los IDs provistos pertenece a un usuario con el rol de Supervisor"},
                status=status.HTTP_400_BAD_REQUEST
            )

        with transaction.atomic():
            for supervisor in supervisors:
                # Get or create assignment
                assignment, created = HelpRequestVerificationAssignment.objects.get_or_create(
                    help_request=help_request,
                    verifier=supervisor,
                    defaults={"assigned_by": user, "status": HelpRequestVerificationAssignment.AssignmentStatus.PENDING}
                )
                if created:
                    Notification.objects.create(
                        user=supervisor,
                        title=f"Verificación asignada: {help_request.title}"[:255],
                        message=(
                            f"Se te asignó verificar en terreno la solicitud #{help_request.id} "
                            f"en {help_request.ciudad} ({help_request.direccion})."
                        ),
                        notification_type=Notification.NotificationType.TASK,
                    )

            # Update request status to assigned
            help_request.status = HelpRequest.Status.ASSIGNED
            help_request.save()

        serializer = self.get_serializer(help_request)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"], url_path="set-status")
    def set_status(self, request, pk=None):
        """
        Permite a coordinadores/administradores aprobar directamente, marcar como atendida
        (completed) o rechazar una solicitud de ayuda con notificación al solicitante.
        """
        help_request = self.get_object()
        user = request.user
        if not user.is_superuser and not user.has_perm("manage_help_requests"):
            return Response(
                {"error": "No tienes permisos para cambiar el estado de esta solicitud."},
                status=status.HTTP_403_FORBIDDEN,
            )

        new_status = request.data.get("status")
        valid_statuses = {c[0] for c in HelpRequest.Status.choices}
        if new_status not in valid_statuses:
            return Response(
                {"error": f"Estado inválido. Opciones: {sorted(valid_statuses)}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        reason = (request.data.get("reason") or "").strip()
        help_request.status = new_status
        help_request.save(update_fields=["status", "updated_at"])

        if help_request.user_id:
            status_label = help_request.get_status_display()
            Notification.objects.create(
                user=help_request.user,
                title=f"Actualización de tu solicitud #{help_request.id}: {status_label}"[:255],
                message=reason or f"Tu solicitud '{help_request.title}' pasó al estado: {status_label}.",
                notification_type=Notification.NotificationType.INFO,
            )

        return Response(self.get_serializer(help_request).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"], url_path="report", parser_classes=[MultiPartParser, FormParser])
    def submit_report(self, request, pk=None):
        """
        Supervisors assigned to this request can submit a verification report with photos.
        """
        help_request = self.get_object()
        user = request.user

        # Check if the user is assigned as verifier, or is coordinator/admin
        is_assigned = HelpRequestVerificationAssignment.objects.filter(
            help_request=help_request, verifier=user, status=HelpRequestVerificationAssignment.AssignmentStatus.PENDING
        ).exists()

        if not is_assigned and not user.is_superuser and not user.has_perm("manage_help_requests"):
            return Response(
                {"error": "No estás asignado a verificar esta solicitud de ayuda"},
                status=status.HTTP_403_FORBIDDEN
            )

        # Validate required fields
        who_receives = request.data.get("who_receives")
        where_is_it = request.data.get("where_is_it")
        why_donate = request.data.get("why_donate")
        recommendation = request.data.get("recommendation", "approve")

        if not who_receives or not where_is_it or not why_donate:
            return Response(
                {"error": "Los campos 'who_receives', 'where_is_it' y 'why_donate' son obligatorios"},
                status=status.HTTP_400_BAD_REQUEST
            )

        is_verified_genuine = request.data.get("is_verified_genuine", "true").lower() == "true"
        notes = request.data.get("notes", "")

        # New optional fields
        urgency_level = request.data.get("urgency_level", "medium")
        household_size_raw = request.data.get("household_size")
        household_size = int(household_size_raw) if household_size_raw else None

        # vulnerable_groups comes as comma-separated string or JSON array
        import json
        vulnerable_groups_raw = request.data.get("vulnerable_groups", "[]")
        try:
            vulnerable_groups = json.loads(vulnerable_groups_raw)
        except (json.JSONDecodeError, TypeError):
            vulnerable_groups = []

        living_conditions = request.data.get("living_conditions", "")
        available_resources = request.data.get("available_resources", "")
        estimated_donation_value_raw = request.data.get("estimated_donation_value")
        estimated_donation_value = float(estimated_donation_value_raw) if estimated_donation_value_raw else None
        visit_date = request.data.get("visit_date") or None
        visit_time = request.data.get("visit_time") or None
        geo_location = request.data.get("geo_location", "")

        with transaction.atomic():
            # Create or update report
            report, created = HelpRequestVerificationReport.objects.update_or_create(
                help_request=help_request,
                defaults={
                    "verifier": user,
                    "who_receives": who_receives,
                    "where_is_it": where_is_it,
                    "why_donate": why_donate,
                    "is_verified_genuine": is_verified_genuine,
                    "recommendation": recommendation,
                    "notes": notes,
                    "urgency_level": urgency_level,
                    "household_size": household_size,
                    "vulnerable_groups": vulnerable_groups,
                    "living_conditions": living_conditions or None,
                    "available_resources": available_resources or None,
                    "estimated_donation_value": estimated_donation_value,
                    "visit_date": visit_date,
                    "visit_time": visit_time,
                    "geo_location": geo_location or None,
                }
            )

            # Upload photos if present
            photos = request.FILES.getlist("photos")
            for photo in photos:
                HelpRequestVerificationPhoto.objects.create(report=report, image=photo)

            # Update assignments status to completed
            HelpRequestVerificationAssignment.objects.filter(
                help_request=help_request, verifier=user
            ).update(status=HelpRequestVerificationAssignment.AssignmentStatus.COMPLETED)

            # Update HelpRequest status based on recommendation
            if recommendation == HelpRequestVerificationReport.Recommendation.APPROVE:
                help_request.status = HelpRequest.Status.VERIFIED
            elif recommendation == HelpRequestVerificationReport.Recommendation.REJECT:
                help_request.status = HelpRequest.Status.REJECTED
            elif recommendation == HelpRequestVerificationReport.Recommendation.ADJUST:
                help_request.status = HelpRequest.Status.VERIFIED  # approved with adjustments
            
            help_request.save()

        serializer = self.get_serializer(help_request)
        return Response(serializer.data, status=status.HTTP_201_CREATED)



class VerificationAssignmentViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = HelpRequestVerificationAssignment.objects.all()
    serializer_class = HelpRequestVerificationAssignmentSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user

        if user.is_superuser or user.has_perm("manage_help_requests"):
            return HelpRequestVerificationAssignment.objects.all()
        elif user.has_perm("verify_help_request"):
            return HelpRequestVerificationAssignment.objects.filter(verifier=user)
        else:
            return HelpRequestVerificationAssignment.objects.none()

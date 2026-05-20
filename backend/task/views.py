from django.utils import timezone

from rest_framework import viewsets
from rest_framework import permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework import status

from .models import (
    Task,
    TaskVolunteer
)

from .serializers import (
    TaskSerializer
)

from .permissions import (
    IsAdminOrCoordinator
)


class TaskViewSet(
    viewsets.ModelViewSet
):

    serializer_class = (
        TaskSerializer
    )

    queryset = (
        Task.objects.filter(
            is_deleted=False
        )
    )

    # =====================================================
    # PERMISSIONS
    # =====================================================

    def get_permissions(self):

        if self.action in [
            "create",
            "update",
            "partial_update",
            "destroy"
        ]:
            return [
                IsAdminOrCoordinator()
            ]

        return [
            permissions.IsAuthenticated()
        ]

    # =====================================================
    # CREATE
    # =====================================================

    def perform_create(
        self,
        serializer
    ):

        serializer.save(
            created_by=self.request.user
        )

    # =====================================================
    # UPDATE
    # =====================================================

    def perform_update(
        self,
        serializer
    ):

        serializer.save(
            updated_by=self.request.user
        )

    # =====================================================
    # SOFT DELETE
    # =====================================================

    def destroy(
        self,
        request,
        *args,
        **kwargs
    ):

        task = self.get_object()

        task.is_deleted = True
        task.save()

        return Response(
            {
                "message":
                "Tarea eliminada"
            }
        )

    # =====================================================
    # APPLY TASK
    # =====================================================

    @action(
        detail=True,
        methods=["post"]
    )
    def apply(
        self,
        request,
        pk=None
    ):

        task = self.get_object()

        exists = (
            TaskVolunteer.objects.filter(
                task=task,
                volunteer=request.user
            ).exists()
        )

        if exists:
            return Response(
                {
                    "error":
                    "Ya postulaste"
                },
                status=400
            )

        if (
            task.current_volunteers >=
            task.required_volunteers
        ):
            return Response(
                {
                    "error":
                    "No hay cupos"
                },
                status=400
            )

        TaskVolunteer.objects.create(
            task=task,
            volunteer=request.user
        )

        return Response({
            "message":
            "Postulación enviada"
        })

    # =====================================================
    # ACCEPT
    # =====================================================

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[
            IsAdminOrCoordinator
        ]
    )
    def accept(
        self,
        request,
        pk=None
    ):

        volunteer_id = request.data.get(
            "volunteer_id"
        )

        relation = (
            TaskVolunteer.objects.get(
                task_id=pk,
                volunteer_id=volunteer_id
            )
        )

        relation.status = (
            "accepted"
        )

        relation.accepted_at = (
            timezone.now()
        )

        relation.save()

        task = relation.task
        task.current_volunteers += 1

        if (
            task.current_volunteers >=
            task.required_volunteers
        ):
            task.status = "full"

        task.save()

        return Response({
            "message":
            "Voluntario aceptado"
        })

    # =====================================================
    # REJECT
    # =====================================================

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[
            IsAdminOrCoordinator
        ]
    )
    def reject(
        self,
        request,
        pk=None
    ):

        volunteer_id = request.data.get(
            "volunteer_id"
        )

        relation = (
            TaskVolunteer.objects.get(
                task_id=pk,
                volunteer_id=volunteer_id
            )
        )

        relation.status = (
            "rejected"
        )

        relation.save()

        return Response({
            "message":
            "Voluntario rechazado"
        })

    # =====================================================
    # COMPLETE TASK
    # =====================================================

    @action(
        detail=True,
        methods=["post"]
    )
    def complete(
        self,
        request,
        pk=None
    ):

        relation = (
            TaskVolunteer.objects.get(
                task_id=pk,
                volunteer=request.user
            )
        )

        relation.status = (
            "completed"
        )

        relation.completed_at = (
            timezone.now()
        )

        relation.save()

        return Response({
            "message":
            "Tarea completada"
        })
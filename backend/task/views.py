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

from .agents import TaskRecommendationAgent, PickupAssignmentAgent

from donations.models import Donation
from django.contrib.auth import get_user_model
User = get_user_model()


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

        # Public read-only: anyone can browse and view tasks
        if self.action in ["list", "retrieve"]:
            return [
                permissions.AllowAny()
            ]

        # Only admins/coordinators can create, edit or delete
        if self.action in [
            "create",
            "update",
            "partial_update",
            "destroy"
        ]:
            return [
                IsAdminOrCoordinator()
            ]

        # Everything else (apply, recommend, my_active_tasks, etc.) requires login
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
        if not (request.user.is_superuser or request.user.has_perm("apply_tasks")):
            return Response({"error": "No tienes el permiso necesario para postularte a tareas."}, status=403)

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
    # MY ACTIVE TASKS
    # =====================================================

    @action(
        detail=False,
        methods=["get"],
        permission_classes=[permissions.IsAuthenticated]
    )
    def my_active_tasks(self, request):
        relations = TaskVolunteer.objects.filter(
            volunteer=request.user,
            status__in=["accepted", "in_progress"]
        ).select_related('task')

        result = []
        for r in relations:
            serialized_task = TaskSerializer(r.task).data
            # Añadimos datos de la relación al serializador de la tarea
            serialized_task["volunteer_status"] = r.status
            result.append(serialized_task)
            
        return Response(result)

    # =====================================================
    # START TASK
    # =====================================================

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[permissions.IsAuthenticated]
    )
    def start(self, request, pk=None):
        try:
            relation = TaskVolunteer.objects.get(
                task_id=pk,
                volunteer=request.user
            )
        except TaskVolunteer.DoesNotExist:
            return Response({"error": "No estás asignado a esta tarea"}, status=404)

        if relation.status != "accepted":
            return Response({"error": "La tarea no está en estado aceptado para iniciarla"}, status=400)

        relation.status = "in_progress"
        relation.save()

        return Response({"message": "Tarea iniciada", "status": relation.status})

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

        try:
            relation = TaskVolunteer.objects.get(
                task_id=pk,
                volunteer=request.user
            )
        except TaskVolunteer.DoesNotExist:
            return Response({"error": "No estás asignado a esta tarea"}, status=404)

        if relation.status != "in_progress":
            return Response({"error": "La tarea debe estar en progreso para completarla"}, status=400)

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

    # =====================================================
    # AGENTE: RECOMENDAR TAREAS
    # GET /api/tasks/recommend/
    # =====================================================

    @action(
        detail=False,
        methods=["get"],
        permission_classes=[permissions.IsAuthenticated]
    )
    def recommend(self, request):
        volunteer = request.user

        tasks = Task.objects.filter(
            is_deleted=False,
            status__in=["open", "in_progress"]
        )

        agent = TaskRecommendationAgent(volunteer=volunteer, tasks=tasks)
        ranked = agent.recommend()

        result = []
        for r in ranked:
            serialized = TaskSerializer(r["task"]).data
            serialized["agent_score"] = r["score"]
            serialized["agent_breakdown"] = r["breakdown"]
            serialized["is_recommended"] = r["is_recommended"]
            result.append(serialized)

        return Response(result)

    # =====================================================
    # AGENTE: ASIGNAR VOLUNTARIO DE RECOJO
    # GET /api/tasks/pickup-assign/?donation_id=<id>
    # =====================================================

    @action(
        detail=False,
        methods=["get"],
        url_path="pickup-assign",
        permission_classes=[IsAdminOrCoordinator]
    )
    def pickup_assign(self, request):
        donation_id = request.query_params.get("donation_id")

        if not donation_id:
            return Response(
                {"error": "donation_id es requerido"},
                status=400
            )

        try:
            donation = Donation.objects.get(id=donation_id, requires_pickup=True)
        except Donation.DoesNotExist:
            return Response(
                {"error": "Donación no encontrada o no requiere recojo"},
                status=404
            )

        # Only volunteers that have at least one task application
        volunteers = User.objects.filter(
            is_active=True,
            is_staff=False,
        ).select_related('profile').prefetch_related('task_applications', 'skills')

        agent = PickupAssignmentAgent(donation=donation, volunteers=volunteers)
        ranked = agent.assign()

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
                "completed_tasks": v.task_applications.filter(status="completed").count(),
                "agent_score": r["score"],
                "agent_reasoning": r["reasoning"],
                "is_recommended": r["is_recommended"],
            })

        return Response({
            "donation_id": donation.id,
            "pickup_address": donation.pickup_address,
            "pickup_lat": donation.pickup_lat,
            "pickup_lng": donation.pickup_lng,
            "candidates": result
        })
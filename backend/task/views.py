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

    class IsPickupAdmin(permissions.BasePermission):
        def has_permission(self, request, view):
            if not request.user.is_authenticated: return False
            if request.user.is_superuser: return True
            return request.user.has_perm("manage_tasks") or request.user.has_perm("manage_donations")

    @action(
        detail=False,
        methods=["get"],
        url_path="pickup-assign",
        permission_classes=[IsPickupAdmin]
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
            role__permissions__codename='apply_tasks',
        ).select_related('profile').prefetch_related('task_applications', 'skills').distinct()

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
    # =====================================================
    # AGENTE: SUGERIR VOLUNTARIOS PARA TAREA
    # =====================================================
    @action(detail=True, methods=["get"], permission_classes=[IsAdminOrCoordinator])
    def suggest_volunteers(self, request, pk=None):
        task = self.get_object()
        from .agents import VolunteerMatchmakerAgent
        volunteers = User.objects.filter(is_active=True, role__permissions__codename='apply_tasks').select_related('profile').prefetch_related('skills').distinct()
        agent = VolunteerMatchmakerAgent(target=task, volunteers=volunteers, is_campaign_activity=False)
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

    @action(detail=True, methods=["post"], permission_classes=[IsAdminOrCoordinator])
    def invite_volunteer(self, request, pk=None):
        task = self.get_object()
        volunteer_id = request.data.get("volunteer_id")
        from django.shortcuts import get_object_or_404
        from users.models import Notification
        volunteer = get_object_or_404(User, id=volunteer_id)
        
        relation, created = TaskVolunteer.objects.get_or_create(
            task=task,
            volunteer=volunteer,
            defaults={"status": TaskVolunteer.VolunteerStatus.INVITED}
        )
        
        if not created and relation.status != TaskVolunteer.VolunteerStatus.INVITED:
            return Response({"error": f"El voluntario ya está asociado con estado: {relation.status}"}, status=400)
            
        relation.status = TaskVolunteer.VolunteerStatus.INVITED
        relation.save()
        
        Notification.objects.create(
            user=volunteer,
            title="Invitación a Tarea",
            message=f"Has sido invitado a participar en la tarea '{task.title}' por tu compatibilidad.",
            notification_type=Notification.NotificationType.TASK
        )
        
        return Response({"message": "Invitación enviada exitosamente."})

    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAuthenticated])
    def respond_invitation(self, request, pk=None):
        task = self.get_object()
        try:
            relation = TaskVolunteer.objects.get(task=task, volunteer=request.user, status=TaskVolunteer.VolunteerStatus.INVITED)
        except TaskVolunteer.DoesNotExist:
            return Response({"error": "No tienes una invitación pendiente para esta tarea."}, status=404)
            
        action_param = request.data.get("action")
        if action_param == "accept":
            relation.status = TaskVolunteer.VolunteerStatus.ACCEPTED
            relation.save()
            
            task.current_volunteers += 1
            if task.current_volunteers >= task.required_volunteers:
                task.status = "full"
            task.save()
            return Response({"message": "Invitación aceptada. ¡Gracias por participar!"})
        elif action_param == "reject":
            relation.delete()
            return Response({"message": "Invitación rechazada."})
        else:
            return Response({"error": "Acción inválida."}, status=400)

    # =====================================================
    # DONATION PICKUP INVITATION
    # =====================================================
    @action(detail=False, methods=["post"], url_path="invite-pickup", permission_classes=[IsPickupAdmin])
    def invite_pickup(self, request):
        donation_id = request.data.get("donation_id")
        volunteer_id = request.data.get("volunteer_id")
        from django.shortcuts import get_object_or_404
        from volunteer.models import VolunteerAssignment
        from users.models import Notification
        donation = get_object_or_404(Donation, id=donation_id)
        volunteer = get_object_or_404(User, id=volunteer_id)
        
        assignment, created = VolunteerAssignment.objects.get_or_create(
            volunteer=volunteer,
            donation=donation,
            defaults={
                "status": VolunteerAssignment.AssignmentStatus.INVITED,
                "title": f"Recojo de donación #{donation.id}",
                "description": f"Dirección: {donation.pickup_address}",
                "scheduled_date": timezone.now()
            }
        )
        
        if not created and assignment.status != VolunteerAssignment.AssignmentStatus.INVITED:
            return Response({"error": f"El voluntario ya está asociado con estado: {assignment.status}"}, status=400)
            
        assignment.status = VolunteerAssignment.AssignmentStatus.INVITED
        assignment.save()
        
        Notification.objects.create(
            user=volunteer,
            title="Invitación a Recojo",
            message=f"Has sido seleccionado para recoger la donación #{donation.id}.",
            notification_type=Notification.NotificationType.DONATION
        )
        
        return Response({"message": "Invitación enviada exitosamente."})

    @action(detail=False, methods=["post"], url_path="respond-pickup", permission_classes=[permissions.IsAuthenticated])
    def respond_pickup(self, request):
        assignment_id = request.data.get("assignment_id")
        from django.shortcuts import get_object_or_404
        from volunteer.models import VolunteerAssignment
        assignment = get_object_or_404(VolunteerAssignment, id=assignment_id, volunteer=request.user)
        
        if assignment.status != VolunteerAssignment.AssignmentStatus.INVITED:
            return Response({"error": "No es una invitación válida."}, status=400)
            
        action_param = request.data.get("action")
        if action_param == "accept":
            assignment.status = VolunteerAssignment.AssignmentStatus.ACCEPTED
            assignment.save()
            return Response({"message": "Invitación aceptada."})
        elif action_param == "reject":
            assignment.delete()
            return Response({"message": "Invitación rechazada."})
        else:
            return Response({"error": "Acción inválida."}, status=400)

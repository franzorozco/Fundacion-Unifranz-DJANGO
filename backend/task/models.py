from django.db import models
from django.conf import settings
from django.core.exceptions import ValidationError
from django.utils import timezone

from users.models import Skill

# OPCIONAL
try:
    from campaigns.models import Campaign
except:
    Campaign = None

try:
    from donations.models import Donation
except:
    Donation = None


User = settings.AUTH_USER_MODEL


# =========================================================
# TASK
# =========================================================

class Task(models.Model):

    class Status(models.TextChoices):
        OPEN = "open", "Abierta"
        IN_PROGRESS = "in_progress", "En progreso"
        FULL = "full", "Completa"
        COMPLETED = "completed", "Completada"
        CANCELLED = "cancelled", "Cancelada"

    class Priority(models.TextChoices):
        LOW = "low", "Baja"
        MEDIUM = "medium", "Media"
        HIGH = "high", "Alta"
        URGENT = "urgent", "Urgente"

    title = models.CharField(
        max_length=255
    )

    description = models.TextField()

    location = models.CharField(
        max_length=255,
        blank=True,
        null=True
    )

    city = models.CharField(
        max_length=100,
        blank=True,
        null=True
    )

    required_volunteers = models.PositiveIntegerField(
        default=1
    )

    current_volunteers = models.PositiveIntegerField(
        default=0
    )

    priority = models.CharField(
        max_length=20,
        choices=Priority.choices,
        default=Priority.MEDIUM
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.OPEN
    )

    required_skills = models.ManyToManyField(
        Skill,
        blank=True,
        related_name="tasks"
    )

    campaign = models.ForeignKey(
        "campaigns.Campaign",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="tasks"
    )

    donation = models.ForeignKey(
        "donations.Donation",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="tasks"
    )

    scheduled_date = models.DateTimeField(
        blank=True,
        null=True
    )

    deadline = models.DateTimeField(
        blank=True,
        null=True
    )

    is_active = models.BooleanField(
        default=True
    )

    is_deleted = models.BooleanField(
        default=False
    )

    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        related_name="created_tasks"
    )

    updated_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="updated_tasks"
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    updated_at = models.DateTimeField(
        auto_now=True
    )

    class Meta:
        ordering = ["-created_at"]

    def clean(self):

        if self.required_volunteers < 1:
            raise ValidationError(
                "Debe haber al menos 1 voluntario"
            )

    def __str__(self):
        return self.title


# =========================================================
# TASK VOLUNTEER
# =========================================================

class TaskVolunteer(models.Model):

    class VolunteerStatus(models.TextChoices):
        INVITED = "invited", "Invitado"
        PENDING = "pending", "Pendiente"
        ACCEPTED = "accepted", "Aceptado"
        REJECTED = "rejected", "Rechazado"
        IN_PROGRESS = "in_progress", "En progreso"
        COMPLETED = "completed", "Completado"
        CANCELLED = "cancelled", "Cancelado"

    task = models.ForeignKey(
        Task,
        on_delete=models.CASCADE,
        related_name="volunteers"
    )

    volunteer = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="task_applications"
    )

    status = models.CharField(
        max_length=20,
        choices=VolunteerStatus.choices,
        default=VolunteerStatus.PENDING
    )

    applied_at = models.DateTimeField(
        auto_now_add=True
    )

    accepted_at = models.DateTimeField(
        blank=True,
        null=True
    )

    completed_at = models.DateTimeField(
        blank=True,
        null=True
    )

    admin_comment = models.TextField(
        blank=True,
        null=True
    )

    class Meta:
        unique_together = (
            "task",
            "volunteer"
        )

    def __str__(self):
        return (
            f"{self.volunteer} - "
            f"{self.task}"
        )


# =========================================================
# EVIDENCE
# =========================================================

class TaskEvidence(models.Model):

    task = models.ForeignKey(
        Task,
        on_delete=models.CASCADE,
        related_name="evidences"
    )

    volunteer = models.ForeignKey(
        User,
        on_delete=models.CASCADE
    )

    file = models.FileField(
        upload_to="task_evidences/"
    )

    description = models.TextField(
        blank=True,
        null=True
    )

    uploaded_at = models.DateTimeField(
        auto_now_add=True
    )

    def __str__(self):
        return (
            f"Evidencia {self.task.id}"
        )


# =========================================================
# COMMENTS
# =========================================================

class TaskComment(models.Model):

    task = models.ForeignKey(
        Task,
        on_delete=models.CASCADE,
        related_name="comments"
    )

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE
    )

    comment = models.TextField()

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    def __str__(self):
        return (
            f"Comentario {self.task.id}"
        )


# =========================================================
# HISTORY
# =========================================================

class TaskHistory(models.Model):

    task = models.ForeignKey(
        Task,
        on_delete=models.CASCADE,
        related_name="history"
    )

    changed_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True
    )

    action = models.CharField(
        max_length=255
    )

    description = models.TextField(
        blank=True,
        null=True
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    def __str__(self):
        return self.action
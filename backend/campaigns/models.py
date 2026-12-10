import uuid
from django.db import models
from django.conf import settings
from django.utils import timezone
from users.models import Skill
User = settings.AUTH_USER_MODEL


# =========================
# CAMPAÑA PRINCIPAL
# =========================
class Campaign(models.Model):

    class CampaignStatus(models.TextChoices):
        DRAFT = "draft", "Borrador"
        ACTIVE = "active", "Activa"
        PAUSED = "paused", "Pausada"
        FINISHED = "finished", "Finalizada"

    title = models.CharField(max_length=255)
    description = models.TextField()

    image = models.ImageField(upload_to="campaigns/", null=True, blank=True)

    created_by = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="campaigns"
    )

    manager = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="managed_campaigns"
    )

    status = models.CharField(
        max_length=20,
        choices=CampaignStatus.choices,
        default=CampaignStatus.DRAFT
    )

    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)

    goal_description = models.TextField(blank=True, null=True)
    goal_amount = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)

    collected_amount = models.DecimalField(max_digits=10, decimal_places=2, default=0)

    total_volunteers = models.PositiveIntegerField(default=0)
    total_activities = models.PositiveIntegerField(default=0)

    city = models.CharField(max_length=100, blank=True, null=True)
    country = models.CharField(max_length=100, default="Bolivia")

    category = models.CharField(max_length=100, blank=True, null=True)
    tags = models.CharField(max_length=255, blank=True, null=True)

    is_featured = models.BooleanField(default=False)
    is_public = models.BooleanField(default=True)

    priority = models.IntegerField(default=1)

    notes_admin = models.TextField(blank=True, null=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def progress_percentage(self):
        if self.goal_amount and self.goal_amount > 0:
            return (self.collected_amount / self.goal_amount) * 100
        return 0

    def __str__(self):
        return self.title


        
# =========================
# ACTIVIDADES DE CAMPAÑA
# =========================
class CampaignActivity(models.Model):

    class ActivityStatus(models.TextChoices):
        PENDING = "pending", "Pendiente"
        IN_PROGRESS = "in_progress", "En progreso"
        DONE = "done", "Completada"
        CANCELLED = "cancelled", "Cancelada"

    campaign = models.ForeignKey(
        Campaign,
        on_delete=models.CASCADE,
        related_name="activities"
    )

    title = models.CharField(max_length=255)
    description = models.TextField(blank=True, null=True)

    status = models.CharField(
        max_length=20,
        choices=ActivityStatus.choices,
        default=ActivityStatus.PENDING
    )

    start_time = models.DateTimeField(null=True, blank=True)
    end_time = models.DateTimeField(null=True, blank=True)

    required_volunteers = models.PositiveIntegerField(default=1)

    # 👥 CONTROL REAL
    assigned_volunteers = models.PositiveIntegerField(default=0)

    # 🧠 REQUISITOS
    min_age = models.PositiveIntegerField(null=True, blank=True)
    max_age = models.PositiveIntegerField(null=True, blank=True)

    # 🎁 RECOMPENSAS
    reward_points = models.PositiveIntegerField(default=0)

    # 🚨 PRIORIDAD
    priority = models.IntegerField(default=1)

    # 📊 ESTADO LOGÍSTICO
    is_urgent = models.BooleanField(default=False)
    requires_transport = models.BooleanField(default=False)

    # 🧾 ADMIN
    notes_admin = models.TextField(blank=True, null=True)

    # 📱 QR Y ASISTENCIA
    attendance_token = models.UUIDField(default=uuid.uuid4, editable=False, unique=True)
    completion_token = models.UUIDField(default=uuid.uuid4, editable=False, unique=True)
    responsable = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="supervised_activities"
    )

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.title} - {self.campaign.title}"





class ActivitySkillRequirement(models.Model):
    activity = models.ForeignKey(
        CampaignActivity,
        on_delete=models.CASCADE,
        related_name="skill_requirements"
    )

    skill = models.ForeignKey(
        Skill,
        on_delete=models.CASCADE,
        related_name="activity_requirements"
    )

    # 🔥 NIVEL REQUERIDO (1-5)
    required_level = models.PositiveIntegerField(default=50)

    is_mandatory = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.activity.title} - {self.skill.name}"

# =========================
# UBICACIONES DE ACTIVIDAD
# =========================
class ActivityLocation(models.Model):

    activity = models.OneToOneField(
        CampaignActivity,
        on_delete=models.CASCADE,
        related_name="location"
    )
    

    address = models.CharField(max_length=255)
    city = models.CharField(max_length=100)
    country = models.CharField(max_length=100, default="Bolivia")

    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)

    # 🧠 NUEVO
    reference = models.CharField(max_length=255, blank=True, null=True)

    notes = models.TextField(blank=True, null=True)

    def __str__(self):
        return f"{self.address} - {self.city}"

# =========================
# VOLUNTARIOS EN ACTIVIDAD
# =========================

class ActivityVolunteer(models.Model):

    class Status(models.TextChoices):
        INVITED = "invited", "Invitado"
        APPLIED = "applied", "Postulado"
        APPROVED = "approved", "Aprobado"
        PRESENT = "present", "Presente"
        REJECTED = "rejected", "Rechazado"
        COMPLETED = "completed", "Completado"

    activity = models.ForeignKey(
        CampaignActivity,
        on_delete=models.CASCADE,
        related_name="volunteers"
    )

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="activities"
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.APPLIED
    )

    # 🧠 TRACKING
    hours_contributed = models.FloatField(default=0)
    rating = models.IntegerField(null=True, blank=True)  # 1-5
    admin_comment = models.TextField(blank=True, null=True)

    applied_at = models.DateTimeField(auto_now_add=True)
    approved_at = models.DateTimeField(null=True, blank=True)
    arrived_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"{self.user} - {self.activity}"


class CampaignAnnouncement(models.Model):
    campaign = models.ForeignKey(Campaign, on_delete=models.CASCADE, related_name="announcements")
    title = models.CharField(max_length=255)
    content = models.TextField()
    is_urgent = models.BooleanField(default=False)
    created_by = models.ForeignKey(User, on_delete=models.CASCADE, related_name="campaign_announcements")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.title} - {self.campaign.title}"


# =========================
# PRESUPUESTO Y EGRESOS DE CAMPAÑA (ERP FUNDACIÓN)
# =========================
class CampaignExpense(models.Model):
    class Category(models.TextChoices):
        SUPPLIES = "supplies", "Insumos y Víveres"
        LOGISTICS = "logistics", "Transporte y Logística"
        MEDICAL = "medical", "Salud y Botiquín"
        OPERATIONS = "operations", "Operación y Sede"
        EVENTS = "events", "Difusión y Eventos"
        OTHER = "other", "Otros"

    class Status(models.TextChoices):
        PENDING = "pending", "Pendiente"
        APPROVED = "approved", "Aprobado"
        PAID = "paid", "Pagado"
        REJECTED = "rejected", "Rechazado"

    campaign = models.ForeignKey(
        Campaign, on_delete=models.CASCADE, related_name="expenses"
    )
    activity = models.ForeignKey(
        CampaignActivity,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="expenses",
    )
    title = models.CharField(max_length=255)
    category = models.CharField(
        max_length=30, choices=Category.choices, default=Category.SUPPLIES
    )
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    supplier = models.CharField(max_length=180, blank=True, default="")
    receipt_number = models.CharField(max_length=80, blank=True, default="")
    expense_date = models.DateField(default=timezone.localdate)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.APPROVED
    )
    notes = models.TextField(blank=True, default="")
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_campaign_expenses",
    )
    approved_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="approved_campaign_expenses",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-expense_date", "-created_at"]

    def __str__(self):
        return f"[{self.campaign.title}] {self.title} - ${self.amount}"


# =========================
# KARDEX / ACTAS DE SALIDA Y ENTREGA DE INVENTARIO
# =========================
class CampaignResourceAllocation(models.Model):
    class AllocationStatus(models.TextChoices):
        RESERVED = "reserved", "Reservado en Sede"
        DISPATCHED = "dispatched", "En Tránsito"
        DELIVERED = "delivered", "Entregado"
        CANCELLED = "cancelled", "Cancelado"

    campaign = models.ForeignKey(
        Campaign, on_delete=models.CASCADE, related_name="resource_allocations"
    )
    donation_item = models.ForeignKey(
        "donations.DonationItem",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="campaign_allocations",
    )
    item_name = models.CharField(max_length=255)
    unit = models.CharField(max_length=50, default="unidades", blank=True)
    quantity_allocated = models.PositiveIntegerField(default=1)
    activity = models.ForeignKey(
        CampaignActivity,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="resource_allocations",
    )
    task = models.ForeignKey(
        "task.Task",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="resource_allocations",
    )
    recipient_name = models.CharField(max_length=200)
    delivery_notes = models.TextField(blank=True, default="")
    status = models.CharField(
        max_length=20,
        choices=AllocationStatus.choices,
        default=AllocationStatus.DISPATCHED,
    )
    allocated_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="allocated_campaign_resources",
    )
    allocated_at = models.DateTimeField(auto_now_add=True)
    delivered_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-allocated_at"]

    def __str__(self):
        return f"{self.item_name} (x{self.quantity_allocated}) -> {self.recipient_name}"
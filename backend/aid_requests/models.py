from django.db import models
from django.conf import settings

User = settings.AUTH_USER_MODEL

class HelpRequest(models.Model):
    class RequestType(models.TextChoices):
        VOLUNTEERS = "volunteers", "Necesito Voluntarios"
        SUPPLIES = "supplies", "Necesito víveres"
        DISASTER_VICTIM = "disaster_victim", "Ayuda para Persona Damnificada"
        OTHER = "other", "Otro"

    class Status(models.TextChoices):
        PENDING = "pending", "Pendiente"
        ASSIGNED = "assigned", "Asignado para Verificación"
        VERIFIED = "verified", "Verificado"
        REJECTED = "rejected", "Rechazado"
        COMPLETED = "completed", "Atendido"

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="help_requests"
    )

    title = models.CharField(max_length=255)
    description = models.TextField()
    request_type = models.CharField(
        max_length=30,
        choices=RequestType.choices,
        default=RequestType.OTHER
    )

    contact_name = models.CharField(max_length=150)
    contact_phone = models.CharField(max_length=30)
    
    ciudad = models.CharField(max_length=100)
    direccion = models.TextField()
    
    lat = models.FloatField(null=True, blank=True)
    lng = models.FloatField(null=True, blank=True)

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.title} ({self.get_status_display()})"


class HelpRequestItem(models.Model):
    help_request = models.ForeignKey(
        HelpRequest,
        on_delete=models.CASCADE,
        related_name="items"
    )
    item_name = models.CharField(max_length=150)
    quantity = models.PositiveIntegerField(default=1)
    unit = models.CharField(max_length=50, blank=True, null=True, default="unidades")

    def __str__(self):
        return f"{self.item_name} (x{self.quantity} {self.unit})"


class HelpRequestVerificationAssignment(models.Model):
    class AssignmentStatus(models.TextChoices):
        PENDING = "pending", "Pendiente"
        COMPLETED = "completed", "Completado"
        CANCELLED = "cancelled", "Cancelado"

    help_request = models.ForeignKey(
        HelpRequest,
        on_delete=models.CASCADE,
        related_name="verification_assignments"
    )
    
    verifier = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="help_verification_assignments"
    )

    assigned_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        related_name="assigned_help_verifications"
    )

    status = models.CharField(
        max_length=20,
        choices=AssignmentStatus.choices,
        default=AssignmentStatus.PENDING
    )

    assigned_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Asignación a {self.verifier.email} para {self.help_request.title}"


class HelpRequestVerificationReport(models.Model):
    class Recommendation(models.TextChoices):
        APPROVE = "approve", "Aprobar"
        REJECT = "reject", "Rechazar"
        ADJUST = "adjust", "Ajustar necesidades"

    class UrgencyLevel(models.TextChoices):
        LOW = "low", "Baja"
        MEDIUM = "medium", "Media"
        HIGH = "high", "Alta"
        CRITICAL = "critical", "Crítica"

    help_request = models.OneToOneField(
        HelpRequest,
        on_delete=models.CASCADE,
        related_name="verification_report"
    )

    verifier = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="submitted_help_reports"
    )

    # --- Campos originales ---
    who_receives = models.TextField(help_text="Detalles de quién recibe la ayuda")
    where_is_it = models.TextField(help_text="Descripción física del lugar")
    why_donate = models.TextField(help_text="Motivación/Justificación del por qué donar")
    
    is_verified_genuine = models.BooleanField(default=True)
    
    recommendation = models.CharField(
        max_length=30,
        choices=Recommendation.choices,
        default=Recommendation.APPROVE
    )

    notes = models.TextField(blank=True, null=True)

    # --- Nuevos campos ---
    urgency_level = models.CharField(
        max_length=20,
        choices=UrgencyLevel.choices,
        default=UrgencyLevel.MEDIUM,
        help_text="Nivel de urgencia percibido por el verificador"
    )

    household_size = models.PositiveIntegerField(
        null=True, blank=True,
        help_text="Número de personas en el hogar"
    )

    vulnerable_groups = models.JSONField(
        default=list, blank=True,
        help_text="Grupos vulnerables presentes: children, elderly, disabled, chronically_ill"
    )

    living_conditions = models.TextField(
        blank=True, null=True,
        help_text="Descripción de las condiciones de vida del hogar"
    )

    available_resources = models.TextField(
        blank=True, null=True,
        help_text="Recursos con los que ya cuenta el beneficiario"
    )

    estimated_donation_value = models.DecimalField(
        max_digits=10, decimal_places=2,
        null=True, blank=True,
        help_text="Valor estimado de la ayuda requerida (Bs.)"
    )

    visit_date = models.DateField(
        null=True, blank=True,
        help_text="Fecha real de la visita de verificación"
    )

    visit_time = models.TimeField(
        null=True, blank=True,
        help_text="Hora de la visita de verificación"
    )

    geo_location = models.CharField(
        max_length=255, blank=True, null=True,
        help_text="Coordenadas GPS u observaciones de ubicación"
    )

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Reporte de Verificación para {self.help_request.title}"



class HelpRequestVerificationPhoto(models.Model):
    report = models.ForeignKey(
        HelpRequestVerificationReport,
        on_delete=models.CASCADE,
        related_name="photos"
    )
    image = models.ImageField(upload_to="help_requests/verification_photos/")
    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Foto para reporte ID {self.report_id}"

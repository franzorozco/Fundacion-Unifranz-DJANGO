from django.db import models
from django.conf import settings
from django.core.exceptions import ValidationError
from django.utils import timezone

from campaigns.models import Campaign
from donations.models import Donation

User = settings.AUTH_USER_MODEL


# =========================================================
# SOLICITUD DE VOLUNTARIADO
# =========================================================

class VolunteerApplication(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pendiente"
        UNDER_REVIEW = "under_review", "En revisión"
        INTERVIEW_SCHEDULED = (
            "interview_scheduled",
            "Entrevista programada"
        )
        APPROVED = "approved", "Aprobado"
        REJECTED = "rejected", "Rechazado"

    class Gender(models.TextChoices):
        MALE = "Masculino", "Masculino"
        FEMALE = "Femenino", "Femenino"
        OTHER = "Otro", "Otro"

    class Availability(models.TextChoices):
        MORNING = "Mañana", "Mañana"
        AFTERNOON = "Tarde", "Tarde"
        NIGHT = "Noche", "Noche"
        WEEKENDS = "Fines de semana", "Fines de semana"

    # =====================================================
    # USER
    # =====================================================

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="volunteer_applications"
    )

    # =====================================================
    # DATOS PERSONALES
    # =====================================================

    nombre = models.CharField(max_length=120)
    apellido = models.CharField(max_length=120)
    ci = models.CharField(
        max_length=30,
        unique=True
    )

    telefono = models.CharField(max_length=20)
    fecha_nacimiento = models.DateField()
    genero = models.CharField(
        max_length=20,
        choices=Gender.choices
    )

    ciudad = models.CharField(max_length=120)
    ocupacion = models.CharField(max_length=120)
    direccion = models.TextField()

    # =====================================================
    # VOLUNTARIADO
    # =====================================================

    disponibilidad = models.CharField(
        max_length=50,
        choices=Availability.choices
    )

    experiencia = models.TextField(
        default=0,
        blank=True,
        null=True
    )

    motivacion = models.TextField()

    # =====================================================
    # EMERGENCIA
    # =====================================================

    contacto_emergencia = models.CharField(max_length=150)
    telefono_emergencia = models.CharField(max_length=20)

    # =====================================================
    # SALUD
    # =====================================================

    salud = models.TextField(
        blank=True,
        null=True
    )

    # =====================================================
    # ARCHIVOS
    # =====================================================

    foto_actual = models.ImageField(
        upload_to="volunteers/profile/",
        blank=True,
        null=True
    )

    carnet_identidad = models.FileField(
        upload_to="volunteers/documents/",
        blank=True,
        null=True
    )

    # =====================================================
    # VALIDACIONES
    # =====================================================

    accepted_terms = models.BooleanField(default=False)
    accepted_verification = models.BooleanField(default=False)

    # =====================================================
    # ADMIN
    # =====================================================

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING
    )

    admin_comment = models.TextField(
        blank=True,
        null=True
    )

    reviewed_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_volunteer_applications"
    )

    reviewed_at = models.DateTimeField(
        blank=True,
        null=True
    )

    # =====================================================
    # FECHAS
    # =====================================================

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.nombre} {self.apellido}"


# =========================================================
# DOCUMENTOS EXTRA
# =========================================================

class VolunteerDocument(models.Model):
    class DocumentType(models.TextChoices):
        CI = "ci", "Carnet"
        CERTIFICATE = "certificate", "Certificado"
        LICENSE = "license", "Licencia"
        OTHER = "other", "Otro"

    volunteer = models.ForeignKey(
        VolunteerApplication,
        on_delete=models.CASCADE,
        related_name="documents",
    )
    
    document_type = models.CharField(
        max_length=30,
        choices=DocumentType.choices
    )

    file = models.FileField(
        upload_to="volunteers/extra_documents/"
    )

    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.document_type


# =========================================================
# VERIFICACIÓN PRESENCIAL
# =========================================================

class VolunteerVerification(models.Model):

    class VerificationStatus(models.TextChoices):
        PENDING = "pending", "Pendiente"
        VERIFIED = "verified", "Verificado"
        REJECTED = "rejected", "Rechazado"

    volunteer = models.OneToOneField(
        VolunteerApplication,
        on_delete=models.CASCADE,
        related_name="verification"
    )

    verified_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        related_name="verified_volunteers"
    )

    status = models.CharField(
        max_length=20,
        choices=VerificationStatus.choices,
        default=VerificationStatus.PENDING
    )

    notes = models.TextField(
        blank=True,
        null=True
    )

    verified_at = models.DateTimeField(
        blank=True,
        null=True
    )

    def __str__(self):
        return f"Verification {self.volunteer_id}"

verification_selfie = models.ImageField(
    upload_to="volunteers/selfies/",
    blank=True,
    null=True
)


# =========================================================
# ENTREVISTAS / CITAS
# =========================================================

class VolunteerInterview(models.Model):

    class InterviewStatus(models.TextChoices):
        SCHEDULED = "scheduled", "Programada"
        COMPLETED = "completed", "Completada"
        CANCELLED = "cancelled", "Cancelada"
        NO_SHOW = "no_show", "No asistió"

    volunteer_application = models.OneToOneField(
        VolunteerApplication,
        on_delete=models.CASCADE,
        related_name="interview"
    )

    scheduled_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        related_name="scheduled_interviews"
    )

    interview_date = models.DateField()

    interview_time = models.TimeField()

    location = models.CharField(
        max_length=255,
        default="Fundación"
    )

    notes = models.TextField(
        blank=True,
        null=True
    )

    result_notes = models.TextField(
        blank=True,
        null=True
    )

    status = models.CharField(
        max_length=20,
        choices=InterviewStatus.choices,
        default=InterviewStatus.SCHEDULED
    )

    completed_at = models.DateTimeField(
        blank=True,
        null=True
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    updated_at = models.DateTimeField(
        auto_now=True
    )

    def __str__(self):
        return (
            f"Entrevista - "
            f"{self.volunteer_application.nombre}"
        )






# =========================================================
# DISPONIBILIDAD
# =========================================================

class VolunteerAvailability(models.Model):

    class Day(models.TextChoices):
        MONDAY = "monday", "Lunes"
        TUESDAY = "tuesday", "Martes"
        WEDNESDAY = "wednesday", "Miércoles"
        THURSDAY = "thursday", "Jueves"
        FRIDAY = "friday", "Viernes"
        SATURDAY = "saturday", "Sábado"
        SUNDAY = "sunday", "Domingo"

    volunteer = models.ForeignKey(
        VolunteerApplication,
        on_delete=models.CASCADE,
        related_name="availabilities"
    )
    
    day = models.CharField(
        max_length=20,
        choices=Day.choices
    )

    start_time = models.TimeField()
    end_time = models.TimeField()


# =========================================================
# ASIGNACIONES
# =========================================================

class VolunteerAssignment(models.Model):
    class AssignmentStatus(models.TextChoices):
        INVITED = "invited", "Invitado"
        PENDING = "pending", "Pendiente"
        ACCEPTED = "accepted", "Aceptada"
        IN_PROGRESS = "in_progress", "En progreso"
        COMPLETED = "completed", "Completada"
        CANCELLED = "cancelled", "Cancelada"

    volunteer = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="assignments"
    )

    donation = models.ForeignKey(
        Donation,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="volunteer_assignments"
    )

    campaign = models.ForeignKey(
        Campaign,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="volunteer_assignments"
    )

    title = models.CharField(max_length=255)
    description = models.TextField()
    status = models.CharField(
        max_length=20,
        choices=AssignmentStatus.choices,
        default=AssignmentStatus.PENDING
    )

    scheduled_date = models.DateTimeField()
    completed_at = models.DateTimeField(
        blank=True,
        null=True
    )

    created_at = models.DateTimeField(auto_now_add=True)
    def clean(self):
        if not self.donation and not self.campaign:
            raise ValidationError(
                "Debe existir una campaña o donación"
            )
            
    def __str__(self):
        return self.title


# =========================================================
# HISTORIAL ACTIVIDADES
# =========================================================

class VolunteerActivityLog(models.Model):
    volunteer = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="activity_logs"
    )

    action = models.CharField(max_length=255)
    description = models.TextField(
        blank=True,
        null=True
    )

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.action


# =========================================================
# CONTACTOS EMERGENCIA EXTRA
# =========================================================

class VolunteerEmergencyContact(models.Model):
    volunteer = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="emergency_contacts"
    )

    full_name = models.CharField(max_length=150)
    relationship = models.CharField(max_length=100)
    phone = models.CharField(max_length=20)
    address = models.TextField(
        blank=True,
        null=True
    )

    is_primary = models.BooleanField(default=False)
    def __str__(self):
        return self.full_name


class VolunteerAssignmentLog(models.Model):

    assignment = models.ForeignKey(
        VolunteerAssignment,
        on_delete=models.CASCADE,
        related_name="logs"
    )

    old_status = models.CharField(max_length=20)
    new_status = models.CharField(max_length=20)

    changed_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True
    )

    changed_at = models.DateTimeField(auto_now_add=True)
    priority = models.CharField(
    max_length=20,
    choices=[
        ("low", "Baja"),
        ("medium", "Media"),
        ("high", "Alta"),
    ],
    default="medium"
)

def clean(self):
    age = timezone.now().date().year - self.fecha_nacimiento.year

    if age < 16:
        raise ValidationError(
            "El voluntario debe tener al menos 16 años"
        )

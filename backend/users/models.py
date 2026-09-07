from django.db import models
from django.contrib.auth.models import AbstractUser
from django.core.exceptions import ValidationError
from django.db.models.signals import post_migrate
from django.dispatch import receiver
from django.contrib.auth import get_user_model

class Permission(models.Model):
    codename = models.CharField(max_length=100, unique=True)
    name = models.CharField(max_length=100)

    def __str__(self):
        return self.name


class Role(models.Model):
    name = models.CharField(max_length=50, unique=True)
    permissions = models.ManyToManyField(Permission, related_name='roles', blank=True)

    def __str__(self):
        return self.name


class User(AbstractUser):
    email = models.EmailField(unique=True)

    telefono = models.CharField(max_length=20, blank=True, null=True)
    fecha_nacimiento = models.DateField(blank=True, null=True)
    direccion = models.CharField(max_length=255, blank=True, null=True)

    profile_image = models.ImageField(upload_to="profiles/", blank=True, null=True)  # 👈 BIEN alineado

    is_verified = models.BooleanField(default=False)
    is_active_volunteer = models.BooleanField(default=True)
    bio = models.TextField(blank=True, null=True)

    role = models.ForeignKey(Role, on_delete=models.SET_NULL, null=True, related_name='users')

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['username']

    def has_perm(self, codename):
        if self.is_superuser:
            return True
        if not self.role:
            return False
        return self.role.permissions.filter(codename=codename).exists()

    def __str__(self):
        return self.email


class Skill(models.Model):
    name = models.CharField(max_length=100, unique=True)
    description = models.TextField(blank=True, null=True)

    def __str__(self):
        return self.name


class VolunteerProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')

    experience_level = models.IntegerField(default=1)
    is_available = models.BooleanField(default=True)
    available_hours_per_week = models.IntegerField(default=0)
    total_hours = models.PositiveIntegerField(default=0)
    ciudad = models.CharField(max_length=100)
    pais = models.CharField(max_length=100)

    lat = models.FloatField(null=True, blank=True)
    lng = models.FloatField(null=True, blank=True)

    max_distance_km = models.FloatField(default=10)

    def clean(self):
        if not (1 <= self.experience_level <= 5):
            raise ValidationError("El nivel de experiencia debe estar entre 1 y 5")

    def __str__(self):
        return f"Perfil de {self.user.email}"


class UserSkill(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='skills')
    skill = models.ForeignKey(Skill, on_delete=models.CASCADE)

    level = models.IntegerField(default=50)  # 0 - 100
    years_experience = models.FloatField(default=0)
    is_certified = models.BooleanField(default=False)

    class Meta:
        unique_together = ('user', 'skill')
        indexes = [
            models.Index(fields=['skill']),
        ]

    def __str__(self):
        return f"{self.user.email} - {self.skill.name}"


class Availability(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='availability')

    DAY_CHOICES = (
        ('mon', 'Lunes'),
        ('tue', 'Martes'),
        ('wed', 'Miércoles'),
        ('thu', 'Jueves'),
        ('fri', 'Viernes'),
        ('sat', 'Sábado'),
        ('sun', 'Domingo'),
    )

    day = models.CharField(max_length=3, choices=DAY_CHOICES)
    start_time = models.TimeField()
    end_time = models.TimeField()

    def clean(self):
        if self.start_time >= self.end_time:
            raise ValidationError("La hora de inicio debe ser menor que la hora de fin")

    def __str__(self):
        return f"{self.user.email} - {self.day}"


@receiver(post_migrate)
def create_default_roles_and_superuser(sender, **kwargs):
    # Only run for users app to avoid double execution on all migrations
    if sender.name != "users":
        return

    UserModel = get_user_model()

    # 1. Define and create default permissions
    default_permissions = [
        {"codename": "view_admin_dashboard", "name": "Ver dashboard administrador"},
        {"codename": "manage_users", "name": "Administrar usuarios"},
        {"codename": "manage_roles", "name": "Administrar roles"},
        {"codename": "manage_skills", "name": "Administrar habilidades"},
        {"codename": "manage_campaigns", "name": "Administrar campañas"},
        {"codename": "manage_solicitudes", "name": "Administrar postulantes a actividades"},
        {"codename": "manage_volunteers", "name": "Administrar solicitudes y entrevistas de voluntarios"},
        {"codename": "manage_help_requests", "name": "Administrar solicitudes de ayuda"},
        {"codename": "verify_help_request", "name": "Verificar solicitudes de ayuda"},
        {"codename": "manage_donations", "name": "Administrar donaciones entrantes"},
        {"codename": "manage_tasks", "name": "Administrar tareas"},
        {"codename": "manage_activities", "name": "Administrar asistencia y actividades de coordinación"},
        {"codename": "make_donations", "name": "Realizar donaciones"},
        {"codename": "participate_activities", "name": "Participar en actividades de campaña"},
        {"codename": "apply_tasks", "name": "Postularse a tareas"},
        {"codename": "manage_collaborators", "name": "Administrar colaboradores"},
        {"codename": "publish_announcements", "name": "Publicar comunicados de campaña"},
        {"codename": "use_ai_agent", "name": "Utilizar el Asistente IA"},
    ]

    perm_objs = {}
    for perm in default_permissions:
        obj, _ = Permission.objects.get_or_create(codename=perm["codename"], defaults={"name": perm["name"]})
        perm_objs[perm["codename"]] = obj

    # 2. Define and create default roles
    default_roles = ["Admin", "Administrador", "Coordinador", "Voluntario", "Supervisor", "Invitado"]
    role_objs = {}
    for role_name in default_roles:
        role_obj, _ = Role.objects.get_or_create(name=role_name)
        role_objs[role_name] = role_obj

    # 3. Associate permissions with roles
    # Admin and Administrador get all
    for admin_role_name in ["Admin", "Administrador"]:
        role_objs[admin_role_name].permissions.set(perm_objs.values())

    # Coordinator permissions
    coord_role = role_objs["Coordinador"]
    coord_permissions = [
        perm_objs["manage_help_requests"],
        perm_objs["manage_tasks"],
        perm_objs["manage_activities"],
        perm_objs["manage_collaborators"],
        perm_objs["publish_announcements"],
        perm_objs["use_ai_agent"]
    ]
    coord_role.permissions.set(coord_permissions)

    # Supervisor permissions
    super_role = role_objs["Supervisor"]
    super_permissions = [
        perm_objs["verify_help_request"]
    ]
    super_role.permissions.set(super_permissions)

    # Voluntario permissions
    vol_role = role_objs["Voluntario"]
    vol_permissions = [
        perm_objs["make_donations"],
        perm_objs["participate_activities"],
        perm_objs["apply_tasks"]
    ]
    vol_role.permissions.set(vol_permissions)

    # 4. Superuser creation
    admin_email = "admin@gmail.com"
    admin_username = "admin"
    admin_password = "123456"

    if not UserModel.objects.filter(email=admin_email).exists():
        UserModel.objects.create_superuser(
            username=admin_username,
            email=admin_email,
            password=admin_password,
            role=role_objs["Administrador"]
        )
        print("Superusuario admin creado con roles y permisos cargados")


class Notification(models.Model):
    class NotificationType(models.TextChoices):
        INFO = "info", "Información"
        ACTIVITY = "activity", "Actividad"
        TASK = "task", "Tarea"
        DONATION = "donation", "Donación"
        ANNOUNCEMENT = "announcement", "Comunicado"

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="notifications"
    )
    title = models.CharField(max_length=255)
    message = models.TextField()
    notification_type = models.CharField(
        max_length=20,
        choices=NotificationType.choices,
        default=NotificationType.INFO
    )
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.user.email} - {self.title} - Leída: {self.is_read}"
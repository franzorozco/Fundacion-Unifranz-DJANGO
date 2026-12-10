from django.db import models
from django.conf import settings

User = settings.AUTH_USER_MODEL

class AgentConversation(models.Model):
    """
    Representa una sesión de conversación entre un usuario de la fundación y los agentes.
    """
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="agent_conversations"
    )
    title = models.CharField(max_length=255, blank=True, null=True, default="Nueva Conversación")
    summary = models.TextField(
        blank=True,
        default="",
        help_text="Resumen comprimido de mensajes antiguos para memoria de largo plazo"
    )
    summarized_up_to_id = models.PositiveIntegerField(
        default=0,
        help_text="ID del último mensaje ya incluido en summary"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Conversación #{self.id} - {self.user.email} ({self.created_at.strftime('%Y-%m-%d %H:%M')})"


class AgentMessage(models.Model):
    """
    Representa un mensaje individual dentro de una conversación, ya sea del usuario o de un agente.
    """
    class Sender(models.TextChoices):
        USER = "user", "Usuario"
        AGENT = "agent", "Agente"

    conversation = models.ForeignKey(
        AgentConversation,
        on_delete=models.CASCADE,
        related_name="messages"
    )
    sender = models.CharField(
        max_length=10,
        choices=Sender.choices
    )
    text = models.TextField()
    canal = models.CharField(max_length=50, blank=True, null=True, help_text="El agente especialista que respondió")
    meta = models.JSONField(default=dict, blank=True, help_text="Gráficos, acciones recomendadas y datos estructurados")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self):
        return f"{self.get_sender_display()}: {self.text[:40]}..."


class DocumentKnowledge(models.Model):
    """
    Representa fragmentos de documentos, guías y políticas de la fundación.
    Se utiliza para realizar búsquedas semánticas (RAG) en los agentes.
    """
    title = models.CharField(max_length=255, help_text="Nombre o sección del documento")
    content = models.TextField(help_text="Texto descriptivo o fragmento")
    source = models.CharField(max_length=255, blank=True, null=True, help_text="Archivo de origen (ej. guia_voluntario.pdf)")
    embedding = models.TextField(blank=True, null=True, help_text="Vector de embedding en formato string separado por comas")
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.title


class AgentActionProposal(models.Model):
    """
    Propuesta de acción real generada por el Agente Inteligente (Nivel 4 - Human-in-the-Loop).
    Ninguna escritura se ejecuta a ciegas: queda en estado PENDING hasta que un usuario autorizado
    la confirme o rechace, dejando trazabilidad completa de auditoría.
    """
    class ActionType(models.TextChoices):
        ASSIGN_VOLUNTEER_TO_TASK = "assign_volunteer_to_task", "Invitar/Asignar voluntario a tarea"
        CREATE_TASK_DRAFT = "create_task_draft", "Crear nueva tarea"
        UPDATE_HELP_REQUEST_STATUS = "update_help_request_status", "Actualizar estado de solicitud de ayuda"
        ASSIGN_VERIFIER_TO_HELP_REQUEST = "assign_verifier_to_help_request", "Asignar verificador a solicitud de ayuda"
        LINK_DONATION_TO_CAMPAIGN = "link_donation_to_campaign", "Vincular donación a campaña"
        SEND_NOTIFICATION = "send_notification", "Enviar notificación a usuario"
        CREATE_CAMPAIGN_ACTIVITIES = "create_campaign_activities", "Crear actividades de campaña"
        PUBLISH_CAMPAIGN_ANNOUNCEMENT = "publish_campaign_announcement", "Publicar comunicado de campaña"
        EXTEND_CAMPAIGN_DEADLINE = "extend_campaign_deadline", "Extender fecha de cierre de campaña"
        INVITE_VOLUNTEER_TO_ACTIVITY = "invite_volunteer_to_activity", "Invitar voluntario a actividad de campaña"
        DISTRIBUTE_DONATION_TO_HELP_REQUEST = "distribute_donation_to_help_request", "Entregar donación a solicitante de ayuda"
        APPROVE_VOLUNTEER_APPLICATION = "approve_volunteer_application", "Aprobar postulación de voluntariado"
        APPROVE_ACTIVITY_VOLUNTEER = "approve_activity_volunteer", "Aprobar postulante en actividad de campaña"

    class Status(models.TextChoices):
        PENDING = "pending", "Pendiente de confirmación"
        EXECUTED = "executed", "Ejecutada"
        REJECTED = "rejected", "Rechazada"
        FAILED = "failed", "Fallida"

    conversation = models.ForeignKey(
        AgentConversation,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="action_proposals"
    )
    proposed_by_agent = models.CharField(max_length=60, default="react_agent")
    action_type = models.CharField(max_length=60, choices=ActionType.choices)
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    payload = models.JSONField(default=dict)
    required_permission = models.CharField(max_length=100, blank=True, default="")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    requested_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="requested_agent_actions"
    )
    reviewed_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_agent_actions"
    )
    execution_result = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    executed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"[{self.get_status_display()}] {self.title}"


class AgentProactiveAlert(models.Model):
    """
    Alertas e insights generados de forma proactiva por el sistema agéntico (Nivel 5)
    ante eventos críticos del sistema (Django Signals o escaneos periódicos).
    """
    class Severity(models.TextChoices):
        INFO = "info", "Informativa"
        MEDIUM = "medium", "Media"
        HIGH = "high", "Alta"
        CRITICAL = "critical", "Crítica"

    class Category(models.TextChoices):
        HELP_REQUEST = "help_request", "Solicitud de Ayuda"
        DONATION = "donation", "Donación"
        CAMPAIGN = "campaign", "Campaña"
        TASK = "task", "Tarea"
        VOLUNTEER = "volunteer", "Voluntariado"

    severity = models.CharField(max_length=20, choices=Severity.choices, default=Severity.MEDIUM)
    category = models.CharField(max_length=40, choices=Category.choices)
    title = models.CharField(max_length=255)
    summary = models.TextField()
    recommended_action_proposal = models.ForeignKey(
        AgentActionProposal,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="alerts"
    )
    target_route = models.CharField(max_length=255, blank=True, default="/dashboard")
    metadata = models.JSONField(default=dict, blank=True)
    is_resolved = models.BooleanField(default=False)
    resolved_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="resolved_agent_alerts"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"[{self.get_severity_display()}] {self.title}"


class AgentExecutionTrace(models.Model):
    """
    Auditoría y observabilidad de cada ejecución del Sistema Multi-Agente Jerárquico (AgentOps).
    Registra el plan diseñado por el Supervisor, los sub-agentes ReAct que colaboraron,
    las herramientas ejecutadas y la latencia total.
    """
    conversation = models.ForeignKey(
        AgentConversation,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="execution_traces"
    )
    user = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="agent_execution_traces"
    )
    user_message = models.TextField()
    architecture = models.CharField(max_length=50, default="hierarchical_mas_v4")
    supervisor_reasoning = models.TextField(blank=True, default="")
    supervisor_plan = models.JSONField(default=list)
    agents_involved = models.JSONField(default=list)
    tools_used = models.JSONField(default=list)
    specialist_traces = models.JSONField(default=list)
    total_latency_ms = models.PositiveIntegerField(default=0)
    success = models.BooleanField(default=True)
    error_message = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Trace #{self.id} ({self.architecture}) - {self.total_latency_ms}ms"

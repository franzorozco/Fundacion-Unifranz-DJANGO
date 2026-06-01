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

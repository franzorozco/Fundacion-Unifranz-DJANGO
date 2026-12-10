"""
Servicio de Memoria Resumida de Largo Plazo (Punto 4).
Mantiene una ventana reciente exacta (`MEMORY_WINDOW` mensajes) y comprime
automáticamente los mensajes anteriores en `AgentConversation.summary`
cuando la conversación supera `SUMMARIZE_TRIGGER`.
"""
import logging
from agents.models import AgentConversation, AgentMessage
from agents.services.llm_client import LLMClientWrapper

logger = logging.getLogger(__name__)

MEMORY_WINDOW = 12
SUMMARIZE_TRIGGER = 14

SUMMARY_SYSTEM_PROMPT = """Eres el gestor de memoria de largo plazo de un sistema multi-agente.
Recibes un resumen previo (opcional) y nuevos mensajes antiguos de una conversación en la Fundación Unifranz.
Combínalos en un resumen ejecutivo MUY conciso en español (máximo 6 líneas) que conserve:
- IDs exactos (campañas, tareas, solicitudes, donaciones).
- Cifras, correos, ciudades y acuerdos o decisiones tomadas.
No incluyas saludos ni relleno."""


def _extractive_fallback_summary(existing_summary: str, messages: list) -> str:
    """Resumen determinista compacto cuando no hay LLM disponible."""
    parts = []
    if existing_summary:
        parts.append(existing_summary.strip())
    for msg in messages:
        role = "Usuario" if msg.sender == AgentMessage.Sender.USER else "Asistente"
        snippet = " ".join((msg.text or "").split())[:140]
        if snippet:
            parts.append(f"- {role}: {snippet}")
    combined = "\n".join(parts)
    if len(combined) > 900:
        return combined[-900:]
    return combined


def refresh_conversation_summary(conversation: AgentConversation, llm_wrapper=None) -> str:
    """
    Si la conversación supera SUMMARIZE_TRIGGER mensajes, comprime los mensajes
    anteriores a la ventana reciente (`MEMORY_WINDOW`) y actualiza `summary`
    y `summarized_up_to_id` en PostgreSQL/SQLite.
    """
    if not conversation:
        return ""

    total_count = conversation.messages.count()
    if total_count <= SUMMARIZE_TRIGGER:
        return conversation.summary or ""

    recent_ids = list(
        conversation.messages.order_by("-id").values_list("id", flat=True)[:MEMORY_WINDOW]
    )

    to_summarize = list(
        conversation.messages.filter(id__gt=conversation.summarized_up_to_id)
        .exclude(id__in=recent_ids)
        .order_by("id")
    )
    if not to_summarize:
        return conversation.summary or ""

    transcript_lines = []
    for msg in to_summarize:
        role = "USUARIO" if msg.sender == AgentMessage.Sender.USER else "ASISTENTE"
        transcript_lines.append(f"[{role}] {msg.text[:500]}")

    user_prompt = (
        f"RESUMEN PREVIO:\n{conversation.summary or 'Ninguno'}\n\n"
        f"MENSAJES ANTIGUOS A INCORPORAR:\n" + "\n".join(transcript_lines)
    )

    new_summary = ""
    try:
        wrapper = llm_wrapper or LLMClientWrapper()
        new_summary = wrapper.invoke(SUMMARY_SYSTEM_PROMPT, user_prompt, temperature=0.1).strip()
    except Exception as e:
        logger.debug("[MemoryService] Fallback extractivo para resumen de conversación #%s: %s", conversation.id, e)
        new_summary = _extractive_fallback_summary(conversation.summary, to_summarize)

    if not new_summary:
        new_summary = _extractive_fallback_summary(conversation.summary, to_summarize)

    conversation.summary = new_summary
    conversation.summarized_up_to_id = max(m.id for m in to_summarize)
    conversation.save(update_fields=["summary", "summarized_up_to_id", "updated_at"])
    return conversation.summary


def load_conversation_context(conversation: AgentConversation) -> tuple:
    """
    Retorna `(conversation_summary, recent_history_list)` con los últimos `MEMORY_WINDOW`
    mensajes en orden cronológico ascendente.
    """
    if not conversation:
        return "", []

    recent_messages = list(conversation.messages.all().order_by("-created_at", "-id")[:MEMORY_WINDOW])[::-1]
    history_list = [
        {
            "role": "user" if msg.sender == AgentMessage.Sender.USER else "assistant",
            "content": msg.text,
        }
        for msg in recent_messages
    ]
    return conversation.summary or "", history_list

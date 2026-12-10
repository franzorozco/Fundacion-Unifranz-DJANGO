import io
import json
import pypdf
from datetime import timedelta
from django.db.models import Q
from django.http import StreamingHttpResponse
from django.utils import timezone
from django.contrib.auth import get_user_model
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated, BasePermission
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.renderers import BaseRenderer, JSONRenderer

from .models import (
    AgentConversation,
    AgentMessage,
    DocumentKnowledge,
    AgentActionProposal,
    AgentProactiveAlert,
    AgentExecutionTrace,
)
from .services.embeddings import EmbeddingsService, format_embedding_for_storage
from .services.llm_client import LLMClientWrapper
from .services.memory_service import load_conversation_context, refresh_conversation_summary
from .services.executive_report import generate_executive_report
from .services.action_executor import (
    execute_action_proposal,
    reject_action_proposal,
    serialize_proposal,
    user_can_execute_proposal,
)
from .signals import run_proactive_scan
from .copilot import CopilotAgent

User = get_user_model()

try:
    from .graph.workflow import run_agents_workflow, stream_agents_workflow
    LANGGRAPH_AVAILABLE = True
except (ImportError, ModuleNotFoundError):
    LANGGRAPH_AVAILABLE = False


class HasAdminDashboardPermission(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and (request.user.is_superuser or request.user.has_perm("view_admin_dashboard"))
        )


class HasAIAgentPermission(BasePermission):
    """
    Valida el permiso `use_ai_agent` (o permisos administrativos/coordinación)
    para evitar que usuarios no autorizados consulten datos internos.
    """
    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        return bool(
            user.is_superuser
            or user.has_perm("use_ai_agent")
            or user.has_perm("view_admin_dashboard")
            or user.has_perm("manage_tasks")
            or user.has_perm("manage_campaigns")
            or user.has_perm("manage_donations")
            or user.has_perm("manage_help_requests")
        )


class ServerSentEventRenderer(BaseRenderer):
    """
    Renderer para DRF que acepta `Accept: text/event-stream` sin devolver 406.
    """
    media_type = "text/event-stream"
    format = "sse"
    charset = "utf-8"

    def render(self, data, accepted_media_type=None, renderer_context=None):
        return data


def _prepare_chat_session(user, message: str, session_id=None):
    """
    Recupera o crea la conversación del usuario, carga memoria de largo plazo
    (`conversation.summary`) + los últimos `MEMORY_WINDOW` mensajes en orden cronológico,
    y persiste el nuevo mensaje del usuario.
    """
    conversation = None
    if str(session_id).lower() == "new":
        conversation = AgentConversation.objects.create(user=user, title="Conversación con Asistente")
    elif session_id and str(session_id).isdigit():
        try:
            conversation = AgentConversation.objects.get(id=int(session_id), user=user)
        except AgentConversation.DoesNotExist:
            pass

    if not conversation:
        conversation = AgentConversation.objects.filter(user=user).order_by('-updated_at').first()
        if not conversation:
            conversation = AgentConversation.objects.create(user=user, title="Conversación con Asistente")

    conversation_summary, history_list = load_conversation_context(conversation)

    AgentMessage.objects.create(
        conversation=conversation,
        sender=AgentMessage.Sender.USER,
        text=message,
    )
    return conversation, history_list, conversation_summary


def _persist_agent_reply(conversation, user_message: str, response_data: dict):
    """Persiste la respuesta final del agente, actualiza título y refresca resumen largo plazo."""
    AgentMessage.objects.create(
        conversation=conversation,
        sender=AgentMessage.Sender.AGENT,
        text=response_data.get("respuesta", ""),
        canal=response_data.get("canal", "general_agent"),
        meta=response_data.get("meta", {}),
    )
    if conversation.title == "Conversación con Asistente":
        conversation.title = user_message if len(user_message) < 50 else user_message[:47] + "..."
        conversation.save(update_fields=["title", "updated_at"])

    try:
        refresh_conversation_summary(conversation)
    except Exception:
        pass


class AgentChatView(APIView):
    """
    Vista de API síncrona para conversar con el Sistema Multi-Agente Jerárquico.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def post(self, request, *args, **kwargs):
        message = request.data.get('message', '').strip()
        session_id = request.data.get('session_id', None)

        if not message:
            return Response(
                {"error": "El mensaje no puede estar vacío."},
                status=status.HTTP_400_BAD_REQUEST
            )

        user = request.user
        conversation, history_list, conversation_summary = _prepare_chat_session(user, message, session_id)

        if LANGGRAPH_AVAILABLE:
            response_data = run_agents_workflow(
                message,
                history=history_list,
                session_id=str(conversation.id),
                user=user,
                conversation=conversation,
                conversation_summary=conversation_summary,
            )
        else:
            response_data = {
                "respuesta": f"[MODO SIMULACIÓN] Recibí tu mensaje: '{message}'. Instala 'langgraph'.",
                "canal": "general_agent",
                "meta": {
                    "confidence": 0.0,
                    "tools_used": [],
                    "charts": [],
                    "recommended_actions": [],
                    "pending_actions": [],
                }
            }

        _persist_agent_reply(conversation, message, response_data)
        response_data["session_id"] = conversation.id
        return Response(response_data, status=status.HTTP_200_OK)


class AgentChatStreamView(APIView):
    """
    Vista SSE (Server-Sent Events) para Streaming de Razonamiento en Tiempo Real.
    POST /api/agents/chat/stream/
    Emite eventos: session, status, plan, agent_start, tool_start, tool_end, agent_end, final, error.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]
    renderer_classes = [ServerSentEventRenderer, JSONRenderer]

    def post(self, request, *args, **kwargs):
        message = request.data.get('message', '').strip()
        session_id = request.data.get('session_id', None)

        if not message:
            return Response(
                {"error": "El mensaje no puede estar vacío."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = request.user
        conversation, history_list, conversation_summary = _prepare_chat_session(user, message, session_id)

        def sse_event(event_name: str, data: dict) -> str:
            return f"event: {event_name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"

        def event_stream():
            yield sse_event("session", {"session_id": conversation.id})

            if not LANGGRAPH_AVAILABLE:
                fallback_data = {
                    "respuesta": f"[MODO SIMULACIÓN] Recibí tu mensaje: '{message}'. Instala 'langgraph'.",
                    "canal": "general_agent",
                    "session_id": conversation.id,
                    "meta": {
                        "confidence": 0.0,
                        "tools_used": [],
                        "charts": [],
                        "recommended_actions": [],
                        "pending_actions": [],
                    },
                }
                _persist_agent_reply(conversation, message, fallback_data)
                yield sse_event("final", fallback_data)
                return

            for ev_type, payload in stream_agents_workflow(
                message,
                history=history_list,
                session_id=str(conversation.id),
                user=user,
                conversation=conversation,
                conversation_summary=conversation_summary,
            ):
                if ev_type == "final":
                    payload["session_id"] = conversation.id
                    _persist_agent_reply(conversation, message, payload)
                    yield sse_event("final", payload)
                elif ev_type == "error":
                    fallback_data = payload.get("fallback") or {
                        "respuesta": f"Error interno: {payload.get('message', 'Desconocido')}",
                        "canal": "general_agent",
                        "meta": {},
                    }
                    fallback_data["session_id"] = conversation.id
                    _persist_agent_reply(conversation, message, fallback_data)
                    yield sse_event("error", {"message": payload.get("message", "Error interno"), "final": fallback_data})
                else:
                    yield sse_event(ev_type, payload)

        response = StreamingHttpResponse(
            event_stream(),
            content_type="text/event-stream; charset=utf-8",
        )
        response["Cache-Control"] = "no-cache, no-transform"
        response["X-Accel-Buffering"] = "no"
        return response


class AgentActionProposalView(APIView):
    """
    API Nivel 4 (Human-in-the-Loop):
    - GET /api/agents/actions/ -> Lista propuestas pendientes o recientes.
    - POST /api/agents/actions/<pk>/confirm/ -> Ejecuta la acción real en BD tras aprobación humana.
    - POST /api/agents/actions/<pk>/reject/ -> Rechaza la propuesta con registro de auditoría.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        status_filter = request.query_params.get("status", "pending")
        qs = AgentActionProposal.objects.all()
        if status_filter and status_filter != "all":
            qs = qs.filter(status=status_filter)

        items = [
            {
                **serialize_proposal(p),
                "can_execute": user_can_execute_proposal(request.user, p),
            }
            for p in qs[:30]
        ]
        return Response({"count": len(items), "actions": items}, status=status.HTTP_200_OK)

    def post(self, request, pk=None, decision=None, *args, **kwargs):
        if not pk:
            return Response({"error": "ID de propuesta requerido."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            proposal = AgentActionProposal.objects.get(pk=pk)
        except AgentActionProposal.DoesNotExist:
            return Response({"error": "Propuesta no encontrada."}, status=status.HTTP_404_NOT_FOUND)

        action_decision = decision or request.data.get("decision", "").lower()
        try:
            if action_decision == "confirm":
                proposal = execute_action_proposal(proposal, request.user)
                return Response({
                    "success": True,
                    "message": proposal.execution_result.get("message", "Acción ejecutada correctamente."),
                    "proposal": serialize_proposal(proposal),
                }, status=status.HTTP_200_OK)
            elif action_decision == "reject":
                proposal = reject_action_proposal(proposal, request.user)
                return Response({
                    "success": True,
                    "message": "Acción rechazada.",
                    "proposal": serialize_proposal(proposal),
                }, status=status.HTTP_200_OK)
            else:
                return Response(
                    {"error": "Decisión inválida. Use 'confirm' o 'reject'."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        except PermissionError as e:
            return Response({"error": str(e)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            return Response({"error": f"Error al ejecutar la acción: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class AgentProactiveAlertsView(APIView):
    """
    API Nivel 5 (Agentes Proactivos):
    - GET /api/agents/alerts/ -> Lista alertas proactivas activas con sus propuestas asociadas.
    - POST /api/agents/alerts/scan/ -> Ejecuta el escáner proactivo de anomalías.
    - POST /api/agents/alerts/<pk>/resolve/ -> Marca una alerta como resuelta.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        include_resolved = request.query_params.get("include_resolved", "false").lower() == "true"
        qs = AgentProactiveAlert.objects.select_related("recommended_action_proposal")
        if not include_resolved:
            qs = qs.filter(is_resolved=False)

        data = []
        for a in qs[:25]:
            prop = a.recommended_action_proposal
            data.append({
                "id": a.id,
                "severity": a.severity,
                "severity_label": a.get_severity_display(),
                "category": a.category,
                "category_label": a.get_category_display(),
                "title": a.title,
                "summary": a.summary,
                "target_route": a.target_route,
                "metadata": a.metadata,
                "is_resolved": a.is_resolved,
                "created_at": a.created_at.isoformat(),
                "recommended_action_proposal": serialize_proposal(prop) if prop else None,
            })
        return Response({"count": len(data), "alerts": data}, status=status.HTTP_200_OK)

    def post(self, request, pk=None, mode=None, *args, **kwargs):
        if mode == "scan":
            result = run_proactive_scan()
            return Response({"success": True, **result}, status=status.HTTP_200_OK)

        if not pk:
            return Response({"error": "ID de alerta requerido."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            alert = AgentProactiveAlert.objects.get(pk=pk)
        except AgentProactiveAlert.DoesNotExist:
            return Response({"error": "Alerta no encontrada."}, status=status.HTTP_404_NOT_FOUND)

        alert.is_resolved = True
        alert.resolved_by = request.user
        alert.resolved_at = timezone.now()
        alert.save(update_fields=["is_resolved", "resolved_by", "resolved_at"])
        return Response({"success": True, "message": "Alerta marcada como resuelta."}, status=status.HTTP_200_OK)


class RecommenderView(APIView):
    """
    Vista de API de recomendaciones reales basadas en la base de datos y los motores de scoring
    (reemplaza el mock anterior).
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def post(self, request, *args, **kwargs):
        recommendation_type = request.data.get('recommendation_type', '')
        target_id = request.data.get('target_id', None)

        if not recommendation_type:
            return Response(
                {"error": "Debe especificar 'recommendation_type'."},
                status=status.HTTP_400_BAD_REQUEST
            )

        recommendations = []

        if recommendation_type == "volunteers":
            from task.models import Task
            from task.agents import VolunteerMatchmakerAgent

            task = Task.objects.filter(id=target_id, is_deleted=False).first() if target_id else Task.objects.filter(is_deleted=False, status="open").first()
            if task:
                volunteers = User.objects.filter(
                    role__name__iexact="Voluntario",
                    profile__is_available=True,
                ).select_related("profile").prefetch_related("skills__skill")
                matcher = VolunteerMatchmakerAgent(task, volunteers, is_campaign_activity=False)
                scored = []
                for v in volunteers:
                    score, reasons = matcher._score_volunteer(v)
                    scored.append({
                        "username": v.username,
                        "email": v.email,
                        "name": f"{v.first_name} {v.last_name}".strip() or v.username,
                        "match_score": round(score / 100.0, 2),
                        "reason": " ".join(reasons),
                    })
                scored.sort(key=lambda x: x["match_score"], reverse=True)
                recommendations = scored[:5]

        elif recommendation_type == "donations":
            from aid_requests.models import HelpRequest
            from donations.models import Donation

            hr = HelpRequest.objects.prefetch_related("items").filter(id=target_id).first() if target_id else HelpRequest.objects.filter(status="pending").prefetch_related("items").first()
            if hr:
                hr_items = list(hr.items.all())
                for d in Donation.objects.filter(status__in=["received", "accepted"]).select_related("donor").prefetch_related("items"):
                    for d_item in d.items.all():
                        if any(hi.item_name.lower() in d_item.name.lower() or d_item.name.lower() in hi.item_name.lower() for hi in hr_items):
                            recommendations.append({
                                "donation_id": d.id,
                                "resource_name": f"{d_item.name} (x{d_item.quantity})",
                                "donor_name": d.donor.email,
                                "reason": f"Coincide directamente con los artículos solicitados en '{hr.title}'.",
                            })
                            break

        elif recommendation_type == "tasks":
            from task.models import Task
            from task.agents import TaskRecommendationAgent

            open_tasks = Task.objects.filter(is_deleted=False, status="open").prefetch_related("required_skills")
            agent = TaskRecommendationAgent(request.user, open_tasks)
            for t in open_tasks:
                score, breakdown = agent._score_task(t)
                recommendations.append({
                    "task_id": t.id,
                    "title": t.title,
                    "urgency": t.get_priority_display(),
                    "score": score,
                    "reason": " ".join(breakdown),
                })
            recommendations.sort(key=lambda x: x["score"], reverse=True)
            recommendations = recommendations[:5]

        elif recommendation_type == "decisions":
            from campaigns.models import Campaign
            from aid_requests.models import HelpRequest

            for c in Campaign.objects.filter(status="active", goal_amount__gt=0):
                pct = float(c.progress_percentage())
                if pct < 50:
                    recommendations.append({
                        "suggestion": f"Impulsar la campaña '{c.title}' ({pct:.1f}% de meta)",
                        "priority": "Crítica" if pct < 25 else "Alta",
                        "reason": f"Recaudado ${float(c.collected_amount or 0):.2f} de ${float(c.goal_amount or 0):.2f}.",
                    })
            pending_hrs = HelpRequest.objects.filter(status="pending").count()
            if pending_hrs > 0:
                recommendations.append({
                    "suggestion": f"Asignar verificadores a {pending_hrs} solicitud(es) de ayuda pendientes",
                    "priority": "Alta",
                    "reason": "Mantener el cumplimiento del SLA institucional de 48 horas.",
                })
        else:
            return Response(
                {"error": f"Tipo de recomendación '{recommendation_type}' no soportado."},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response({
            "recommendation_type": recommendation_type,
            "target_id": target_id,
            "recommendations": recommendations
        }, status=status.HTTP_200_OK)


class KnowledgeManagementView(APIView):
    """
    Vista de API para listar, cargar (RAG PDF/TXT) y eliminar documentos de conocimiento.
    """
    permission_classes = [IsAuthenticated, HasAdminDashboardPermission]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request, *args, **kwargs):
        docs = DocumentKnowledge.objects.all().order_by('-created_at')
        results = []
        for doc in docs:
            content_snippet = doc.content[:150] + "..." if len(doc.content) > 150 else doc.content
            results.append({
                "id": doc.id,
                "title": doc.title,
                "source": doc.source or "Manual",
                "content": doc.content,
                "content_snippet": content_snippet,
                "created_at": doc.created_at.strftime("%Y-%m-%d %H:%M"),
                "has_embedding": bool(doc.embedding)
            })
        return Response(results, status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        file_obj = request.FILES.get('file')
        title = request.data.get('title', '').strip()
        content = request.data.get('content', '').strip()

        embeddings_service = EmbeddingsService()
        created_chunks = []

        if file_obj:
            filename = file_obj.name
            if not filename.lower().endswith(('.pdf', '.txt')):
                return Response(
                    {"error": "Formato de archivo no soportado. Debe ser .pdf o .txt."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            try:
                if filename.lower().endswith('.txt'):
                    raw_data = file_obj.read()
                    try:
                        text = raw_data.decode('utf-8')
                    except UnicodeDecodeError:
                        text = raw_data.decode('latin-1')
                else:
                    pdf_file = io.BytesIO(file_obj.read())
                    reader = pypdf.PdfReader(pdf_file)
                    text_parts = [p.extract_text() for p in reader.pages if p.extract_text()]
                    text = "\n\n".join(text_parts)

                text = text.strip()
                if not text:
                    return Response(
                        {"error": "El archivo está vacío o no se pudo extraer texto."},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                chunk_size = 1500
                overlap = 200
                chunks = []
                start = 0
                while start < len(text):
                    end = start + chunk_size
                    chunks.append(text[start:end].strip())
                    if end >= len(text):
                        break
                    start += (chunk_size - overlap)

                doc_title = title if title else filename.rsplit('.', 1)[0]
                for idx, chunk in enumerate(chunks):
                    if not chunk:
                        continue
                    emb_vector = embeddings_service.get_embedding(chunk)
                    emb_str = format_embedding_for_storage(emb_vector)

                    db_chunk = DocumentKnowledge.objects.create(
                        title=f"{doc_title} (Parte {idx + 1})",
                        content=chunk,
                        source=filename,
                        embedding=emb_str
                    )
                    created_chunks.append({
                        "id": db_chunk.id,
                        "title": db_chunk.title,
                        "source": db_chunk.source
                    })

                return Response({
                    "success": True,
                    "message": f"Archivo '{filename}' procesado e indexado en {len(created_chunks)} fragmentos.",
                    "chunks": created_chunks
                }, status=status.HTTP_201_CREATED)

            except Exception as e:
                return Response(
                    {"error": f"Error al procesar el archivo: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )
        else:
            if not title or not content:
                return Response(
                    {"error": "Debe proporcionar título y contenido si no sube un archivo."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            try:
                emb_vector = embeddings_service.get_embedding(content)
                emb_str = format_embedding_for_storage(emb_vector)

                db_doc = DocumentKnowledge.objects.create(
                    title=title,
                    content=content,
                    source="Carga Manual",
                    embedding=emb_str
                )
                return Response({
                    "success": True,
                    "message": "Fragmento de conocimiento cargado exitosamente.",
                    "document": {
                        "id": db_doc.id,
                        "title": db_doc.title,
                        "source": db_doc.source
                    }
                }, status=status.HTTP_201_CREATED)
            except Exception as e:
                return Response(
                    {"error": f"Error al guardar el fragmento: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )

    def delete(self, request, pk=None, *args, **kwargs):
        if not pk:
            return Response(
                {"error": "ID de documento requerido para eliminación."},
                status=status.HTTP_400_BAD_REQUEST
            )
        try:
            doc = DocumentKnowledge.objects.get(pk=pk)
            doc.delete()
            return Response(
                {"success": True, "message": "Fragmento de conocimiento eliminado correctamente."},
                status=status.HTTP_200_OK
            )
        except DocumentKnowledge.DoesNotExist:
            return Response(
                {"error": "El fragmento especificado no existe."},
                status=status.HTTP_404_NOT_FOUND
            )


class CopilotView(APIView):
    """
    Vista de API para generar contenido con el Copilot (unificado en Groq/Gemini).
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def post(self, request, *args, **kwargs):
        context_type = request.data.get('context_type', '')
        prompt = request.data.get('prompt', '')

        if not context_type or not prompt:
            return Response(
                {"error": "Faltan parámetros 'context_type' o 'prompt'."},
                status=status.HTTP_400_BAD_REQUEST
            )

        agent = CopilotAgent(context_type, prompt)
        result = agent.generate()
        return Response(result, status=status.HTTP_200_OK)


class AgentTracesView(APIView):
    """
    Observabilidad / Auditoría del Sistema Multi-Agente Jerárquico (AgentOps):
    GET /api/agents/traces/ -> trazas filtrables (agent, success, multi_only, search, limit)
    y métricas agregadas de colaboración.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        all_traces = AgentExecutionTrace.objects.all()
        total_executions = all_traces.count()

        latencies = list(all_traces.values_list("total_latency_ms", flat=True))
        avg_latency_ms = int(sum(latencies) / len(latencies)) if latencies else 0

        multi_agent_count = 0
        usage_by_agent = {}
        for agents_list in all_traces.values_list("agents_involved", flat=True):
            if isinstance(agents_list, list):
                if len(agents_list) > 1:
                    multi_agent_count += 1
                for ag in agents_list:
                    usage_by_agent[ag] = usage_by_agent.get(ag, 0) + 1

        # Filtros opcionales
        agent_filter = request.query_params.get("agent", "").strip()
        success_filter = request.query_params.get("success", "").strip().lower()
        multi_only = request.query_params.get("multi_only", "").strip().lower() == "true"
        search_query = request.query_params.get("search", "").strip()
        try:
            limit = max(1, min(int(request.query_params.get("limit", 30)), 100))
        except (TypeError, ValueError):
            limit = 30

        qs = all_traces.select_related("user")
        if success_filter == "true":
            qs = qs.filter(success=True)
        elif success_filter == "false":
            qs = qs.filter(success=False)

        if search_query:
            qs = qs.filter(
                Q(user_message__icontains=search_query)
                | Q(supervisor_reasoning__icontains=search_query)
            )

        filtered_traces = []
        for t in qs[:200]:
            agents_inv = t.agents_involved if isinstance(t.agents_involved, list) else []
            if agent_filter and agent_filter not in agents_inv:
                continue
            if multi_only and len(agents_inv) <= 1:
                continue
            filtered_traces.append({
                "id": t.id,
                "user_email": t.user.email if t.user else None,
                "user_message": t.user_message,
                "architecture": t.architecture,
                "supervisor_reasoning": t.supervisor_reasoning,
                "supervisor_plan": t.supervisor_plan,
                "agents_involved": agents_inv,
                "tools_used": t.tools_used,
                "specialist_traces": t.specialist_traces,
                "total_latency_ms": t.total_latency_ms,
                "success": t.success,
                "error_message": t.error_message,
                "created_at": t.created_at.isoformat(),
            })
            if len(filtered_traces) >= limit:
                break

        return Response({
            "metrics": {
                "total_executions": total_executions,
                "avg_latency_ms": avg_latency_ms,
                "multi_agent_count": multi_agent_count,
                "usage_by_agent": usage_by_agent,
            },
            "traces": filtered_traces,
        }, status=status.HTTP_200_OK)


class AgentOpsOverviewView(APIView):
    """
    Panel Ejecutivo de Observabilidad y Auditoría AgentOps:
    GET /api/agents/ops/overview/
    Retorna KPIs globales, uso y latencia promedio por especialista, top herramientas,
    estado de acciones Human-in-the-Loop, actividad diaria (7d) y salud de proveedores.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    AGENT_LABELS = {
        "donations_agent": "Donaciones",
        "volunteer_agent": "Voluntariado",
        "campaigns_agent": "Campañas",
        "aid_requests_agent": "Solicitudes",
        "general_agent": "General / RAG",
    }

    def get(self, request, *args, **kwargs):
        traces = list(AgentExecutionTrace.objects.all())
        total_executions = len(traces)
        successful_executions = sum(1 for t in traces if t.success)
        failed_executions = total_executions - successful_executions
        success_rate = round((successful_executions / total_executions * 100), 1) if total_executions else 100.0

        latencies = [t.total_latency_ms for t in traces]
        avg_latency_ms = int(sum(latencies) / len(latencies)) if latencies else 0

        multi_agent_executions = sum(
            1 for t in traces if isinstance(t.agents_involved, list) and len(t.agents_involved) > 1
        )
        multi_agent_rate = round((multi_agent_executions / total_executions * 100), 1) if total_executions else 0.0

        # Uso y duración promedio por especialista
        agent_counts = {k: 0 for k in self.AGENT_LABELS}
        agent_durations = {k: [] for k in self.AGENT_LABELS}
        tool_counts = {}

        for t in traces:
            if isinstance(t.agents_involved, list):
                for ag in t.agents_involved:
                    if ag in agent_counts:
                        agent_counts[ag] += 1
            if isinstance(t.specialist_traces, list):
                for sp in t.specialist_traces:
                    if isinstance(sp, dict):
                        ag = sp.get("agent")
                        if ag in agent_durations and sp.get("duration_ms") is not None:
                            agent_durations[ag].append(int(sp["duration_ms"]))
            if isinstance(t.tools_used, list):
                for tool_name in t.tools_used:
                    tool_counts[tool_name] = tool_counts.get(tool_name, 0) + 1

        usage_by_agent = [
            {
                "agent": ag,
                "label": label,
                "executions": agent_counts[ag],
                "avg_duration_ms": (
                    int(sum(agent_durations[ag]) / len(agent_durations[ag]))
                    if agent_durations[ag] else 0
                ),
            }
            for ag, label in self.AGENT_LABELS.items()
        ]

        top_tools = [
            {"tool": name, "count": count}
            for name, count in sorted(tool_counts.items(), key=lambda x: (-x[1], x[0]))[:10]
        ]

        # Auditoría Human-in-the-Loop (Nivel 4)
        pending_actions = AgentActionProposal.objects.filter(status=AgentActionProposal.Status.PENDING).count()
        executed_actions = AgentActionProposal.objects.filter(status=AgentActionProposal.Status.EXECUTED).count()
        rejected_actions = AgentActionProposal.objects.filter(status=AgentActionProposal.Status.REJECTED).count()
        failed_actions = AgentActionProposal.objects.filter(status=AgentActionProposal.Status.FAILED).count()
        processed_actions = executed_actions + rejected_actions + failed_actions
        approval_rate = round((executed_actions / processed_actions * 100), 1) if processed_actions else 0.0

        actions_by_status = [
            {"status": "pending", "label": "Pendientes", "count": pending_actions},
            {"status": "executed", "label": "Ejecutadas", "count": executed_actions},
            {"status": "rejected", "label": "Rechazadas", "count": rejected_actions},
            {"status": "failed", "label": "Fallidas", "count": failed_actions},
        ]

        # Alertas proactivas (Nivel 5)
        unresolved_alerts = AgentProactiveAlert.objects.filter(is_resolved=False).count()
        critical_alerts = AgentProactiveAlert.objects.filter(
            is_resolved=False,
            severity=AgentProactiveAlert.Severity.CRITICAL,
        ).count()
        resolved_alerts = AgentProactiveAlert.objects.filter(is_resolved=True).count()

        # Actividad diaria de los últimos 7 días (orden cronológico)
        today = timezone.localdate()
        days_map = {}
        daily_order = []
        for offset in range(6, -1, -1):
            d = today - timedelta(days=offset)
            d_key = d.isoformat()
            days_map[d_key] = {"latencies": [], "count": 0, "label": d.strftime("%d/%m")}
            daily_order.append(d_key)

        for t in traces:
            t_date = timezone.localtime(t.created_at).date().isoformat()
            if t_date in days_map:
                days_map[t_date]["count"] += 1
                days_map[t_date]["latencies"].append(t.total_latency_ms)

        daily_activity = [
            {
                "date": d_key,
                "label": days_map[d_key]["label"],
                "executions": days_map[d_key]["count"],
                "avg_latency_ms": (
                    int(sum(days_map[d_key]["latencies"]) / len(days_map[d_key]["latencies"]))
                    if days_map[d_key]["latencies"] else 0
                ),
            }
            for d_key in daily_order
        ]

        # Salud de proveedores (sin exponer secretos)
        llm = LLMClientWrapper()
        provider_health = {
            "architecture": "hierarchical_mas_v4",
            "primary_provider": llm.ai_provider,
            "groq_model": llm.groq_model,
            "gemini_model": llm.gemini_model,
            "groq_configured": bool(llm.groq_api_key),
            "gemini_configured": bool(llm.google_api_key),
            "specialists_count": len(self.AGENT_LABELS),
        }

        return Response({
            "kpis": {
                "total_executions": total_executions,
                "successful_executions": successful_executions,
                "failed_executions": failed_executions,
                "success_rate": success_rate,
                "avg_latency_ms": avg_latency_ms,
                "multi_agent_executions": multi_agent_executions,
                "multi_agent_rate": multi_agent_rate,
                "pending_actions": pending_actions,
                "executed_actions": executed_actions,
                "rejected_actions": rejected_actions,
                "failed_actions": failed_actions,
                "approval_rate": approval_rate,
                "unresolved_alerts": unresolved_alerts,
                "critical_alerts": critical_alerts,
                "resolved_alerts": resolved_alerts,
                "knowledge_docs": DocumentKnowledge.objects.count(),
                "active_conversations": AgentConversation.objects.count(),
            },
            "usage_by_agent": usage_by_agent,
            "top_tools": top_tools,
            "actions_by_status": actions_by_status,
            "daily_activity": daily_activity,
            "provider_health": provider_health,
        }, status=status.HTTP_200_OK)


class AgentConversationListView(APIView):
    """
    Historial de Conversaciones del usuario actual:
    - GET /api/agents/conversations/ -> lista sesiones del usuario ordenadas por actividad reciente.
    - POST /api/agents/conversations/ -> crea una nueva sesión vacía.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        convs = AgentConversation.objects.filter(user=request.user).order_by("-updated_at")[:30]
        items = [
            {
                "id": c.id,
                "title": c.title or f"Conversación #{c.id}",
                "has_summary": bool(c.summary),
                "message_count": c.messages.count(),
                "created_at": c.created_at.isoformat(),
                "updated_at": c.updated_at.isoformat(),
            }
            for c in convs
        ]
        return Response({"count": len(items), "conversations": items}, status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        title = (request.data.get("title") or "").strip() or "Conversación con Asistente"
        conv = AgentConversation.objects.create(user=request.user, title=title[:255])
        return Response({
            "id": conv.id,
            "title": conv.title,
            "has_summary": False,
            "message_count": 0,
            "created_at": conv.created_at.isoformat(),
            "updated_at": conv.updated_at.isoformat(),
        }, status=status.HTTP_201_CREATED)


class AgentConversationDetailView(APIView):
    """
    Detalle, renombrado y eliminación de una conversación propia:
    - GET /api/agents/conversations/<pk>/
    - PATCH /api/agents/conversations/<pk>/
    - DELETE /api/agents/conversations/<pk>/
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def _get_owned_conversation(self, user, pk):
        try:
            return AgentConversation.objects.get(pk=pk, user=user)
        except AgentConversation.DoesNotExist:
            return None

    def get(self, request, pk=None, *args, **kwargs):
        conv = self._get_owned_conversation(request.user, pk)
        if not conv:
            return Response({"error": "Conversación no encontrada."}, status=status.HTTP_404_NOT_FOUND)

        msgs = [
            {
                "id": m.id,
                "sender": m.sender,
                "text": m.text,
                "canal": m.canal or "general_agent",
                "meta": m.meta or {},
                "created_at": m.created_at.isoformat(),
            }
            for m in conv.messages.all().order_by("created_at", "id")
        ]
        return Response({
            "id": conv.id,
            "title": conv.title or f"Conversación #{conv.id}",
            "summary": conv.summary or "",
            "messages": msgs,
            "created_at": conv.created_at.isoformat(),
            "updated_at": conv.updated_at.isoformat(),
        }, status=status.HTTP_200_OK)

    def patch(self, request, pk=None, *args, **kwargs):
        conv = self._get_owned_conversation(request.user, pk)
        if not conv:
            return Response({"error": "Conversación no encontrada."}, status=status.HTTP_404_NOT_FOUND)
        title = (request.data.get("title") or "").strip()
        if not title:
            return Response({"error": "El título no puede estar vacío."}, status=status.HTTP_400_BAD_REQUEST)
        conv.title = title[:255]
        conv.save(update_fields=["title", "updated_at"])
        return Response({"id": conv.id, "title": conv.title}, status=status.HTTP_200_OK)

    def delete(self, request, pk=None, *args, **kwargs):
        conv = self._get_owned_conversation(request.user, pk)
        if not conv:
            return Response({"error": "Conversación no encontrada."}, status=status.HTTP_404_NOT_FOUND)
        conv.delete()
        return Response({"success": True, "message": "Conversación eliminada."}, status=status.HTTP_200_OK)


class KnowledgeReindexView(APIView):
    """
    Re-indexa los vectores de embedding en `DocumentKnowledge`.
    POST /api/agents/knowledge/reindex/
    """
    permission_classes = [IsAuthenticated, HasAdminDashboardPermission]

    def post(self, request, *args, **kwargs):
        result = EmbeddingsService().reindex_all_documents()
        return Response({
            "success": True,
            "message": (
                f"Base RAG verificada: {result['bm25_ready']} fragmentos listos para BM25 "
                f"y {result['indexed']}/{result['total']} con vectores."
            ),
            **result,
        }, status=status.HTTP_200_OK)


class AgentExecutiveReportView(APIView):
    """
    Generador de Reportes Ejecutivos con IA (1 clic):
    POST /api/agents/reports/executive/
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def post(self, request, *args, **kwargs):
        scope = (request.data.get("scope") or "general").strip()
        focus_prompt = (request.data.get("focus_prompt") or "").strip()
        report = generate_executive_report(request.user, scope=scope, focus_prompt=focus_prompt)
        return Response(report, status=status.HTTP_200_OK)


# =============================================================================
# AGENTES ESPECIALIZADOS DEL MÓDULO /campaigns
# =============================================================================

class CampaignAgentsHealthView(APIView):
    """
    Agente de Salud y Riesgo de Campañas (sin LLM):
    - GET /api/agents/campaigns/health/ -> salud de todas las campañas.
    - GET /api/agents/campaigns/<pk>/health/ -> salud de una campaña específica.
    - POST /api/agents/campaigns/<pk>/health/ -> genera propuestas HITL recomendadas para esa campaña.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, pk=None, *args, **kwargs):
        from campaigns.models import Campaign
        from .services.campaign_agents import compute_campaign_health, compute_all_campaign_health

        if pk is not None:
            campaign = Campaign.objects.filter(pk=pk).first()
            if not campaign:
                return Response({"error": "Campaña no encontrada."}, status=status.HTTP_404_NOT_FOUND)
            return Response(compute_campaign_health(campaign), status=status.HTTP_200_OK)

        only_active = request.query_params.get("only_active", "false").lower() == "true"
        items = compute_all_campaign_health(only_active=only_active)
        return Response({"count": len(items), "campaigns": items}, status=status.HTTP_200_OK)

    def post(self, request, pk=None, *args, **kwargs):
        from campaigns.models import Campaign
        from .services.campaign_agents import compute_campaign_health, propose_health_actions, serialize_proposals

        if pk is None:
            return Response({"error": "ID de campaña requerido."}, status=status.HTTP_400_BAD_REQUEST)
        campaign = Campaign.objects.filter(pk=pk).first()
        if not campaign:
            return Response({"error": "Campaña no encontrada."}, status=status.HTTP_404_NOT_FOUND)

        health = compute_campaign_health(campaign)
        proposals = propose_health_actions(campaign, request.user, health=health)
        return Response({
            "campaign_id": campaign.id,
            "health": health,
            "proposals": serialize_proposals(proposals),
            "count": len(proposals),
        }, status=status.HTTP_201_CREATED)


class CampaignAgentPlanView(APIView):
    """
    Asistente Planificador de Campaña (Copilot -> Actividades + Habilidades + Comunicado):
    - POST /api/agents/campaigns/<pk>/plan/ -> genera borrador estructurado (mode='generate')
      o crea propuestas HITL listas para aprobar (mode='propose').
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def post(self, request, pk=None, *args, **kwargs):
        from campaigns.models import Campaign
        from .services.campaign_agents import generate_campaign_plan, propose_campaign_plan, serialize_proposals

        campaign = Campaign.objects.filter(pk=pk).first()
        if not campaign:
            return Response({"error": "Campaña no encontrada."}, status=status.HTTP_404_NOT_FOUND)

        mode = (request.data.get("mode") or "generate").strip().lower()
        if mode == "propose":
            plan_data = request.data.get("plan") or {}
            proposals = propose_campaign_plan(campaign, plan_data, request.user)
            return Response({
                "success": True,
                "count": len(proposals),
                "proposals": serialize_proposals(proposals),
            }, status=status.HTTP_201_CREATED)

        prompt = (request.data.get("prompt") or "").strip()
        plan = generate_campaign_plan(campaign, prompt=prompt)
        return Response(plan, status=status.HTTP_200_OK)


class CampaignActivityVolunteersAgentView(APIView):
    """
    Agente Matchmaker de Actividades de Campaña (utilidad multi-criterio + HITL):
    - GET /api/agents/campaigns/activities/<pk>/volunteers/ -> ranking de voluntarios ideales.
    - POST /api/agents/campaigns/activities/<pk>/volunteers/ -> crea propuesta(s) HITL de invitación.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, pk=None, *args, **kwargs):
        from campaigns.models import CampaignActivity
        from .services.campaign_agents import suggest_volunteers_for_activity

        activity = CampaignActivity.objects.select_related("campaign", "location").filter(pk=pk).first()
        if not activity:
            return Response({"error": "Actividad no encontrada."}, status=status.HTTP_404_NOT_FOUND)

        limit = min(max(int(request.query_params.get("limit", 8) or 8), 1), 25)
        candidates = suggest_volunteers_for_activity(activity, limit=limit)
        return Response({
            "activity_id": activity.id,
            "activity_title": activity.title,
            "count": len(candidates),
            "candidates": candidates,
        }, status=status.HTTP_200_OK)

    def post(self, request, pk=None, *args, **kwargs):
        from campaigns.models import CampaignActivity
        from .services.campaign_agents import propose_invitations, serialize_proposals, _create_unique_proposal

        activity = CampaignActivity.objects.select_related("campaign").filter(pk=pk).first()
        if not activity:
            return Response({"error": "Actividad no encontrada."}, status=status.HTTP_404_NOT_FOUND)

        volunteer_id = request.data.get("volunteer_id")
        if volunteer_id:
            volunteer = User.objects.filter(id=volunteer_id).first()
            if not volunteer:
                return Response({"error": "Voluntario no encontrado."}, status=status.HTTP_404_NOT_FOUND)
            reason = (request.data.get("reason") or "Seleccionado desde el Agente Matchmaker de Campañas.").strip()
            proposal = _create_unique_proposal(
                AgentActionProposal.ActionType.INVITE_VOLUNTEER_TO_ACTIVITY,
                f"Invitar a {volunteer.email} a '{activity.title}'",
                reason,
                {
                    "activity_id": activity.id,
                    "volunteer_id": volunteer.id,
                    "volunteer_email": volunteer.email,
                    "reason": reason,
                },
                request.user,
                "activity_matchmaker_agent",
                ["activity_id", "volunteer_id"],
            )
            proposals = [proposal] if proposal else []
        else:
            top_n = min(max(int(request.data.get("top_n", 3) or 3), 1), 10)
            min_score = int(request.data.get("min_score", 50) or 50)
            proposals = propose_invitations(activity, request.user, top_n=top_n, min_score=min_score)

        return Response({
            "success": True,
            "count": len(proposals),
            "proposals": serialize_proposals(proposals),
        }, status=status.HTTP_201_CREATED)


class CampaignDonationsCoverageAgentView(APIView):
    """
    Agente de Cobertura de Recursos y Presupuesto:
    - GET /api/agents/campaigns/donations-coverage/ -> donaciones libres compatibles + brechas.
    - POST /api/agents/campaigns/donations-coverage/ -> crea propuestas HITL de vinculación.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from .services.campaign_agents import suggest_donation_coverage
        limit = min(max(int(request.query_params.get("limit", 10) or 10), 1), 25)
        return Response(suggest_donation_coverage(limit=limit), status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        from .services.campaign_agents import propose_donation_links, serialize_proposals, _create_unique_proposal
        from campaigns.models import Campaign
        from donations.models import Donation

        donation_id = request.data.get("donation_id")
        campaign_id = request.data.get("campaign_id")
        if donation_id and campaign_id:
            donation = Donation.objects.filter(id=donation_id).first()
            campaign = Campaign.objects.filter(id=campaign_id).first()
            if not donation or not campaign:
                return Response({"error": "Donación o campaña no encontrada."}, status=status.HTTP_404_NOT_FOUND)
            reason = (request.data.get("reason") or "Asignación sugerida por el Agente de Cobertura de Recursos.").strip()
            p = _create_unique_proposal(
                AgentActionProposal.ActionType.LINK_DONATION_TO_CAMPAIGN,
                f"Vincular donación #{donation.id} a campaña '{campaign.title}'",
                reason,
                {"donation_id": donation.id, "campaign_id": campaign.id, "reason": reason},
                request.user,
                "resource_coverage_agent",
                ["donation_id"],
            )
            proposals = [p] if p else []
        else:
            limit = min(max(int(request.data.get("limit", 5) or 5), 1), 15)
            proposals = propose_donation_links(request.user, limit=limit)

        return Response({
            "success": True,
            "count": len(proposals),
            "proposals": serialize_proposals(proposals),
        }, status=status.HTTP_201_CREATED)


class CampaignAttendanceAuditAgentView(APIView):
    """
    Agente Auditor de Asistencia y Logística (estadística, sin LLM):
    - GET /api/agents/campaigns/attendance-audit/?campaign_id=<id>&horizon_hours=72
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from campaigns.models import Campaign
        from .services.campaign_agents import audit_activity_attendance

        campaign = None
        campaign_id = request.query_params.get("campaign_id")
        if campaign_id:
            campaign = Campaign.objects.filter(pk=campaign_id).first()
        horizon = min(max(int(request.query_params.get("horizon_hours", 72) or 72), 12), 720)
        return Response(audit_activity_attendance(campaign=campaign, horizon_hours=horizon), status=status.HTTP_200_OK)


# ==============================================================================
# AGENTES ESPECIALIZADOS DEL MÓDULO /inventario-donaciones
# ==============================================================================

class InventoryTriageAgentView(APIView):
    """
    Agente de Triaje y Priorización de Solicitantes (Índice de Vulnerabilidad 0-100):
    - GET /api/agents/inventory/triage/?limit=20&status=open
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from .services.inventory_agents import rank_help_requests
        limit = min(max(int(request.query_params.get("limit", 20) or 20), 1), 50)
        status_filter = request.query_params.get("status", "open")
        return Response(
            rank_help_requests(limit=limit, status_filter=status_filter),
            status=status.HTTP_200_OK,
        )


class InventoryMatchesAgentView(APIView):
    """
    Agente de Emparejamiento Óptimo Inventario <-> Solicitantes:
    - GET /api/agents/inventory/matches/?donation_id=<id>&limit=12
    - POST /api/agents/inventory/matches/ -> crea propuesta HITL de entrega a solicitante.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from .services.inventory_agents import match_inventory_to_requests
        don_id = request.query_params.get("donation_id")
        donation_id = int(don_id) if don_id and str(don_id).isdigit() else None
        limit = min(max(int(request.query_params.get("limit", 12) or 12), 1), 30)
        return Response(
            match_inventory_to_requests(donation_id=donation_id, limit=limit),
            status=status.HTTP_200_OK,
        )

    def post(self, request, *args, **kwargs):
        from donations.models import Donation
        from aid_requests.models import HelpRequest
        from .services.inventory_agents import propose_inventory_distribution

        donation_id = request.data.get("donation_id")
        help_request_id = request.data.get("help_request_id")
        if not donation_id or not help_request_id:
            return Response(
                {"error": "Debes indicar donation_id y help_request_id."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not Donation.objects.filter(id=donation_id).exists() or not HelpRequest.objects.filter(id=help_request_id).exists():
            return Response({"error": "Donación o solicitud de ayuda no encontrada."}, status=status.HTTP_404_NOT_FOUND)

        reason = (request.data.get("reason") or "").strip()
        mark_completed = bool(request.data.get("mark_completed", True))
        proposals = propose_inventory_distribution(
            donation_id=int(donation_id),
            help_request_id=int(help_request_id),
            user=request.user,
            reason=reason,
            mark_completed=mark_completed,
        )
        return Response({
            "success": True,
            "count": len(proposals),
            "proposals": proposals,
        }, status=status.HTTP_201_CREATED)


class InventoryDeliveryRouteAgentView(APIView):
    """
    Agente Optimizador de Rutas de Entrega (VRP Nearest Neighbor + 2-opt sobre GPS):
    - GET /api/agents/inventory/delivery-route/?city=&request_ids=1,2&origin_lat=&origin_lng=&max_stops=8
    - POST /api/agents/inventory/delivery-route/ -> calcula ruta con body JSON o propone despacho a voluntario.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def _parse_float(self, val):
        try:
            return float(val) if val not in (None, "") else None
        except (TypeError, ValueError):
            return None

    def get(self, request, *args, **kwargs):
        from .services.inventory_agents import optimize_delivery_route
        city = (request.query_params.get("city") or "").strip() or None
        raw_ids = (request.query_params.get("request_ids") or "").strip()
        request_ids = [int(x) for x in raw_ids.split(",") if x.strip().isdigit()] if raw_ids else None
        origin_lat = self._parse_float(request.query_params.get("origin_lat"))
        origin_lng = self._parse_float(request.query_params.get("origin_lng"))
        max_stops = min(max(int(request.query_params.get("max_stops", 8) or 8), 2), 20)
        return Response(
            optimize_delivery_route(
                city=city,
                request_ids=request_ids,
                origin_lat=origin_lat,
                origin_lng=origin_lng,
                max_stops=max_stops,
            ),
            status=status.HTTP_200_OK,
        )

    def post(self, request, *args, **kwargs):
        from .services.inventory_agents import optimize_delivery_route
        from .services.campaign_agents import _create_unique_proposal

        city = (request.data.get("city") or "").strip() or None
        raw_ids = request.data.get("request_ids")
        request_ids = [int(x) for x in raw_ids if str(x).isdigit()] if isinstance(raw_ids, list) else None
        origin_lat = self._parse_float(request.data.get("origin_lat"))
        origin_lng = self._parse_float(request.data.get("origin_lng"))
        max_stops = min(max(int(request.data.get("max_stops", 8) or 8), 2), 20)

        route_data = optimize_delivery_route(
            city=city,
            request_ids=request_ids,
            origin_lat=origin_lat,
            origin_lng=origin_lng,
            max_stops=max_stops,
        )

        if not request.data.get("propose_dispatch"):
            return Response(route_data, status=status.HTTP_200_OK)

        rec_vol = route_data.get("recommended_volunteer")
        stops = route_data.get("ordered_stops") or []
        if not rec_vol or not stops:
            return Response(
                {"error": "No hay voluntario disponible o paradas georreferenciadas para despachar."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        stop_summary = " -> ".join(f"#{s['help_request_id']} {s['contact_name']} ({s['ciudad']})" for s in stops[:6])
        msg = (
            f"Se te propone realizar la ruta optimizada de {len(stops)} paradas ({route_data['total_distance_km']} km, "
            f"ahorro {route_data['savings_pct']}%): {stop_summary}."
        )
        proposal = _create_unique_proposal(
            AgentActionProposal.ActionType.SEND_NOTIFICATION,
            f"Despachar ruta ({len(stops)} paradas) con {rec_vol['full_name']}",
            msg,
            {
                "recipient_email": rec_vol["email"],
                "title": f"Ruta de entrega asignada ({len(stops)} paradas)",
                "message": msg,
                "notification_type": "task",
            },
            request.user,
            "route_optimizer_agent",
            ["recipient_email", "title"],
        )
        return Response({
            "success": True,
            "route": route_data,
            "proposals": [serialize_proposal(proposal)] if proposal else [],
        }, status=status.HTTP_201_CREATED)


class InventoryDeficitsAgentView(APIView):
    """
    Agente Detector de Déficit y Stock Estancado:
    - GET /api/agents/inventory/deficits/?stagnant_days=7
    - POST /api/agents/inventory/deficits/ -> ejecuta escáner proactivo o propone tarea de acopio HITL.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from .services.inventory_agents import detect_inventory_deficits_and_stagnation
        stagnant_days = min(max(int(request.query_params.get("stagnant_days", 7) or 7), 1), 60)
        return Response(
            detect_inventory_deficits_and_stagnation(stagnant_days=stagnant_days),
            status=status.HTTP_200_OK,
        )

    def post(self, request, *args, **kwargs):
        from .services.inventory_agents import run_inventory_agents_scan
        from .services.campaign_agents import _create_unique_proposal

        if request.data.get("mode") == "scan":
            return Response(run_inventory_agents_scan(), status=status.HTTP_200_OK)

        item_name = (request.data.get("item_name") or "").strip()
        if not item_name:
            return Response({"error": "Debes indicar item_name."}, status=status.HTTP_400_BAD_REQUEST)
        deficit_qty = int(request.data.get("deficit_quantity") or 1)
        city = (request.data.get("city") or "Centro de Acopio").strip()

        title = f"Campaña urgente de acopio: {item_name} (x{deficit_qty})"
        description = (
            f"El Agente Detector de Déficit detectó un faltante de {deficit_qty} unidad(es) de '{item_name}' "
            f"frente a solicitudes de ayuda abiertas. Convocar voluntarios para acopio y clasificación."
        )
        proposal = _create_unique_proposal(
            AgentActionProposal.ActionType.CREATE_TASK,
            f"Crear tarea de acopio para '{item_name}'",
            description,
            {
                "title": title,
                "description": description,
                "location": city,
                "max_volunteers": 5,
                "priority": "high",
                "points_reward": 20,
            },
            request.user,
            "inventory_deficit_agent",
            ["title"],
        )
        proposals = [serialize_proposal(proposal)] if proposal else []
        return Response({
            "success": True,
            "count": len(proposals),
            "proposals": proposals,
        }, status=status.HTTP_201_CREATED)


class InventoryArbitrationAgentView(APIView):
    """
    Árbitro Multi-Agente de Destino (aid_requests_agent vs campaigns_agent):
    - GET /api/agents/inventory/arbitrate/?limit=15
    - POST /api/agents/inventory/arbitrate/ -> crea propuesta HITL para el destino ganador.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from .services.inventory_agents import arbitrate_all_inventory
        limit = min(max(int(request.query_params.get("limit", 15) or 15), 1), 30)
        return Response(arbitrate_all_inventory(limit=limit), status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        from donations.models import Donation
        from campaigns.models import Campaign
        from aid_requests.models import HelpRequest
        from .services.inventory_agents import propose_inventory_distribution
        from .services.campaign_agents import _create_unique_proposal

        donation_id = request.data.get("donation_id")
        target_type = request.data.get("target_type")  # "help_request" | "campaign"
        target_id = request.data.get("target_id")
        reason = (request.data.get("reason") or "Decisión recomendada por el Árbitro Multi-Agente.").strip()

        if not donation_id or target_type not in ("help_request", "campaign") or not target_id:
            return Response(
                {"error": "Debes indicar donation_id, target_type ('help_request'|'campaign') y target_id."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        donation = Donation.objects.filter(id=donation_id).first()
        if not donation:
            return Response({"error": "Donación no encontrada."}, status=status.HTTP_404_NOT_FOUND)

        if target_type == "help_request":
            if not HelpRequest.objects.filter(id=target_id).exists():
                return Response({"error": "Solicitud de ayuda no encontrada."}, status=status.HTTP_404_NOT_FOUND)
            proposals = propose_inventory_distribution(
                donation_id=int(donation_id),
                help_request_id=int(target_id),
                user=request.user,
                reason=reason,
                mark_completed=bool(request.data.get("mark_completed", True)),
            )
        else:
            campaign = Campaign.objects.filter(id=target_id).first()
            if not campaign:
                return Response({"error": "Campaña no encontrada."}, status=status.HTTP_404_NOT_FOUND)
            p = _create_unique_proposal(
                AgentActionProposal.ActionType.LINK_DONATION_TO_CAMPAIGN,
                f"Vincular donación #{donation.id} a campaña '{campaign.title}'",
                reason,
                {"donation_id": donation.id, "campaign_id": campaign.id, "reason": reason},
                request.user,
                "inventory_arbitration_agent",
                ["donation_id"],
            )
            proposals = [serialize_proposal(p)] if p else []

        return Response({
            "success": True,
            "count": len(proposals),
            "proposals": proposals,
        }, status=status.HTTP_201_CREATED)


# ==============================================================================
# AGENTES ESPECIALIZADOS DEL MÓDULO /coordinator/help-requests
# ==============================================================================

class HelpRequestVerifiersAgentView(APIView):
    """
    Agente Despachador de Verificadores en Campo:
    - GET /api/agents/help-requests/<pk>/verifiers/ -> ranking de supervisores (ciudad, carga, tasa).
    - POST /api/agents/help-requests/<pk>/verifiers/ -> crea propuesta HITL de asignación.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, pk, *args, **kwargs):
        from aid_requests.models import HelpRequest
        from .services.help_request_agents import recommend_verifiers_for_request

        hr = HelpRequest.objects.filter(pk=pk).first()
        if not hr:
            return Response({"error": "Solicitud de ayuda no encontrada."}, status=status.HTTP_404_NOT_FOUND)
        limit = min(max(int(request.query_params.get("limit", 8) or 8), 1), 20)
        return Response(recommend_verifiers_for_request(hr, limit=limit), status=status.HTTP_200_OK)

    def post(self, request, pk, *args, **kwargs):
        from aid_requests.models import HelpRequest
        from .services.help_request_agents import propose_verifier_assignment

        hr = HelpRequest.objects.filter(pk=pk).first()
        if not hr:
            return Response({"error": "Solicitud de ayuda no encontrada."}, status=status.HTTP_404_NOT_FOUND)

        verifier_id = request.data.get("verifier_id")
        if not verifier_id or not User.objects.filter(pk=verifier_id).exists():
            return Response({"error": "Debes indicar un verifier_id válido."}, status=status.HTTP_400_BAD_REQUEST)

        reason = (request.data.get("reason") or "").strip()
        proposals = propose_verifier_assignment(hr.id, int(verifier_id), request.user, reason=reason)
        return Response({
            "success": True,
            "count": len(proposals),
            "proposals": proposals,
        }, status=status.HTTP_201_CREATED)


class HelpRequestRisksAgentView(APIView):
    """
    Agente Detector de Duplicados y Riesgos SLA en Solicitudes:
    - GET /api/agents/help-requests/risks/?days=30
    - POST /api/agents/help-requests/risks/ -> ejecuta escáner proactivo de alertas.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from .services.help_request_agents import detect_duplicate_or_risk_requests

        days = min(max(int(request.query_params.get("days", 30) or 30), 1), 180)
        limit = min(max(int(request.query_params.get("limit", 25) or 25), 1), 50)
        return Response(detect_duplicate_or_risk_requests(days=days, limit=limit), status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        from .services.help_request_agents import run_help_requests_agents_scan
        return Response(run_help_requests_agents_scan(), status=status.HTTP_200_OK)


class HelpRequestVerificationRouteAgentView(APIView):
    """
    Agente de Ruta de Verificación en Campo (VRP Nearest Neighbor + 2-opt):
    - GET /api/agents/help-requests/verification-route/?city=&origin_lat=&origin_lng=&max_stops=10
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def _parse_float(self, val):
        try:
            return float(val) if val not in (None, "") else None
        except (TypeError, ValueError):
            return None

    def get(self, request, *args, **kwargs):
        from .services.help_request_agents import optimize_verification_route

        city = (request.query_params.get("city") or "").strip() or None
        origin_lat = self._parse_float(request.query_params.get("origin_lat"))
        origin_lng = self._parse_float(request.query_params.get("origin_lng"))
        max_stops = min(max(int(request.query_params.get("max_stops", 10) or 10), 2), 25)
        return Response(
            optimize_verification_route(
                city=city,
                origin_lat=origin_lat,
                origin_lng=origin_lng,
                max_stops=max_stops,
            ),
            status=status.HTTP_200_OK,
        )


# ==============================================================================
# AGENTES ESPECIALIZADOS DEL MÓDULO /volunteer-requests
# ==============================================================================

class VolunteerIntakeRankingAgentView(APIView):
    """
    Agente Evaluador de Idoneidad y Screening de Voluntarios:
    - GET /api/agents/volunteers/intake-ranking/?status=open&limit=30
    - POST /api/agents/volunteers/intake-ranking/ -> propone aprobación HITL.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from .services.volunteer_intake_agents import rank_volunteer_applications

        status_filter = request.query_params.get("status", "open")
        limit = min(max(int(request.query_params.get("limit", 30) or 30), 1), 60)
        return Response(
            rank_volunteer_applications(status_filter=status_filter, limit=limit),
            status=status.HTTP_200_OK,
        )

    def post(self, request, *args, **kwargs):
        from volunteer.models import VolunteerApplication
        from .services.volunteer_intake_agents import propose_approve_volunteer

        application_id = request.data.get("application_id")
        if not application_id or not VolunteerApplication.objects.filter(pk=application_id).exists():
            return Response({"error": "Postulación de voluntariado no encontrada."}, status=status.HTTP_404_NOT_FOUND)

        reason = (request.data.get("reason") or "").strip()
        proposals = propose_approve_volunteer(int(application_id), request.user, reason=reason)
        return Response({
            "success": True,
            "count": len(proposals),
            "proposals": proposals,
        }, status=status.HTTP_201_CREATED)


class VolunteerIntakeRisksAgentView(APIView):
    """
    Agente Detector de Riesgos, Salud y SLA en Admisión de Voluntarios:
    - GET /api/agents/volunteers/intake-risks/?sla_hours=48
    - POST /api/agents/volunteers/intake-risks/ -> ejecuta escáner proactivo de alertas.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from .services.volunteer_intake_agents import detect_volunteer_intake_risks

        sla_hours = min(max(int(request.query_params.get("sla_hours", 48) or 48), 6), 360)
        return Response(detect_volunteer_intake_risks(sla_hours=sla_hours), status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        from .services.volunteer_intake_agents import run_volunteer_intake_agents_scan
        return Response(run_volunteer_intake_agents_scan(), status=status.HTTP_200_OK)


class VolunteerOnboardingAgentView(APIView):
    """
    Agente de Onboarding Inmediato:
    - GET /api/agents/volunteers/applications/<pk>/onboarding/?limit=5
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, pk, *args, **kwargs):
        from volunteer.models import VolunteerApplication
        from .services.volunteer_intake_agents import recommend_onboarding_for_application

        app = VolunteerApplication.objects.filter(pk=pk).first()
        if not app:
            return Response({"error": "Postulación no encontrada."}, status=status.HTTP_404_NOT_FOUND)
        limit = min(max(int(request.query_params.get("limit", 5) or 5), 1), 15)
        return Response(recommend_onboarding_for_application(app, limit=limit), status=status.HTTP_200_OK)


# ==============================================================================
# AGENTES ESPECIALIZADOS DEL MÓDULO /solicitudes
# ==============================================================================

class SolicitudesQueueAgentView(APIView):
    """
    Agente de Selección Óptima y Balanceo de Postulantes por Actividad:
    - GET /api/agents/solicitudes/queue/?activity_id=<id>
    - POST /api/agents/solicitudes/queue/ -> crea propuestas HITL de aprobación óptima.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from .services.activity_applicants_agents import analyze_activity_applicants_queue
        act_id = request.query_params.get("activity_id")
        activity_id = int(act_id) if act_id and str(act_id).isdigit() else None
        return Response(analyze_activity_applicants_queue(activity_id=activity_id), status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        from campaigns.models import ActivityVolunteer
        from .services.activity_applicants_agents import (
            analyze_activity_applicants_queue,
            propose_approve_activity_volunteer,
        )

        av_id = request.data.get("activity_volunteer_id")
        if av_id:
            if not ActivityVolunteer.objects.filter(pk=av_id).exists():
                return Response({"error": "Postulación a actividad no encontrada."}, status=status.HTTP_404_NOT_FOUND)
            reason = (request.data.get("reason") or "").strip()
            proposals = propose_approve_activity_volunteer(int(av_id), request.user, reason=reason)
        else:
            act_id = request.data.get("activity_id")
            queue_data = analyze_activity_applicants_queue(
                activity_id=int(act_id) if act_id and str(act_id).isdigit() else None
            )
            proposals = []
            for q in queue_data["queues"]:
                for rec_id in q["optimal_recommended_ids"]:
                    proposals.extend(
                        propose_approve_activity_volunteer(
                            rec_id,
                            request.user,
                            reason=f"Selección óptima para cubrir cupo en '{q['activity_title']}'.",
                        )
                    )

        return Response({
            "success": True,
            "count": len(proposals),
            "proposals": proposals,
        }, status=status.HTTP_201_CREATED)


class SolicitudesRisksAgentView(APIView):
    """
    Agente Detector de Riesgos, Conflictos Horarios y Cuellos de Botella en /solicitudes:
    - GET /api/agents/solicitudes/risks/?horizon_hours=72&stale_hours=48
    - POST /api/agents/solicitudes/risks/ -> ejecuta escáner proactivo.
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from .services.activity_applicants_agents import detect_activity_applicant_risks
        horizon = min(max(int(request.query_params.get("horizon_hours", 72) or 72), 12), 720)
        stale = min(max(int(request.query_params.get("stale_hours", 48) or 48), 6), 360)
        return Response(detect_activity_applicant_risks(horizon_hours=horizon, stale_hours=stale), status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        from .services.activity_applicants_agents import run_solicitudes_agents_scan
        return Response(run_solicitudes_agents_scan(), status=status.HTTP_200_OK)


class CollaboratorsRosterHealthAgentView(APIView):
    """
    Agente de Salud y Cobertura del Roster de Colaboradores:
    - GET  /api/agents/collaborators/roster-health/ -> análisis en tiempo real
    - POST /api/agents/collaborators/roster-health/ -> escaneo proactivo con alertas
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from .services.collaborators_agents import analyze_collaborators_roster
        return Response(analyze_collaborators_roster(), status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        from .services.collaborators_agents import run_collaborators_agents_scan
        return Response(run_collaborators_agents_scan(), status=status.HTTP_200_OK)


class CollaboratorMatchesAgentView(APIView):
    """
    Agente de Matchmaking por Colaborador:
    - GET /api/agents/collaborators/<pk>/matches/ -> tareas y actividades recomendadas
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, pk, *args, **kwargs):
        from django.contrib.auth import get_user_model
        from .services.collaborators_agents import match_collaborator_opportunities
        User = get_user_model()
        if not User.objects.filter(pk=pk).exists():
            return Response({"error": "Colaborador no encontrado."}, status=status.HTTP_404_NOT_FOUND)
        return Response(match_collaborator_opportunities(int(pk)), status=status.HTTP_200_OK)


class CoordinatorBriefingAgentView(APIView):
    """
    Agente Briefing de Coordinación en Campo:
    - GET  /api/agents/coordinator/briefing/?scope=mine|all
    - POST /api/agents/coordinator/briefing/ -> escaneo proactivo con alertas
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from .services.coordinator_agents import compute_coordinator_briefing
        scope = request.query_params.get("scope", "mine")
        return Response(compute_coordinator_briefing(request.user, scope=scope), status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        from .services.coordinator_agents import run_coordinator_briefing_scan
        scope = request.data.get("scope", "mine")
        return Response(run_coordinator_briefing_scan(request.user, scope=scope), status=status.HTTP_200_OK)


class TasksHealthAgentView(APIView):
    """
    Agente de Salud y Cobertura de Tareas:
    - GET  /api/agents/tasks/health/ -> diagnóstico en tiempo real
    - POST /api/agents/tasks/health/ -> escaneo proactivo con alertas
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from .services.tasks_agents import analyze_tasks_health
        return Response(analyze_tasks_health(), status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        from .services.tasks_agents import run_tasks_agents_scan
        return Response(run_tasks_agents_scan(), status=status.HTTP_200_OK)


class IncomingDonationsAuditAgentView(APIView):
    """
    Agente Auditor de Donaciones Entrantes (/Donation-Incoming):
    - GET  /api/agents/donations/incoming-audit/?stale_hours=48
    - POST /api/agents/donations/incoming-audit/ -> escaneo proactivo con alertas
    """
    permission_classes = [IsAuthenticated, HasAIAgentPermission]

    def get(self, request, *args, **kwargs):
        from .services.incoming_donations_agents import audit_incoming_donations
        stale = min(max(int(request.query_params.get("stale_hours", 48) or 48), 6), 360)
        return Response(audit_incoming_donations(stale_hours=stale), status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        from .services.incoming_donations_agents import run_incoming_donations_scan
        stale = min(max(int(request.data.get("stale_hours", 48) or 48), 6), 360)
        return Response(run_incoming_donations_scan(stale_hours=stale), status=status.HTTP_200_OK)

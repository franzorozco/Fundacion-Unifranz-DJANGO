from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from .models import AgentConversation, AgentMessage, DocumentKnowledge
import io
import pypdf
from .services.embeddings import EmbeddingsService

# Intentar importar el flujo de agentes de forma segura
try:
    from .graph.workflow import run_agents_workflow
    LANGGRAPH_AVAILABLE = True
except (ImportError, ModuleNotFoundError):
    LANGGRAPH_AVAILABLE = False

class AgentChatView(APIView):
    """
    Vista de API para conversar con el Supervisor de Agentes Inteligentes.
    Carga el historial de conversación desde la base de datos para mantener memoria de contexto.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        message = request.data.get('message', '').strip()
        session_id = request.data.get('session_id', None)

        if not message:
            return Response(
                {"error": "El mensaje no puede estar vacío."}, 
                status=status.HTTP_400_BAD_REQUEST
            )

        user = request.user
        conversation = None

        # 1. Recuperar o inicializar la conversación en la BD
        if session_id and str(session_id).isdigit():
            try:
                conversation = AgentConversation.objects.get(id=int(session_id), user=user)
            except AgentConversation.DoesNotExist:
                pass

        if not conversation:
            # Reutilizar última conversación del usuario de las últimas 24 horas, o crear una nueva
            conversation = AgentConversation.objects.filter(user=user).order_by('-updated_at').first()
            if not conversation:
                conversation = AgentConversation.objects.create(user=user, title="Conversación con Asistente")

        # 2. Cargar historial de chat estructurado
        recent_messages = conversation.messages.all().order_by('created_at')[:15]
        history_list = []
        for msg in recent_messages:
            history_list.append({
                "role": "user" if msg.sender == AgentMessage.Sender.USER else "assistant",
                "content": msg.text
            })

        # 3. Registrar el nuevo mensaje del usuario en la base de datos
        AgentMessage.objects.create(
            conversation=conversation,
            sender=AgentMessage.Sender.USER,
            text=message
        )

        if LANGGRAPH_AVAILABLE:
            # 4. Invocar el flujo multi-agente inyectando la memoria histórica
            response_data = run_agents_workflow(message, history=history_list, session_id=str(conversation.id))
        else:
            # Fallback mock si las dependencias de LangGraph fallaran
            response_data = {
                "respuesta": f"[MODO SIMULACIÓN] Recibí tu mensaje: '{message}'. Por favor instala 'langgraph'.",
                "canal": "general_agent",
                "meta": {
                    "confidence": 0.95,
                    "supervisor_reasoning": "Simulación activa por falta de dependencias.",
                    "charts": [],
                    "recommended_actions": []
                }
            }

        # 5. Persistir la respuesta final generada por el agente en la base de datos
        AgentMessage.objects.create(
            conversation=conversation,
            sender=AgentMessage.Sender.AGENT,
            text=response_data.get("respuesta", ""),
            canal=response_data.get("canal", "general_agent"),
            meta=response_data.get("meta", {})
        )

        # Actualizar título de la conversación de forma inteligente si es genérico
        if conversation.title == "Conversación con Asistente" and len(message) < 50:
            conversation.title = message
            conversation.save()
        elif conversation.title == "Conversación con Asistente" and len(message) >= 50:
            conversation.title = message[:47] + "..."
            conversation.save()

        # Inyectar el ID de conversación actual para que el frontend continúe la misma sesión
        response_data["session_id"] = conversation.id

        return Response(response_data, status=status.HTTP_200_OK)




class RecommenderView(APIView):
    """
    Vista de API para solicitar recomendaciones específicas de toma de decisiones,
    voluntarios calificados para tareas, o recursos para solicitudes de ayuda.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        user = request.user
        if not (
            user.is_superuser or
            user.has_perm("view_admin_dashboard") or
            user.has_perm("manage_tasks") or
            user.has_perm("manage_campaigns") or
            user.has_perm("manage_users")
        ):
            return Response(
                {"error": "No tienes los permisos necesarios para ver recomendaciones."}, 
                status=status.HTTP_403_FORBIDDEN
            )
        recommendation_type = request.data.get('recommendation_type', '')  # volunteers, donations, tasks, decisions
        target_id = request.data.get('target_id', None)

        if not recommendation_type:
            return Response(
                {"error": "Debe especificar 'recommendation_type'."}, 
                status=status.HTTP_400_BAD_REQUEST
            )

        # Mock de recomendaciones según el tipo solicitado
        recommendations = []
        
        if recommendation_type == "volunteers":
            recommendations = [
                {
                    "username": "juan.perez",
                    "name": "Juan Pérez",
                    "match_score": 0.92,
                    "reason": "Estudiante de educación, con experiencia en 3 talleres de apoyo escolar y vive cerca del lugar de la tarea."
                },
                {
                    "username": "maria.gomez",
                    "name": "María Gómez",
                    "match_score": 0.85,
                    "reason": "Tiene habilidades de liderazgo pedagógico y disponibilidad en el horario de la tarde."
                }
            ]
        elif recommendation_type == "donations":
            recommendations = [
                {
                    "donation_id": 105,
                    "resource_name": "Lote de 20 abrigos de lana",
                    "donor_name": "Empresa Textil La Paz",
                    "reason": "El recurso coincide directamente con la necesidad de abrigo solicitada en la ayuda."
                }
            ]
        elif recommendation_type == "tasks":
            recommendations = [
                {
                    "task_id": 42,
                    "title": "Taller de Lectura los Sábados",
                    "urgency": "Alta",
                    "reason": "Recomendada porque coincide con tus habilidades de 'Enseñanza' y disponibilidad de fin de semana."
                }
            ]
        elif recommendation_type == "decisions":
            recommendations = [
                {
                    "suggestion": "Priorizar la Campaña de Invierno en El Alto",
                    "priority": "Crítica",
                    "reason": "El número de solicitudes de abrigo pendientes subió un 45% en las últimas dos semanas mientras la recaudación disminuyó."
                }
            ]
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


from rest_framework.permissions import BasePermission

class HasAdminDashboardPermission(BasePermission):
    def has_permission(self, request, view):
        return request.user and request.user.is_authenticated and (
            request.user.is_superuser or request.user.has_perm("view_admin_dashboard")
        )

class KnowledgeManagementView(APIView):
    """
    Vista de API para listar, cargar (RAG PDF/TXT) y eliminar documentos de conocimiento.
    """
    permission_classes = [IsAuthenticated, HasAdminDashboardPermission]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request, *args, **kwargs):
        """
        Retorna la lista de fragmentos de conocimiento indexados.
        """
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
        """
        Carga un documento (PDF/TXT) o guarda un fragmento de conocimiento ingresado manualmente.
        """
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
                else:  # .pdf
                    pdf_file = io.BytesIO(file_obj.read())
                    reader = pypdf.PdfReader(pdf_file)
                    text_parts = []
                    for page in reader.pages:
                        page_text = page.extract_text()
                        if page_text:
                            text_parts.append(page_text)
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
                    emb_str = ",".join(map(str, emb_vector)) if emb_vector else ""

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
                emb_str = ",".join(map(str, emb_vector)) if emb_vector else ""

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
        """
        Elimina un registro de conocimiento específico.
        """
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

from .copilot import CopilotAgent

class CopilotView(APIView):
    """
    Vista de API para generar contenido con el Copilot.
    """
    permission_classes = [IsAuthenticated]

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

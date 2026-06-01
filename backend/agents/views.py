from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from .models import AgentConversation, AgentMessage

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
    # permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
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

import json
import re
from ..services.llm_client import LLMClientWrapper
from ..services import db_tools
from ..services.embeddings import EmbeddingsService
from ..prompts.supervisor import SUPERVISOR_SYSTEM_PROMPT
from ..prompts import specialists
from .state import AgentGraphState

# Instanciar cliente unificado de LLM
llm_client = LLMClientWrapper()

def _extract_id_from_message(message: str) -> int:
    """
    Busca el primer número entero en el mensaje para identificar IDs de tareas o solicitudes.
    """
    match = re.search(r'\b\d+\b', message)
    if match:
        return int(match.group(0))
    return None


def supervisor_node(state: AgentGraphState):
    """
    Nodo Supervisor. Analiza el mensaje y decide el especialista correspondiente.
    """
    message = state.get("message", "")
    history = state.get("history", [])
    
    try:
        response = llm_client.invoke(SUPERVISOR_SYSTEM_PROMPT, f"Consulta del usuario: {message}", history=history, temperature=0.1)
        cleaned_response = response.strip().replace("```json", "").replace("```", "").strip()
        data = json.loads(cleaned_response)
        
        next_specialist = data.get("specialist", "general_agent")
        reasoning = data.get("reasoning", "Clasificado por el supervisor.")
    except Exception:
        next_specialist = "general_agent"
        reasoning = "Fallo en el parseo del supervisor. Se redirigió al agente general."

    return {
        "next_specialist": next_specialist,
        "supervisor_reasoning": reasoning
    }


def donations_agent_node(state: AgentGraphState):
    """
    Agente Especialista en Donaciones.
    Consulta el resumen de donaciones y las políticas de donación (RAG).
    Responde mediante el LLM de forma estructurada.
    """
    message = state.get("message", "")
    reasoning = state.get("supervisor_reasoning", "")
    
    # 1. Obtener datos de la base de datos
    db_context = db_tools.get_donations_summary()
    history = state.get("history", [])
    
    # 2. Realizar búsqueda RAG
    rag_service = EmbeddingsService()
    doc_context = rag_service.search_knowledge(message, limit=1)
    
    # 3. Formular prompt
    system_prompt = specialists.DONATIONS_AGENT_PROMPT + "\n\nResponde estrictamente en formato JSON."
    user_prompt = f"""
    Consulta del usuario actual: "{message}"
    
    [REGLA DE CONTEXTO]: Responde ÚNICAMENTE a la consulta del usuario actual. No vuelvas a responder a preguntas de mensajes anteriores en el historial de chat ni menciones que no puedes acceder a ellas a menos que el usuario lo solicite directamente en su mensaje actual.
    
    [DATOS REALES DE LA BASE DE DATOS]:
    {db_context}
    
    [POLÍTICAS E INFORMACIÓN INSTITUCIONAL DE DONACIONES]:
    {doc_context}
    
    Genera un informe analítico detallado y responde en formato JSON con la siguiente estructura exacta:
    {{
      "respuesta": "Tu respuesta redactada basándote en los datos reales y políticas institucionales suministrados. Menciona números de donación, montos y lineamientos específicos.",
      "charts": [
        {{
          "type": "bar | line | doughnut",
          "title": "Título descriptivo del gráfico",
          "labels": ["Categoría A", "Categoría B"],
          "series": [100, 200]
        }}
      ],
      "recommended_actions": [
        {{
          "label": "Texto del botón de acción",
          "action_route": "/admin/donations"
        }}
      ]
    }}
    """
    
    try:
        response = llm_client.invoke(system_prompt, user_prompt, history=history, temperature=0.15)
        cleaned_response = response.strip().replace("```json", "").replace("```", "").strip()
        data = json.loads(cleaned_response)
        
        respuesta = data.get("respuesta", response)
        charts = data.get("charts", [])
        actions = data.get("recommended_actions", [])
    except Exception:
        respuesta = response
        charts = []
        actions = []
        
    return {
        "final_response": {
            "respuesta": respuesta,
            "canal": "donations_agent",
            "meta": {
                "confidence": 0.95,
                "supervisor_reasoning": reasoning,
                "charts": charts,
                "recommended_actions": actions
            }
        }
    }


def volunteer_agent_node(state: AgentGraphState):
    """
    Agente Especialista en Voluntarios.
    Soporta búsqueda de habilidades, matching para tareas con ID y consulta de políticas de voluntariado (RAG).
    """
    message = state.get("message", "")
    reasoning = state.get("supervisor_reasoning", "")
    
    # 1. Determinar si se solicita coincidencia para una tarea específica
    task_id = _extract_id_from_message(message)
    history = state.get("history", [])
    if task_id and ("tarea" in message.lower() or "task" in message.lower() or "recomienda" in message.lower()):
        db_context = db_tools.find_matching_volunteers_for_task(task_id)
        default_route = f"/admin/tasks/{task_id}/assign"
        action_label = "Asignar voluntarios seleccionados"
    else:
        db_context = db_tools.get_volunteers_summary()
        default_route = "/admin/volunteers"
        action_label = "Ver lista de voluntarios"
        
    # 2. Realizar búsqueda RAG de políticas
    rag_service = EmbeddingsService()
    doc_context = rag_service.search_knowledge(message, limit=1)

    # 3. Formular prompt
    system_prompt = specialists.VOLUNTEER_AGENT_PROMPT + "\n\nResponde estrictamente en formato JSON."
    user_prompt = f"""
    Consulta del usuario actual: "{message}"
    
    [REGLA DE CONTEXTO]: Responde ÚNICAMENTE a la consulta del usuario actual. No vuelvas a responder a preguntas de mensajes anteriores en el historial de chat ni menciones que no puedes acceder a ellas a menos que el usuario lo solicite directamente en su mensaje actual.
    
    [DATOS REALES DE LA BASE DE DATOS]:
    {db_context}
    
    [POLÍTICAS E INFORMACIÓN INSTITUCIONAL DE VOLUNTARIADO]:
    {doc_context}
    
    Analiza y responde en formato JSON con la siguiente estructura exacta:
    {{
      "respuesta": "Tu respuesta redactada basándote en los datos reales y las políticas. Si te preguntan por lineamientos éticos o mínimo de horas, responde con base en las políticas de la fundación. Si es recomendación de voluntarios para una tarea, lista a los candidatos y explica detalladamente por qué califican.",
      "charts": [],
      "recommended_actions": [
        {{
          "label": "{action_label}",
          "action_route": "{default_route}"
        }}
      ]
    }}
    """
    
    try:
        response = llm_client.invoke(system_prompt, user_prompt, history=history, temperature=0.18)
        cleaned_response = response.strip().replace("```json", "").replace("```", "").strip()
        data = json.loads(cleaned_response)
        
        respuesta = data.get("respuesta", response)
        charts = data.get("charts", [])
        actions = data.get("recommended_actions", [])
    except Exception:
        respuesta = response
        charts = []
        actions = []
        
    return {
        "final_response": {
            "respuesta": respuesta,
            "canal": "volunteer_agent",
            "meta": {
                "confidence": 0.95,
                "supervisor_reasoning": reasoning,
                "charts": charts,
                "recommended_actions": actions
            }
        }
    }


def campaigns_agent_node(state: AgentGraphState):
    """
    Agente Especialista en Campañas.
    """
    message = state.get("message", "")
    reasoning = state.get("supervisor_reasoning", "")
    
    # 1. Obtener datos transaccionales
    db_context = db_tools.get_campaigns_summary()
    history = state.get("history", [])
    
    # 2. Realizar búsqueda RAG
    rag_service = EmbeddingsService()
    doc_context = rag_service.search_knowledge(message, limit=1)

    # 3. Formular prompt
    system_prompt = specialists.CAMPAIGNS_AGENT_PROMPT + "\n\nResponde estrictamente en formato JSON."
    user_prompt = f"""
    Consulta del usuario actual: "{message}"
    
    [REGLA DE CONTEXTO]: Responde ÚNICAMENTE a la consulta del usuario actual. No vuelvas a responder a preguntas de mensajes anteriores en el historial de chat ni menciones que no puedes acceder a ellas a menos que el usuario lo solicite directamente en su mensaje actual.
    
    [DATOS REALES DE LA BASE DE DATOS]:
    {db_context}
    
    [POLÍTICAS E INFORMACIÓN INSTITUCIONAL DE CAMPAÑAS]:
    {doc_context}
    
    Analiza el progreso de las campañas y responde en formato JSON con la siguiente estructura exacta:
    {{
      "respuesta": "Tu análisis de campañas basado en los datos reales y políticas institucionales suministrados. Indica metas y porcentajes de recaudación de forma precisa.",
      "charts": [
        {{
          "type": "doughnut | bar",
          "title": "Avance de Recaudación de Campañas",
          "labels": ["Nombre Campaña 1", "Nombre Campaña 2"],
          "series": [80, 50]
        }}
      ],
      "recommended_actions": [
        {{
          "label": "Ver campañas del panel",
          "action_route": "/admin/campaigns"
        }}
      ]
    }}
    """
    
    try:
        response = llm_client.invoke(system_prompt, user_prompt, history=history, temperature=0.15)
        cleaned_response = response.strip().replace("```json", "").replace("```", "").strip()
        data = json.loads(cleaned_response)
        
        respuesta = data.get("respuesta", response)
        charts = data.get("charts", [])
        actions = data.get("recommended_actions", [])
    except Exception:
        respuesta = response
        charts = []
        actions = []
        
    return {
        "final_response": {
            "respuesta": respuesta,
            "canal": "campaigns_agent",
            "meta": {
                "confidence": 0.95,
                "supervisor_reasoning": reasoning,
                "charts": charts,
                "recommended_actions": actions
            }
        }
    }


def aid_requests_agent_node(state: AgentGraphState):
    """
    Agente Especialista en Solicitudes de Ayuda.
    Soporta análisis general, matching de recursos y verificación de políticas de aprobación (RAG).
    """
    message = state.get("message", "")
    reasoning = state.get("supervisor_reasoning", "")
    
    # 1. Determinar si se solicita emparejamiento para una solicitud de ayuda específica
    request_id = _extract_id_from_message(message)
    history = state.get("history", [])
    if request_id and ("solicitud" in message.lower() or "ayuda" in message.lower() or "recomienda" in message.lower()):
        db_context = db_tools.match_resources_for_help_request(request_id)
        default_route = f"/admin/help-requests/{request_id}/match"
        action_label = "Asignar donaciones a solicitud"
    else:
        db_context = db_tools.get_help_requests_summary()
        default_route = "/admin/help-requests"
        action_label = "Ver solicitudes de ayuda"
        
    # 2. Realizar búsqueda RAG de políticas
    rag_service = EmbeddingsService()
    doc_context = rag_service.search_knowledge(message, limit=1)

    # 3. Formular prompt
    system_prompt = specialists.AID_REQUESTS_AGENT_PROMPT + "\n\nResponde estrictamente en formato JSON."
    user_prompt = f"""
    Consulta del usuario actual: "{message}"
    
    [REGLA DE CONTEXTO]: Responde ÚNICAMENTE a la consulta del usuario actual. No vuelvas a responder a preguntas de mensajes anteriores en el historial de chat ni menciones que no puedes acceder a ellas a menos que el usuario lo solicite directamente en su mensaje actual.
    
    [DATOS REALES DE LA BASE DE DATOS]:
    {db_context}
    
    [POLÍTICAS E INFORMACIÓN INSTITUCIONAL DE SOLICITUDES]:
    {doc_context}
    
    Responde en formato JSON con la siguiente estructura exacta:
    {{
      "respuesta": "Tu respuesta redactada basándote en los datos reales y en los manuales de ayuda proporcionados. Si preguntan sobre políticas de verificación o plazos de aprobación, fundamenta tu respuesta en la información de políticas.",
      "charts": [],
      "recommended_actions": [
        {{
          "label": "{action_label}",
          "action_route": "{default_route}"
        }}
      ]
    }}
    """
    
    try:
        response = llm_client.invoke(system_prompt, user_prompt, history=history, temperature=0.12)
        cleaned_response = response.strip().replace("```json", "").replace("```", "").strip()
        data = json.loads(cleaned_response)
        
        respuesta = data.get("respuesta", response)
        charts = data.get("charts", [])
        actions = data.get("recommended_actions", [])
    except Exception:
        respuesta = response
        charts = []
        actions = []
        
    return {
        "final_response": {
            "respuesta": respuesta,
            "canal": "aid_requests_agent",
            "meta": {
                "confidence": 0.95,
                "supervisor_reasoning": reasoning,
                "charts": charts,
                "recommended_actions": actions
            }
        }
    }


def general_agent_node(state: AgentGraphState):
    """
    Agente General / Fallback con capacidades de RAG (búsqueda de conocimiento vectorial).
    """
    message = state.get("message", "")
    reasoning = state.get("supervisor_reasoning", "")

    # 1. Realizar búsqueda RAG
    rag_service = EmbeddingsService()
    doc_context = rag_service.search_knowledge(message, limit=2)
    history = state.get("history", [])

    # 2. Formular el prompt para el LLM general con el contexto de las políticas
    system_prompt = specialists.GENERAL_AGENT_PROMPT
    user_prompt = f"""
    Consulta del usuario actual: "{message}"
    
    [REGLA DE CONTEXTO]: Responde ÚNICAMENTE a la consulta del usuario actual. No vuelvas a responder a preguntas de mensajes anteriores en el historial de chat ni menciones que no puedes acceder a ellas a menos que el usuario lo solicite directamente en su mensaje actual.
    
    [POLÍTICAS E INFORMACIÓN INSTITUCIONAL DE LA FUNDACIÓN]:
    {doc_context}
    
    Responde a la consulta del usuario utilizando la información institucional proporcionada si es relevante. 
    1. Sé MUY breve, conciso y directo (máximo 2 párrafos cortos).
    2. NO uses caracteres de formato Markdown (como asteriscos *, barras /, almohadillas #, etc.). Escribe en texto completamente plano y limpio.
    3. Si el usuario te saluda o hace preguntas no institucionales, responde educadamente y de forma muy rápida.
    
    Si sugieres acciones (`recommended_actions`), utiliza SOLAMENTE rutas válidas de esta lista:
    - "/dashboard" (Panel principal)
    - "/coordinator-dashboard" (Panel de coordinador)
    - "/inventario-donaciones" o "/incoming-donations" (Donaciones)
    - "/explore-campaigns" o "/campaigns" (Campañas)
    - "/tasks" o "/explore-tasks" o "/my-active-tasks" (Tareas)
    - "/volunteers" (Voluntarios)
    - "/request-help" o "/requests-verification" (Solicitudes de ayuda)
    - "/my-activity" o "/profile" (Perfil)
    """

    # Responder usando el LLM general
    response_text = llm_client.invoke(
        system_prompt, 
        user_prompt, 
        history=history,
        temperature=0.4
    )

    return {
        "final_response": {
            "respuesta": response_text,
            "canal": "general_agent",
            "meta": {
                "confidence": 0.95,
                "supervisor_reasoning": reasoning,
                "charts": [],
                "recommended_actions": [
                    {"label": "Ir al dashboard", "action_route": "/admin/dashboard"}
                ]
            }
        }
    }

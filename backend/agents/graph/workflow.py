from langgraph.graph import StateGraph, END
from .state import AgentGraphState
from .nodes import (
    supervisor_node,
    donations_agent_node,
    volunteer_agent_node,
    campaigns_agent_node,
    aid_requests_agent_node,
    general_agent_node
)

def route_to_specialist(state: AgentGraphState) -> str:
    """
    Función de arista condicional para decidir hacia qué especialista enrutar
    según el veredicto del nodo supervisor.
    """
    next_specialist = state.get("next_specialist", "general_agent")
    
    # Validar que el especialista esté entre los nodos registrados
    valid_specialists = [
        "donations_agent",
        "volunteer_agent",
        "campaigns_agent",
        "aid_requests_agent",
        "general_agent"
    ]
    
    if next_specialist in valid_specialists:
        return next_specialist
    return "general_agent"

# 1. Crear el grafo basado en el estado
workflow = StateGraph(AgentGraphState)

# 2. Agregar los Nodos
workflow.add_node("supervisor", supervisor_node)
workflow.add_node("donations_agent", donations_agent_node)
workflow.add_node("volunteer_agent", volunteer_agent_node)
workflow.add_node("campaigns_agent", campaigns_agent_node)
workflow.add_node("aid_requests_agent", aid_requests_agent_node)
workflow.add_node("general_agent", general_agent_node)

# 3. Establecer el Punto de Entrada
workflow.set_entry_point("supervisor")

# 4. Configurar las Aristas Condicionales (Router)
workflow.add_conditional_edges(
    "supervisor",
    route_to_specialist,
    {
        "donations_agent": "donations_agent",
        "volunteer_agent": "volunteer_agent",
        "campaigns_agent": "campaigns_agent",
        "aid_requests_agent": "aid_requests_agent",
        "general_agent": "general_agent"
    }
)

# 5. Conectar todos los especialistas con el nodo de finalización
workflow.add_edge("donations_agent", END)
workflow.add_edge("volunteer_agent", END)
workflow.add_edge("campaigns_agent", END)
workflow.add_edge("aid_requests_agent", END)
workflow.add_edge("general_agent", END)

# 6. Compilar el flujo de trabajo
app = workflow.compile()

def run_agents_workflow(message: str, history: list = None, session_id: str = "default") -> dict:
    """
    Función helper para invocar el flujo completo desde las vistas de Django,
    cargando la lista de mensajes previos (historial) en el estado.
    """
    initial_state = {
        "message": message,
        "session_id": session_id,
        "history": history or [],
        "next_specialist": "",
        "supervisor_reasoning": "",
        "final_response": {}
    }
    
    # Ejecutar el grafo de forma sincrónica
    try:
        final_state = app.invoke(initial_state)
        return final_state.get("final_response", {})
    except Exception as e:
        # Fallback de error
        return {
            "respuesta": f"Lo siento, ocurrió un error interno al ejecutar el flujo de agentes: {str(e)}",
            "canal": "general_agent",
            "meta": {
                "confidence": 0.0,
                "supervisor_reasoning": f"Excepción capturada: {str(e)}",
                "recommended_actions": []
            }
        }

from typing import TypedDict, List, Dict, Any, Annotated
from langgraph.graph.message import add_messages


class SubAgentState(TypedDict):
    """
    Estado interno del bucle ReAct de cada Sub-Agente Especialista.
    """
    messages: Annotated[list, add_messages]
    iterations: int
    tools_used: List[str]
    provider_used: str


class HierarchicalAgentState(TypedDict):
    """
    Estado compartido del Grafo Jerárquico Multi-Agente:
    Supervisor Planificador -> Sub-Agentes ReAct (1..N) -> Sintetizador/Crítico.
    """
    message: str
    session_id: str
    history: List[Dict[str, Any]]
    conversation_summary: str
    user_context: str

    # Planificación del Supervisor
    supervisor_reasoning: str
    plan: List[Dict[str, str]]
    current_step_index: int

    # Hallazgos acumulados de los sub-agentes para colaboración multi-dominio
    agent_reports: List[Dict[str, Any]]

    # Respuesta final estructurada para el frontend
    final_response: Dict[str, Any]


# Alias de compatibilidad
AgentGraphState = HierarchicalAgentState

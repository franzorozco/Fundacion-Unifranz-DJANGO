from typing import TypedDict, List, Dict, Any

class AgentGraphState(TypedDict):
    """
    Definición del estado global compartido a lo largo de todos los nodos del grafo.
    """
    # Mensaje de entrada del usuario
    message: str
    
    # Identificador de la conversación (para persistir memoria)
    session_id: str
    
    # Historial acumulado en la sesión
    history: List[Dict[str, Any]]
    
    # Especialista elegido por el supervisor (ej. 'donations_agent')
    next_specialist: str
    
    # Razonamiento del supervisor
    supervisor_reasoning: str
    
    # Respuesta final estructurada que se entregará al usuario
    final_response: Dict[str, Any]

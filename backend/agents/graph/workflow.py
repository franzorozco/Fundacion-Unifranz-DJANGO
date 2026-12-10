"""
Grafo Multi-Agente Jerárquico Real en LangGraph (Arquitectura MAS v4):
Supervisor Planificador -> Sub-Agentes ReAct (en secuencia colaborativa) -> Sintetizador -> END.
Cada sub-agente tiene su propio sub-grafo ReAct y herramientas aisladas de su dominio.
"""
import time
import logging
from langgraph.graph import StateGraph, END

from .state import HierarchicalAgentState
from .nodes import (
    VALID_SPECIALISTS,
    make_supervisor_planner_node,
    make_specialist_node,
    make_synthesizer_node,
)
from .subagents import stream_specialist_subgraph
from ..prompts.specialists import SPECIALIST_PROMPTS
from ..services.llm_client import LLMClientWrapper
from ..services.agent_tools import build_tools_by_domain
from ..models import AgentExecutionTrace

logger = logging.getLogger(__name__)


def route_next_step(state: HierarchicalAgentState) -> str:
    """
    Arista condicional jerárquica:
    Despacha el siguiente sub-agente del plan del Supervisor o envía al Sintetizador
    cuando todos los pasos han terminado.
    """
    plan = state.get("plan", [])
    idx = state.get("current_step_index", 0)

    if idx < len(plan):
        target = plan[idx].get("agent", "general_agent")
        return target if target in VALID_SPECIALISTS else "general_agent"

    return "synthesizer"


def build_hierarchical_graph(
    user=None,
    conversation=None,
    created_proposals_collector: list = None,
    start_time: float = None,
    citations_collector: list = None,
):
    """
    Compila el grafo jerárquico con herramientas filtradas por dominio y permisos RBAC.
    """
    if created_proposals_collector is None:
        created_proposals_collector = []
    if citations_collector is None:
        citations_collector = []
    if start_time is None:
        start_time = time.perf_counter()

    llm_wrapper = LLMClientWrapper()
    tools_by_domain = build_tools_by_domain(
        user=user,
        conversation=conversation,
        created_proposals_collector=created_proposals_collector,
        citations_collector=citations_collector,
    )

    workflow = StateGraph(HierarchicalAgentState)
    workflow.add_node("supervisor_planner", make_supervisor_planner_node(llm_wrapper))

    for agent_name in VALID_SPECIALISTS:
        workflow.add_node(
            agent_name,
            make_specialist_node(
                agent_name=agent_name,
                domain_tools=tools_by_domain.get(agent_name, []),
                llm_wrapper=llm_wrapper,
            ),
        )

    workflow.add_node(
        "synthesizer",
        make_synthesizer_node(
            llm_wrapper=llm_wrapper,
            created_proposals_collector=created_proposals_collector,
            start_time=start_time,
            citations_collector=citations_collector,
        ),
    )

    workflow.set_entry_point("supervisor_planner")

    routing_map = {name: name for name in VALID_SPECIALISTS}
    routing_map["synthesizer"] = "synthesizer"

    workflow.add_conditional_edges("supervisor_planner", route_next_step, routing_map)
    for agent_name in VALID_SPECIALISTS:
        workflow.add_conditional_edges(agent_name, route_next_step, routing_map)

    workflow.add_edge("synthesizer", END)
    return workflow.compile()


def _save_execution_trace(
    *,
    conversation=None,
    user=None,
    message: str,
    response_data: dict,
    success: bool = True,
    error_message: str = "",
):
    try:
        meta = response_data.get("meta", {}) if isinstance(response_data, dict) else {}
        AgentExecutionTrace.objects.create(
            conversation=conversation,
            user=user if (user and getattr(user, "is_authenticated", False)) else None,
            user_message=message,
            architecture=meta.get("agent_architecture", "hierarchical_mas_v4"),
            supervisor_reasoning=meta.get("supervisor_reasoning", ""),
            supervisor_plan=meta.get("supervisor_plan", []),
            agents_involved=meta.get("agents_involved", []),
            tools_used=meta.get("tools_used", []),
            specialist_traces=meta.get("specialist_traces", []),
            total_latency_ms=int(meta.get("total_latency_ms", 0) or 0),
            success=success,
            error_message=error_message,
        )
    except Exception as e:
        logger.warning("[MAS] No se pudo persistir AgentExecutionTrace: %s", e)


def run_agents_workflow(
    message: str,
    history: list = None,
    session_id: str = "default",
    user=None,
    conversation=None,
    conversation_summary: str = "",
) -> dict:
    """
    Punto de entrada principal invocado desde AgentChatView.
    """
    start_time = time.perf_counter()
    created_proposals = []
    citations = []

    if not conversation_summary and conversation is not None:
        conversation_summary = getattr(conversation, "summary", "") or ""

    user_context = ""
    if user and getattr(user, "is_authenticated", False):
        role_name = user.role.name if getattr(user, "role", None) else ("Superadmin" if user.is_superuser else "Usuario")
        user_context = f"[CONTEXTO DEL USUARIO ACTUAL]: Email={user.email}, Rol={role_name}."

    initial_state: HierarchicalAgentState = {
        "message": message,
        "session_id": str(session_id),
        "history": history or [],
        "conversation_summary": conversation_summary,
        "user_context": user_context,
        "supervisor_reasoning": "",
        "plan": [],
        "current_step_index": 0,
        "agent_reports": [],
        "final_response": {},
    }

    try:
        app = build_hierarchical_graph(
            user=user,
            conversation=conversation,
            created_proposals_collector=created_proposals,
            start_time=start_time,
            citations_collector=citations,
        )
        final_state = app.invoke(initial_state)
        final_response = final_state.get("final_response", {})

        _save_execution_trace(
            conversation=conversation,
            user=user,
            message=message,
            response_data=final_response,
            success=True,
        )
        return final_response
    except Exception as e:
        total_ms = int((time.perf_counter() - start_time) * 1000)
        fallback = {
            "respuesta": f"Lo siento, ocurrió un error interno al ejecutar el sistema multi-agente: {str(e)}",
            "canal": "general_agent",
            "meta": {
                "confidence": 0.0,
                "agent_architecture": "hierarchical_mas_v4",
                "agents_involved": [],
                "specialist_traces": [],
                "tools_used": [],
                "total_latency_ms": total_ms,
                "charts": [],
                "recommended_actions": [{"label": "Ir al dashboard", "action_route": "/dashboard"}],
                "pending_actions": created_proposals,
            },
        }
        _save_execution_trace(
            conversation=conversation,
            user=user,
            message=message,
            response_data=fallback,
            success=False,
            error_message=str(e),
        )
        return fallback


def stream_agents_workflow(
    message: str,
    history: list = None,
    session_id: str = "default",
    user=None,
    conversation=None,
    conversation_summary: str = "",
):
    """
    Generador en tiempo real (SSE) del Sistema Multi-Agente Jerárquico.
    Emite tuplas (event_type, payload) en el mismo hilo de Django conforme avanza:
    status -> plan -> agent_start -> tool_start/tool_end -> agent_end -> status -> final.
    """
    start_time = time.perf_counter()
    created_proposals = []
    citations = []

    if not conversation_summary and conversation is not None:
        conversation_summary = getattr(conversation, "summary", "") or ""

    user_context = ""
    if user and getattr(user, "is_authenticated", False):
        role_name = user.role.name if getattr(user, "role", None) else ("Superadmin" if user.is_superuser else "Usuario")
        user_context = f"[CONTEXTO DEL USUARIO ACTUAL]: Email={user.email}, Rol={role_name}."

    state: HierarchicalAgentState = {
        "message": message,
        "session_id": str(session_id),
        "history": history or [],
        "conversation_summary": conversation_summary,
        "user_context": user_context,
        "supervisor_reasoning": "",
        "plan": [],
        "current_step_index": 0,
        "agent_reports": [],
        "final_response": {},
    }

    try:
        llm_wrapper = LLMClientWrapper()
        tools_by_domain = build_tools_by_domain(
            user=user,
            conversation=conversation,
            created_proposals_collector=created_proposals,
            citations_collector=citations,
        )

        # 1. Supervisor Planificador
        yield ("status", {
            "stage": "supervisor",
            "message": "Supervisor analizando tu consulta y diseñando el plan...",
        })
        supervisor_node = make_supervisor_planner_node(llm_wrapper)
        sup_update = supervisor_node(state)
        state.update(sup_update)

        yield ("plan", {
            "reasoning": state["supervisor_reasoning"],
            "plan": state["plan"],
            "agents": [step.get("agent") for step in state["plan"]],
        })

        # 2. Ejecución en streaming de cada Sub-Agente ReAct del plan
        total_steps = len(state["plan"])
        for idx, step in enumerate(state["plan"]):
            agent_name = step.get("agent", "general_agent")
            if agent_name not in VALID_SPECIALISTS:
                agent_name = "general_agent"
            step_task = step.get("task", message)

            yield ("agent_start", {
                "agent": agent_name,
                "task": step_task,
                "step": idx + 1,
                "total_steps": total_steps,
            })

            report = None
            for ev_type, ev_data in stream_specialist_subgraph(
                agent_name=agent_name,
                task=step_task,
                original_message=message,
                history=state["history"],
                user_context=user_context,
                prior_reports=state["agent_reports"],
                system_prompt=SPECIALIST_PROMPTS[agent_name],
                tools=tools_by_domain.get(agent_name, []),
                llm_wrapper=llm_wrapper,
                conversation_summary=conversation_summary,
            ):
                if ev_type == "_report":
                    report = ev_data
                else:
                    yield (ev_type, ev_data)

            if report:
                state["agent_reports"].append(report)
                state["current_step_index"] = idx + 1
                yield ("agent_end", {
                    "agent": agent_name,
                    "tools_used": report.get("tools_used", []),
                    "reasoning_steps": report.get("reasoning_steps", 1),
                    "duration_ms": report.get("duration_ms", 0),
                })

        # 3. Sintetizador / Crítico
        yield ("status", {
            "stage": "synthesizer",
            "message": "Sintetizador integrando hallazgos y validando datos...",
        })
        synthesizer_node = make_synthesizer_node(
            llm_wrapper,
            created_proposals,
            start_time,
            citations_collector=citations,
        )
        synth_update = synthesizer_node(state)
        final_response = synth_update.get("final_response", {})

        _save_execution_trace(
            conversation=conversation,
            user=user,
            message=message,
            response_data=final_response,
            success=True,
        )
        yield ("final", final_response)

    except Exception as e:
        total_ms = int((time.perf_counter() - start_time) * 1000)
        fallback = {
            "respuesta": f"Lo siento, ocurrió un error interno al ejecutar el sistema multi-agente: {str(e)}",
            "canal": "general_agent",
            "meta": {
                "confidence": 0.0,
                "agent_architecture": "hierarchical_mas_v4",
                "agents_involved": [],
                "specialist_traces": [],
                "tools_used": [],
                "total_latency_ms": total_ms,
                "charts": [],
                "recommended_actions": [{"label": "Ir al dashboard", "action_route": "/dashboard"}],
                "pending_actions": created_proposals,
            },
        }
        _save_execution_trace(
            conversation=conversation,
            user=user,
            message=message,
            response_data=fallback,
            success=False,
            error_message=str(e),
        )
        yield ("error", {"message": str(e), "fallback": fallback})

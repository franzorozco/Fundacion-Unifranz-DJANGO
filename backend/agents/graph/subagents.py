"""
Constructor de Sub-Agentes ReAct aislados por dominio para la Arquitectura Multi-Agente Jerárquica.
Cada especialista ejecuta su propio ciclo `sub_agent <-> sub_tools` usando un ejecutor
síncrono seguro para Django ORM (evita ThreadPoolExecutor de ToolNode).
"""
import json
import time
import logging
from langchain_core.messages import SystemMessage, HumanMessage, AIMessage, ToolMessage
from langgraph.graph import StateGraph, END

from .state import SubAgentState

logger = logging.getLogger(__name__)


def make_django_safe_tools_node(tools: list):
    """
    Ejecutor síncrono de herramientas en el hilo actual de Django.
    Previene bloqueos de SQLite en tests y fugas de conexión en PostgreSQL.
    """
    tool_map = {t.name: t for t in tools}

    def tools_node(state: SubAgentState):
        messages = state.get("messages", [])
        if not messages:
            return {"messages": []}

        last_msg = messages[-1]
        tool_calls = getattr(last_msg, "tool_calls", None) or []
        results = []

        for tc in tool_calls:
            name = tc.get("name", "")
            args = tc.get("args", {}) or {}
            call_id = tc.get("id", name)
            tool_obj = tool_map.get(name)

            if not tool_obj:
                content = json.dumps({"error": f"Herramienta no disponible o sin permisos: {name}"}, ensure_ascii=False)
            else:
                try:
                    output = tool_obj.invoke(args)
                    content = output if isinstance(output, str) else json.dumps(output, ensure_ascii=False)
                except Exception as e:
                    content = json.dumps({"error": f"Error ejecutando {name}: {str(e)}"}, ensure_ascii=False)

            results.append(ToolMessage(content=content, name=name, tool_call_id=call_id))

        return {"messages": results}

    return tools_node


def _extract_ai_text(content) -> str:
    if not content:
        return ""
    if isinstance(content, list):
        return "".join(
            part.get("text", "") if isinstance(part, dict) else str(part)
            for part in content
        ).strip()
    return str(content).strip()


def build_specialist_react_subgraph(
    agent_name: str,
    system_prompt: str,
    tools: list,
    llm_wrapper,
    max_iterations: int = 4,
):
    """
    Compila un sub-grafo LangGraph ReAct independiente para un especialista concreto.
    """
    ordered_models = llm_wrapper.get_chat_models_ordered(temperature=0.15)
    bound_models = []
    for prov_name, model in ordered_models:
        try:
            bound_models.append((prov_name, model.bind_tools(tools) if tools else model))
        except Exception as e:
            logger.warning("[SubAgent:%s] Error enlazando tools a '%s': %s", agent_name, prov_name, e)

    def sub_agent_node(state: SubAgentState):
        messages = state["messages"]
        iterations = state.get("iterations", 0) + 1
        tools_used = list(state.get("tools_used", []))

        for msg in reversed(messages):
            if isinstance(msg, ToolMessage) and getattr(msg, "name", None):
                if msg.name not in tools_used:
                    tools_used.append(msg.name)
            elif isinstance(msg, AIMessage):
                break

        last_err = None
        for prov_name, model in bound_models:
            try:
                ai_msg = model.invoke(messages)
                return {
                    "messages": [ai_msg],
                    "iterations": iterations,
                    "tools_used": tools_used,
                    "provider_used": prov_name,
                }
            except Exception as e:
                last_err = e
                logger.warning("[SubAgent:%s] Proveedor '%s' falló (iter %d): %s", agent_name, prov_name, iterations, e)

        # Fallback directo sin tool calling si los modelos con bind_tools fallaran
        try:
            last_human = ""
            for msg in reversed(messages):
                if isinstance(msg, HumanMessage):
                    last_human = _extract_ai_text(msg.content)
                    break
            raw_text = llm_wrapper.invoke(system_prompt, last_human, temperature=0.2)
            return {
                "messages": [AIMessage(content=raw_text)],
                "iterations": iterations,
                "tools_used": tools_used,
                "provider_used": "fallback_direct",
            }
        except Exception as e2:
            return {
                "messages": [AIMessage(content=f"No se pudo completar el sub-análisis en {agent_name}: {last_err or e2}")],
                "iterations": iterations,
                "tools_used": tools_used,
                "provider_used": "error",
            }

    def should_continue(state: SubAgentState) -> str:
        if state.get("iterations", 0) >= max_iterations:
            return END
        messages = state.get("messages", [])
        if not messages:
            return END
        last_msg = messages[-1]
        if isinstance(last_msg, AIMessage) and getattr(last_msg, "tool_calls", None):
            return "sub_tools"
        return END

    subgraph = StateGraph(SubAgentState)
    subgraph.add_node("sub_agent", sub_agent_node)
    subgraph.add_node("sub_tools", make_django_safe_tools_node(tools))
    subgraph.set_entry_point("sub_agent")
    subgraph.add_conditional_edges(
        "sub_agent",
        should_continue,
        {
            "sub_tools": "sub_tools",
            END: END,
        },
    )
    subgraph.add_edge("sub_tools", "sub_agent")

    return subgraph.compile()


def _build_specialist_initial_messages(
    *,
    agent_name: str,
    task: str,
    original_message: str,
    history: list,
    user_context: str,
    prior_reports: list,
    system_prompt: str,
    conversation_summary: str = "",
) -> list:
    lc_messages = [SystemMessage(content=system_prompt)]

    if user_context:
        lc_messages.append(SystemMessage(content=user_context))

    if conversation_summary:
        lc_messages.append(
            SystemMessage(content=f"[MEMORIA DE LARGO PLAZO DE ESTA CONVERSACIÓN]:\n{conversation_summary}")
        )

    if prior_reports:
        summary_lines = ["[HALLAZGOS PREVIOS DE OTROS ESPECIALISTAS EN ESTE TURNO]:"]
        for rep in prior_reports:
            summary_lines.append(f"- {rep.get('agent')} (tarea: {rep.get('task')}):\n  {rep.get('findings')}")
        lc_messages.append(SystemMessage(content="\n".join(summary_lines)))

    if history:
        for msg in history[-6:]:
            content = msg.get("content", "")
            if not content:
                continue
            if msg.get("role") == "user":
                lc_messages.append(HumanMessage(content=content))
            else:
                lc_messages.append(AIMessage(content=content))

    task_instruction = (
        f"Consulta original del usuario: \"{original_message}\"\n"
        f"Sub-tarea asignada a ti ({agent_name}) por el Supervisor: {task}\n"
        "Usa tus herramientas si necesitas datos reales o crear propuestas, y entrega tu reporte técnico."
    )
    lc_messages.append(HumanMessage(content=task_instruction))
    return lc_messages


def run_specialist_subgraph(
    *,
    agent_name: str,
    task: str,
    original_message: str,
    history: list,
    user_context: str,
    prior_reports: list,
    system_prompt: str,
    tools: list,
    llm_wrapper,
    conversation_summary: str = "",
) -> dict:
    """
    Ejecuta el sub-grafo ReAct de un especialista pasando el contexto colaborativo
    de los especialistas previos y mide su traza de ejecución.
    """
    start = time.perf_counter()
    lc_messages = _build_specialist_initial_messages(
        agent_name=agent_name,
        task=task,
        original_message=original_message,
        history=history,
        user_context=user_context,
        prior_reports=prior_reports,
        system_prompt=system_prompt,
        conversation_summary=conversation_summary,
    )

    compiled = build_specialist_react_subgraph(
        agent_name=agent_name,
        system_prompt=system_prompt,
        tools=tools,
        llm_wrapper=llm_wrapper,
    )

    final_substate = compiled.invoke({
        "messages": lc_messages,
        "iterations": 0,
        "tools_used": [],
        "provider_used": "",
    })

    duration_ms = int((time.perf_counter() - start) * 1000)

    findings_text = ""
    for msg in reversed(final_substate.get("messages", [])):
        if isinstance(msg, AIMessage) and msg.content:
            findings_text = _extract_ai_text(msg.content)
            if findings_text:
                break

    if not findings_text:
        findings_text = "El especialista finalizó sin hallazgos textuales adicionales."

    return {
        "agent": agent_name,
        "task": task,
        "findings": findings_text,
        "tools_used": final_substate.get("tools_used", []),
        "reasoning_steps": final_substate.get("iterations", 1),
        "duration_ms": duration_ms,
        "provider": final_substate.get("provider_used", ""),
    }


def stream_specialist_subgraph(
    *,
    agent_name: str,
    task: str,
    original_message: str,
    history: list,
    user_context: str,
    prior_reports: list,
    system_prompt: str,
    tools: list,
    llm_wrapper,
    conversation_summary: str = "",
):
    """
    Generador en tiempo real (SSE) del sub-grafo ReAct de un especialista.
    Emite eventos ('tool_start', payload), ('tool_end', payload) y al final ('_report', report_dict)
    ejecutándose 100% en el hilo actual de Django.
    """
    start = time.perf_counter()
    lc_messages = _build_specialist_initial_messages(
        agent_name=agent_name,
        task=task,
        original_message=original_message,
        history=history,
        user_context=user_context,
        prior_reports=prior_reports,
        system_prompt=system_prompt,
        conversation_summary=conversation_summary,
    )

    compiled = build_specialist_react_subgraph(
        agent_name=agent_name,
        system_prompt=system_prompt,
        tools=tools,
        llm_wrapper=llm_wrapper,
    )

    iterations = 0
    tools_used = []
    provider_used = ""
    findings_text = ""

    for update in compiled.stream(
        {
            "messages": lc_messages,
            "iterations": 0,
            "tools_used": [],
            "provider_used": "",
        },
        stream_mode="updates",
    ):
        if "sub_agent" in update:
            node_out = update["sub_agent"] or {}
            iterations = node_out.get("iterations", iterations)
            provider_used = node_out.get("provider_used", provider_used)
            for msg in node_out.get("messages", []):
                if isinstance(msg, AIMessage):
                    tool_calls = getattr(msg, "tool_calls", None) or []
                    for tc in tool_calls:
                        yield (
                            "tool_start",
                            {
                                "agent": agent_name,
                                "tool": tc.get("name", ""),
                                "args": tc.get("args", {}),
                            },
                        )
                    txt = _extract_ai_text(msg.content)
                    if txt:
                        findings_text = txt

        if "sub_tools" in update:
            tools_out = update["sub_tools"] or {}
            executed_names = []
            for msg in tools_out.get("messages", []):
                if isinstance(msg, ToolMessage) and getattr(msg, "name", None):
                    tname = msg.name
                    executed_names.append(tname)
                    if tname not in tools_used:
                        tools_used.append(tname)
            if executed_names:
                yield ("tool_end", {"agent": agent_name, "tools": executed_names})

    duration_ms = int((time.perf_counter() - start) * 1000)
    if not findings_text:
        findings_text = "El especialista finalizó sin hallazgos textuales adicionales."

    yield (
        "_report",
        {
            "agent": agent_name,
            "task": task,
            "findings": findings_text,
            "tools_used": tools_used,
            "reasoning_steps": iterations or 1,
            "duration_ms": duration_ms,
            "provider": provider_used,
        },
    )

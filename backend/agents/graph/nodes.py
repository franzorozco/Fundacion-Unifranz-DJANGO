import json
import re
import time
import logging
from ..services.llm_client import LLMClientWrapper
from ..prompts.supervisor import SUPERVISOR_PLANNER_PROMPT, SYNTHESIZER_SYSTEM_PROMPT
from ..prompts.specialists import SPECIALIST_PROMPTS
from .state import HierarchicalAgentState
from .subagents import run_specialist_subgraph

logger = logging.getLogger(__name__)

VALID_SPECIALISTS = (
    "donations_agent",
    "volunteer_agent",
    "campaigns_agent",
    "aid_requests_agent",
    "general_agent",
)

VALID_FRONTEND_ROUTES = {
    "/dashboard",
    "/coordinator-dashboard",
    "/inventario-donaciones",
    "/incoming-donations",
    "/explore-campaigns",
    "/campaigns",
    "/tasks",
    "/explore-tasks",
    "/my-active-tasks",
    "/volunteers",
    "/request-help",
    "/requests-verification",
    "/my-activity",
    "/profile",
    "/agent-ops",
}


def _extract_json_block(text: str) -> dict:
    """Extrae de forma robusta un objeto JSON de la salida del LLM."""
    if not text:
        return {}
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)

    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end > start:
            try:
                return json.loads(cleaned[start : end + 1])
            except json.JSONDecodeError:
                pass
    return {}


def _sanitize_recommended_actions(actions: list) -> list:
    if not isinstance(actions, list):
        return []
    clean = []
    for act in actions:
        if not isinstance(act, dict):
            continue
        route = str(act.get("action_route", "")).strip()
        label = str(act.get("label", "")).strip()
        if route in VALID_FRONTEND_ROUTES and label:
            clean.append({"label": label, "action_route": route})
    return clean


def make_supervisor_planner_node(llm_wrapper: LLMClientWrapper):
    """
    Nodo Supervisor Planificador:
    Analiza la intención del usuario y construye un plan ordenado de 1 a 4 especialistas.
    """
    def supervisor_planner_node(state: HierarchicalAgentState):
        message = state.get("message", "")
        history = state.get("history", [])
        user_context = state.get("user_context", "")
        conv_summary = state.get("conversation_summary", "")

        prompt_parts = []
        if user_context:
            prompt_parts.append(user_context)
        if conv_summary:
            prompt_parts.append(f"[MEMORIA DE LARGO PLAZO]:\n{conv_summary}")
        prompt_parts.append(f"Consulta actual del usuario: \"{message}\"")
        user_prompt = "\n".join(prompt_parts).strip()

        clean_plan = []
        reasoning = "Planificado por el Supervisor Jerárquico."

        try:
            raw = llm_wrapper.invoke(
                SUPERVISOR_PLANNER_PROMPT,
                user_prompt,
                history=history[-6:] if history else None,
                temperature=0.1,
                json_mode=True,
            )
            parsed = _extract_json_block(raw)
            reasoning = parsed.get("reasoning") or reasoning
            raw_plan = parsed.get("plan", [])

            if isinstance(raw_plan, list):
                for step in raw_plan[:4]:
                    if not isinstance(step, dict):
                        continue
                    agent_name = str(step.get("agent", "")).strip()
                    task = str(step.get("task", message)).strip() or message
                    if agent_name in VALID_SPECIALISTS:
                        clean_plan.append({"agent": agent_name, "task": task})
        except Exception as e:
            logger.warning("[SupervisorPlanner] Falló planificación LLM, usando fallback: %s", e)
            reasoning = f"Fallback del Supervisor por error de planificación ({e})."

        if not clean_plan:
            clean_plan = [{"agent": "general_agent", "task": message}]

        return {
            "supervisor_reasoning": reasoning,
            "plan": clean_plan,
            "current_step_index": 0,
        }

    return supervisor_planner_node


def make_specialist_node(agent_name: str, domain_tools: list, llm_wrapper: LLMClientWrapper):
    """
    Fábrica de nodo especialista para el Grafo Jerárquico.
    Ejecuta el sub-grafo ReAct aislado del especialista correspondiente al paso actual del plan.
    """
    system_prompt = SPECIALIST_PROMPTS[agent_name]

    def specialist_node(state: HierarchicalAgentState):
        plan = state.get("plan", [])
        idx = state.get("current_step_index", 0)
        prior_reports = list(state.get("agent_reports", []))

        if idx < len(plan):
            step_task = plan[idx].get("task", state.get("message", ""))
        else:
            step_task = state.get("message", "")

        report = run_specialist_subgraph(
            agent_name=agent_name,
            task=step_task,
            original_message=state.get("message", ""),
            history=state.get("history", []),
            user_context=state.get("user_context", ""),
            prior_reports=prior_reports,
            system_prompt=system_prompt,
            tools=domain_tools,
            llm_wrapper=llm_wrapper,
            conversation_summary=state.get("conversation_summary", ""),
        )

        return {
            "agent_reports": prior_reports + [report],
            "current_step_index": idx + 1,
        }

    return specialist_node


def make_synthesizer_node(
    llm_wrapper: LLMClientWrapper,
    created_proposals_collector: list,
    start_time: float,
    citations_collector: list = None,
):
    """
    Nodo Sintetizador y Crítico:
    Consolida los reportes verificados de todos los sub-agentes participantes,
    genera gráficos estructurados, rutas válidas y adjunta las propuestas Human-in-the-Loop
    y las citas verificables RAG.
    """
    if citations_collector is None:
        citations_collector = []
    def synthesizer_node(state: HierarchicalAgentState):
        message = state.get("message", "")
        supervisor_reasoning = state.get("supervisor_reasoning", "")
        plan = state.get("plan", [])
        reports = state.get("agent_reports", [])

        agents_involved = []
        tools_used = []
        specialist_traces = []
        sub_steps_sum = 0
        providers_seen = []

        for rep in reports:
            ag = rep.get("agent")
            if ag and ag not in agents_involved:
                agents_involved.append(ag)
            for t in rep.get("tools_used", []):
                if t not in tools_used:
                    tools_used.append(t)
            prov = rep.get("provider")
            if prov and prov not in providers_seen:
                providers_seen.append(prov)
            sub_steps_sum += int(rep.get("reasoning_steps", 1))
            specialist_traces.append({
                "agent": ag,
                "task": rep.get("task", ""),
                "tools_used": rep.get("tools_used", []),
                "reasoning_steps": rep.get("reasoning_steps", 1),
                "duration_ms": rep.get("duration_ms", 0),
                "provider": prov,
            })

        reports_block = "\n\n".join(
            f"### Especialista: {r.get('agent')}\n"
            f"- Sub-tarea: {r.get('task')}\n"
            f"- Herramientas ejecutadas: {', '.join(r.get('tools_used', [])) or 'Ninguna'}\n"
            f"- Reporte:\n{r.get('findings')}"
            for r in reports
        ) or "Sin reportes de especialistas."

        proposals_summary = json.dumps(created_proposals_collector, ensure_ascii=False) if created_proposals_collector else "[]"

        synth_prompt = f"""Consulta original del usuario: "{message}"

Plan del Supervisor ({supervisor_reasoning}):
{json.dumps(plan, ensure_ascii=False)}

Reportes de los Sub-Agentes Especialistas:
{reports_block}

Propuestas de acción Human-in-the-Loop creadas en este turno:
{proposals_summary}

Consolida todo en el JSON final exigido."""

        parsed = {}
        try:
            raw_synth = llm_wrapper.invoke(
                SYNTHESIZER_SYSTEM_PROMPT,
                synth_prompt,
                temperature=0.15,
                json_mode=True,
            )
            parsed = _extract_json_block(raw_synth)
        except Exception as e:
            logger.warning("[Synthesizer] Falló invocación LLM, construyendo respuesta desde reportes: %s", e)

        if parsed.get("respuesta"):
            respuesta = parsed["respuesta"]
        else:
            respuesta = "\n\n".join(r.get("findings", "") for r in reports if r.get("findings")) or "No se pudo generar una respuesta."

        declared_canal = str(parsed.get("canal", "")).strip()
        if len(agents_involved) > 1:
            canal = "multi_agent"
        elif declared_canal in VALID_SPECIALISTS:
            canal = declared_canal
        elif len(agents_involved) == 1:
            canal = agents_involved[0]
        else:
            canal = "general_agent"

        charts = parsed.get("charts") if isinstance(parsed.get("charts"), list) else []
        recommended_actions = _sanitize_recommended_actions(parsed.get("recommended_actions", []))
        follow_up_question = parsed.get("follow_up_question", "")

        if not recommended_actions and not created_proposals_collector:
            recommended_actions = [{"label": "Ir al dashboard", "action_route": "/dashboard"}]

        total_latency_ms = int((time.perf_counter() - start_time) * 1000)
        total_reasoning_steps = 1 + sub_steps_sum + 1  # Supervisor + Sub-agentes + Sintetizador
        confidence = 0.97 if tools_used else 0.85

        return {
            "final_response": {
                "respuesta": respuesta,
                "canal": canal,
                "meta": {
                    "confidence": confidence,
                    "agent_architecture": "hierarchical_mas_v4",
                    "supervisor_reasoning": supervisor_reasoning,
                    "supervisor_plan": plan,
                    "agents_involved": agents_involved,
                    "specialist_traces": specialist_traces,
                    "tools_used": tools_used,
                    "reasoning_steps": total_reasoning_steps,
                    "total_latency_ms": total_latency_ms,
                    "provider": ", ".join(providers_seen) if providers_seen else llm_wrapper.ai_provider,
                    "charts": charts,
                    "recommended_actions": recommended_actions,
                    "pending_actions": list(created_proposals_collector),
                    "citations": list(citations_collector),
                    "follow_up_question": follow_up_question,
                },
            }
        }

    return synthesizer_node

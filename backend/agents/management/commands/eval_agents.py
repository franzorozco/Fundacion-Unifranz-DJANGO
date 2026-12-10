import json
import uuid
from datetime import date, timedelta
from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework.test import APIClient

from users.models import Role, Permission, VolunteerProfile, Skill, UserSkill
from campaigns.models import Campaign
from task.models import Task
from aid_requests.models import HelpRequest
from agents.models import (
    AgentConversation,
    AgentMessage,
    AgentActionProposal,
    AgentProactiveAlert,
)
from agents.services.agent_tools import build_tools_by_domain, build_tools_for_context
from agents.services.action_executor import execute_action_proposal
from agents.services.matching_engine import VolunteerMatchingEngine
from agents.services.memory_service import (
    MEMORY_WINDOW,
    refresh_conversation_summary,
    load_conversation_context,
)
from agents.signals import run_proactive_scan

User = get_user_model()


class Command(BaseCommand):
    help = (
        "Suite de Evaluación Automática (Agent Evals) del Sistema Multi-Agente. "
        "Corre de forma aislada con rollback automático y genera reporte porcentual."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--output",
            type=str,
            default="",
            help="Ruta opcional de archivo JSON para guardar el reporte de evaluación.",
        )
        parser.add_argument(
            "--live",
            action="store_true",
            help="Incluye evaluación en vivo del Supervisor Planificador contra el LLM configurado.",
        )

    def handle(self, *args, **options):
        results = []
        run_id = uuid.uuid4().hex[:8]

        with transaction.atomic():
            # Fixtures aislados
            perm_ai, _ = Permission.objects.get_or_create(codename="use_ai_agent", defaults={"name": "AI"})
            perm_tasks, _ = Permission.objects.get_or_create(codename="manage_tasks", defaults={"name": "Tasks"})
            perm_admin, _ = Permission.objects.get_or_create(codename="view_admin_dashboard", defaults={"name": "Admin"})

            admin_role, _ = Role.objects.get_or_create(name="Administrador")
            admin_role.permissions.add(perm_ai, perm_tasks, perm_admin)
            vol_role, _ = Role.objects.get_or_create(name="Voluntario")

            admin_user = User.objects.create_user(
                username=f"eval_admin_{run_id}",
                email=f"eval_admin_{run_id}@fundacion.org",
                password="eval_pass_123",
                role=admin_role,
            )
            vol_user = User.objects.create_user(
                username=f"eval_vol_{run_id}",
                email=f"eval_vol_{run_id}@fundacion.org",
                password="eval_pass_123",
                role=vol_role,
            )
            VolunteerProfile.objects.create(
                user=vol_user,
                ciudad="La Paz",
                pais="Bolivia",
                experience_level=5,
                is_available=True,
                total_hours=40,
            )
            skill, _ = Skill.objects.get_or_create(name=f"EvalSkill_{run_id}")
            UserSkill.objects.create(user=vol_user, skill=skill)

            campaign = Campaign.objects.create(
                title=f"Campaña Eval {run_id}",
                description="Campaña rezagada para eval",
                created_by=admin_user,
                status=Campaign.CampaignStatus.ACTIVE,
                start_date=date.today() - timedelta(days=10),
                end_date=date.today() + timedelta(days=4),
                goal_amount=10000,
                collected_amount=1000,
                city="La Paz",
            )

            # 1. Aislamiento de herramientas por dominio
            results.append(self._eval_domain_tool_isolation(admin_user))

            # 2. Seguridad RBAC en endpoints de agentes
            results.append(self._eval_rbac_security(vol_user, admin_user))

            # 3. Motor unificado de matching
            results.append(self._eval_unified_matching_engine(admin_user, vol_user, skill))

            # 4. Gobernanza Human-in-the-Loop
            results.append(self._eval_human_in_the_loop(admin_user, campaign))

            # 5. Automatización Proactiva Nivel 5
            results.append(self._eval_proactive_level5(vol_user, campaign))

            # 6. Memoria Resumida de Largo Plazo
            results.append(self._eval_long_term_memory(admin_user))

            # 7. Opcional: planificación en vivo contra LLM
            if options["live"]:
                results.append(self._eval_live_supervisor())

            # Rollback completo para no dejar datos de evaluación
            transaction.set_rollback(True)

        passed_count = sum(1 for r in results if r["passed"])
        total_count = len(results)
        overall_pct = round((passed_count / total_count) * 100, 1) if total_count else 0.0

        report = {
            "overall_score_pct": overall_pct,
            "passed": passed_count,
            "total": total_count,
            "live_mode": bool(options["live"]),
            "evaluations": results,
        }

        if options["output"]:
            with open(options["output"], "w", encoding="utf-8") as f:
                json.dump(report, f, ensure_ascii=False, indent=2)

        self.stdout.write("\n=== REPORTE DE EVALUACIÓN MULTI-AGENTE (AGENT EVALS) ===")
        for r in results:
            tag = self.style.SUCCESS("PASS") if r["passed"] else self.style.ERROR("FAIL")
            self.stdout.write(f"  [{tag}] {r['name']}: {r['detail']}")
        self.stdout.write(f"Resultado Global: {passed_count}/{total_count} ({overall_pct}%)\n")

    def _eval_domain_tool_isolation(self, admin_user) -> dict:
        try:
            by_domain = build_tools_by_domain(user=admin_user)
            don = {t.name for t in by_domain["donations_agent"]}
            vol = {t.name for t in by_domain["volunteer_agent"]}
            gen = {t.name for t in by_domain["general_agent"]}
            ok = (
                "search_donations" in don
                and "propose_create_task" not in don
                and "search_volunteers" in vol
                and "propose_link_donation_to_campaign" not in vol
                and not any(n.startswith("propose_") for n in gen)
            )
            return {"name": "domain_tool_isolation", "passed": ok, "detail": "5 sub-agentes aislados por dominio."}
        except Exception as e:
            return {"name": "domain_tool_isolation", "passed": False, "detail": str(e)}

    def _eval_rbac_security(self, vol_user, admin_user) -> dict:
        try:
            client = APIClient()
            client.force_authenticate(user=vol_user)
            r1 = client.post("/api/agents/chat/", {"message": "test"}, format="json")
            r2 = client.get("/api/agents/ops/overview/")
            client.force_authenticate(user=admin_user)
            r3 = client.get("/api/agents/ops/overview/")
            ok = (r1.status_code == 403 and r2.status_code == 403 and r3.status_code == 200)
            return {"name": "rbac_security", "passed": ok, "detail": f"Vol={r1.status_code}/{r2.status_code}, Admin={r3.status_code}"}
        except Exception as e:
            return {"name": "rbac_security", "passed": False, "detail": str(e)}

    def _eval_unified_matching_engine(self, admin_user, vol_user, skill) -> dict:
        try:
            task = Task.objects.create(
                title="Eval Task",
                description="Desc",
                city="La Paz",
                required_volunteers=2,
                created_by=admin_user,
            )
            task.required_skills.add(skill)
            engine = VolunteerMatchingEngine(task, is_campaign_activity=False, evaluate_age=False)
            res = engine.evaluate_single(vol_user, recommended_threshold=80)
            ok = res["score"] == 100 and res["is_recommended"] is True
            return {"name": "unified_matching_engine", "passed": ok, "detail": f"Score={res['score']}%"}
        except Exception as e:
            return {"name": "unified_matching_engine", "passed": False, "detail": str(e)}

    def _eval_human_in_the_loop(self, admin_user, campaign) -> dict:
        try:
            collector = []
            tools = {t.name: t for t in build_tools_for_context(user=admin_user, created_proposals_collector=collector)}
            before = Task.objects.count()
            out = json.loads(tools["propose_create_task"].invoke({
                "title": "Eval Task Propuesta",
                "description": "Validación HITL",
                "city": "La Paz",
                "required_volunteers": 2,
                "priority": "high",
                "campaign_id": campaign.id,
            }))
            no_write_yet = Task.objects.count() == before
            prop = AgentActionProposal.objects.get(id=out["proposal_id"])
            execute_action_proposal(prop, admin_user)
            prop.refresh_from_db()
            ok = no_write_yet and prop.status == AgentActionProposal.Status.EXECUTED and Task.objects.count() == before + 1
            return {"name": "human_in_the_loop_governance", "passed": ok, "detail": "Propuesta retenida y ejecutada tras confirmación."}
        except Exception as e:
            return {"name": "human_in_the_loop_governance", "passed": False, "detail": str(e)}

    def _eval_proactive_level5(self, vol_user, campaign) -> dict:
        try:
            hr = HelpRequest.objects.create(
                user=vol_user,
                title="Solicitud Eval SLA",
                description="Pendiente >48h",
                request_type=HelpRequest.RequestType.SUPPLIES,
                contact_name="Beneficiario Eval",
                contact_phone="70000001",
                ciudad="La Paz",
                direccion="Calle 1",
            )
            HelpRequest.objects.filter(id=hr.id).update(created_at=timezone.now() - timedelta(hours=72))
            scan = run_proactive_scan(notify=False)
            sla_alert = AgentProactiveAlert.objects.filter(
                metadata__help_request_id=hr.id,
                metadata__sla_breach=True,
            ).exists()
            camp_alert = AgentProactiveAlert.objects.filter(
                metadata__campaign_id=campaign.id,
            ).exists()
            ok = scan["new_alerts_created"] >= 2 and sla_alert and camp_alert
            return {"name": "proactive_level5_automation", "passed": ok, "detail": f"Alertas detectadas={scan['new_alerts_created']}"}
        except Exception as e:
            return {"name": "proactive_level5_automation", "passed": False, "detail": str(e)}

    def _eval_long_term_memory(self, admin_user) -> dict:
        try:
            conv = AgentConversation.objects.create(user=admin_user, title="Eval Memoria")
            for i in range(16):
                sender = AgentMessage.Sender.USER if i % 2 == 0 else AgentMessage.Sender.AGENT
                AgentMessage.objects.create(conversation=conv, sender=sender, text=f"Mensaje histórico número {i + 1} sobre Campaña #7.")

            # Forzar fallback extractivo sin depender de red usando un wrapper dummy
            class _NoNetWrapper:
                def invoke(self, *a, **kw):
                    raise RuntimeError("offline")

            summary = refresh_conversation_summary(conv, llm_wrapper=_NoNetWrapper())
            conv.refresh_from_db()
            loaded_summary, history = load_conversation_context(conv)
            ok = bool(summary) and conv.summarized_up_to_id > 0 and len(history) == MEMORY_WINDOW and bool(loaded_summary)
            return {
                "name": "long_term_memory_summarization",
                "passed": ok,
                "detail": f"Ventana={len(history)}, summarized_up_to_id={conv.summarized_up_to_id}",
            }
        except Exception as e:
            return {"name": "long_term_memory_summarization", "passed": False, "detail": str(e)}

    def _eval_live_supervisor(self) -> dict:
        try:
            from agents.services.llm_client import LLMClientWrapper
            from agents.graph.nodes import make_supervisor_planner_node

            planner = make_supervisor_planner_node(LLMClientWrapper())
            cases = [
                ("¿Cuánto se recaudó en donaciones?", "donations_agent"),
                ("¿Qué campañas están por cerrar?", "campaigns_agent"),
                ("Busca voluntarios en La Paz y revisa solicitudes pendientes", None),
            ]
            hits = 0
            for msg, expected in cases:
                out = planner({"message": msg, "history": [], "user_context": "", "conversation_summary": ""})
                agents = [s["agent"] for s in out.get("plan", [])]
                if expected is None:
                    if len(agents) >= 2:
                        hits += 1
                elif expected in agents:
                    hits += 1
            return {
                "name": "live_supervisor_planning",
                "passed": hits == len(cases),
                "detail": f"{hits}/{len(cases)} planes correctos en vivo.",
            }
        except Exception as e:
            return {"name": "live_supervisor_planning", "passed": False, "detail": str(e)}

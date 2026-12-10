import json
from datetime import date, timedelta
from unittest.mock import patch, MagicMock
from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from langchain_core.messages import AIMessage

from users.models import Role, Permission, VolunteerProfile, Skill, UserSkill
from campaigns.models import Campaign
from donations.models import Donation
from task.models import Task
from aid_requests.models import HelpRequest
from agents.models import (
    AgentConversation,
    AgentMessage,
    AgentActionProposal,
    AgentProactiveAlert,
    AgentExecutionTrace,
    DocumentKnowledge,
)
from agents.services.embeddings import EmbeddingsService
from agents.services.agent_tools import build_tools_for_context, build_tools_by_domain
from agents.services.action_executor import reject_action_proposal
from agents.services.memory_service import MEMORY_WINDOW, refresh_conversation_summary, load_conversation_context
from agents.services.matching_engine import VolunteerMatchingEngine
from agents.signals import run_proactive_scan

User = get_user_model()


class IntelligentAgentsUpgradeTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        # Permisos y roles
        self.perm_ai, _ = Permission.objects.get_or_create(codename="use_ai_agent", defaults={"name": "AI"})
        self.perm_tasks, _ = Permission.objects.get_or_create(codename="manage_tasks", defaults={"name": "Tasks"})
        self.perm_admin, _ = Permission.objects.get_or_create(codename="view_admin_dashboard", defaults={"name": "Admin"})

        self.admin_role, _ = Role.objects.get_or_create(name="Administrador")
        self.admin_role.permissions.add(self.perm_ai, self.perm_tasks, self.perm_admin)

        self.vol_role, _ = Role.objects.get_or_create(name="Voluntario")

        self.admin_user = User.objects.create_user(
            username="admin_test",
            email="admin_test@fundacion.org",
            password="pass1234",
            role=self.admin_role,
        )
        self.volunteer_user = User.objects.create_user(
            username="vol_test",
            email="vol_test@fundacion.org",
            password="pass1234",
            role=self.vol_role,
        )
        VolunteerProfile.objects.create(
            user=self.volunteer_user,
            ciudad="La Paz",
            pais="Bolivia",
            experience_level=4,
            is_available=True,
            total_hours=20,
        )
        self.skill = Skill.objects.create(name="Primeros Auxilios")
        UserSkill.objects.create(user=self.volunteer_user, skill=self.skill)

        self.campaign = Campaign.objects.create(
            title="Campaña Invierno",
            description="Abrigos para familias",
            created_by=self.admin_user,
            status=Campaign.CampaignStatus.ACTIVE,
            start_date=date.today() - timedelta(days=10),
            end_date=date.today() + timedelta(days=5),
            goal_amount=10000,
            collected_amount=1500,
            city="La Paz",
            category="Social",
        )

        self.donation = Donation.objects.create(
            donor=self.volunteer_user,
            destination_type=Donation.DestinationType.FOUNDATION,
            status=Donation.DonationStatus.RECEIVED,
            money_amount=1200,
            notes="Aporte disponible para emergencia de invierno",
        )

    def test_rbac_blocks_unauthorized_volunteer_on_chat(self):
        self.client.force_authenticate(user=self.volunteer_user)
        res = self.client.post("/api/agents/chat/", {"message": "Dame todas las donaciones"}, format="json")
        self.assertEqual(res.status_code, 403)

    def test_level3_tools_filter_real_data(self):
        tools = {t.name: t for t in build_tools_for_context(user=self.admin_user)}
        self.assertIn("search_volunteers", tools)
        self.assertIn("search_campaigns", tools)
        self.assertIn("propose_create_task", tools)

        vol_res = json.loads(tools["search_volunteers"].invoke({"city": "La Paz", "skill_name": "Primeros"}))
        self.assertEqual(vol_res["matching_volunteers_count"], 1)
        self.assertEqual(vol_res["volunteers"][0]["email"], "vol_test@fundacion.org")

        camp_res = json.loads(tools["search_campaigns"].invoke({"only_lagging": True}))
        self.assertEqual(camp_res["count"], 1)
        self.assertTrue(camp_res["campaigns"][0]["is_lagging"])

    def test_domain_tool_isolation(self):
        """Verifica el aislamiento estricto de herramientas por especialista."""
        by_domain = build_tools_by_domain(user=self.admin_user)

        donations_names = {t.name for t in by_domain["donations_agent"]}
        volunteer_names = {t.name for t in by_domain["volunteer_agent"]}
        campaigns_names = {t.name for t in by_domain["campaigns_agent"]}
        aid_names = {t.name for t in by_domain["aid_requests_agent"]}
        general_names = {t.name for t in by_domain["general_agent"]}

        self.assertIn("search_donations", donations_names)
        self.assertIn("propose_link_donation_to_campaign", donations_names)
        self.assertNotIn("propose_create_task", donations_names)

        self.assertIn("search_volunteers", volunteer_names)
        self.assertIn("propose_create_task", volunteer_names)
        self.assertNotIn("propose_link_donation_to_campaign", volunteer_names)

        self.assertIn("search_campaigns", campaigns_names)
        self.assertIn("search_help_requests", aid_names)

        self.assertFalse(any(name.startswith("propose_") for name in general_names))

    def test_level4_human_in_the_loop_proposal_and_confirm_api(self):
        collector = []
        tools = {t.name: t for t in build_tools_for_context(user=self.admin_user, created_proposals_collector=collector)}

        before_tasks = Task.objects.count()
        out = json.loads(
            tools["propose_create_task"].invoke({
                "title": "Acopio de frazadas",
                "description": "Clasificar frazadas en depósito central",
                "city": "La Paz",
                "required_volunteers": 3,
                "priority": "high",
                "campaign_id": self.campaign.id,
            })
        )
        self.assertEqual(out["status"], "proposal_created")
        self.assertEqual(Task.objects.count(), before_tasks)
        self.assertEqual(len(collector), 1)

        proposal_id = out["proposal_id"]

        self.client.force_authenticate(user=self.admin_user)
        res = self.client.post(f"/api/agents/actions/{proposal_id}/confirm/", format="json")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["success"])
        self.assertEqual(Task.objects.count(), before_tasks + 1)
        self.assertTrue(Task.objects.filter(title="Acopio de frazadas").exists())

        proposal = AgentActionProposal.objects.get(id=proposal_id)
        self.assertEqual(proposal.status, AgentActionProposal.Status.EXECUTED)
        self.assertEqual(proposal.reviewed_by, self.admin_user)

    def test_level4_reject_proposal(self):
        proposal = AgentActionProposal.objects.create(
            action_type=AgentActionProposal.ActionType.CREATE_TASK_DRAFT,
            title="Tarea de prueba",
            description="Desc",
            payload={"title": "No crear"},
            required_permission="manage_tasks",
            requested_by=self.admin_user,
        )
        reject_action_proposal(proposal, self.admin_user)
        proposal.refresh_from_db()
        self.assertEqual(proposal.status, AgentActionProposal.Status.REJECTED)

    def test_level5_proactive_signals_and_scan(self):
        urgent_task = Task.objects.create(
            title="Atención de emergencia",
            description="Apoyo médico inmediato",
            city="La Paz",
            priority=Task.Priority.URGENT,
            required_volunteers=2,
            created_by=self.admin_user,
        )
        alert = AgentProactiveAlert.objects.filter(
            category=AgentProactiveAlert.Category.TASK,
            metadata__task_id=urgent_task.id,
        ).first()
        self.assertIsNotNone(alert)
        self.assertIsNotNone(alert.recommended_action_proposal)
        self.assertEqual(
            alert.recommended_action_proposal.payload["volunteer_email"],
            "vol_test@fundacion.org",
        )

        hr = HelpRequest.objects.create(
            user=self.volunteer_user,
            title="Inundación zona sur",
            description="Se requieren víveres y abrigo",
            request_type=HelpRequest.RequestType.DISASTER_VICTIM,
            contact_name="Familia Quispe",
            contact_phone="70000000",
            ciudad="La Paz",
            direccion="Av. Principal 123",
        )
        hr_alert = AgentProactiveAlert.objects.filter(
            category=AgentProactiveAlert.Category.HELP_REQUEST,
            metadata__help_request_id=hr.id,
        ).first()
        self.assertIsNotNone(hr_alert)
        self.assertEqual(hr_alert.severity, AgentProactiveAlert.Severity.CRITICAL)

        scan_result = run_proactive_scan()
        self.assertGreaterEqual(scan_result["new_alerts_created"], 1)
        self.assertTrue(
            AgentProactiveAlert.objects.filter(
                category=AgentProactiveAlert.Category.CAMPAIGN,
                metadata__campaign_id=self.campaign.id,
            ).exists()
        )

    def test_hierarchical_single_specialist_flow(self):
        """
        Flujo jerárquico con 1 especialista:
        Supervisor Planificador -> campaigns_agent (ReAct + search_campaigns) -> Sintetizador + Trace.
        """
        supervisor_plan_json = json.dumps({
            "reasoning": "La consulta pregunta únicamente por campañas rezagadas.",
            "plan": [{"agent": "campaigns_agent", "task": "Listar campañas rezagadas"}],
        })
        synthesizer_json = json.dumps({
            "canal": "campaigns_agent",
            "respuesta": "La campaña **Campaña Invierno** está rezagada con 15.0% de avance.",
            "charts": [{"type": "bar", "title": "Avance", "labels": ["Campaña Invierno"], "series": [15]}],
            "recommended_actions": [{"label": "Ver campañas", "action_route": "/campaigns"}],
            "follow_up_question": "¿Deseas vincular donaciones?",
        }, ensure_ascii=False)

        sub_step_1 = AIMessage(
            content="",
            tool_calls=[{"name": "search_campaigns", "args": {"only_lagging": True}, "id": "call_camp_1"}],
        )
        sub_step_2 = AIMessage(
            content=f"Campaña rezagada ID {self.campaign.id}: 'Campaña Invierno' con 15.0% ($1500/$10000)."
        )

        fake_bound = MagicMock()
        fake_bound.invoke.side_effect = [sub_step_1, sub_step_2]
        fake_model = MagicMock()
        fake_model.bind_tools.return_value = fake_bound

        with (
            patch("agents.services.llm_client.LLMClientWrapper.invoke", side_effect=[supervisor_plan_json, synthesizer_json]),
            patch("agents.services.llm_client.LLMClientWrapper.get_chat_models_ordered", return_value=[("groq", fake_model)]),
        ):
            from agents.graph.workflow import run_agents_workflow
            res = run_agents_workflow(
                message="¿Qué campañas están rezagadas?",
                user=self.admin_user,
            )

        self.assertEqual(res["canal"], "campaigns_agent", msg=f"Unexpected: {res}")
        self.assertIn("Campaña Invierno", res["respuesta"])
        self.assertEqual(res["meta"]["agent_architecture"], "hierarchical_mas_v4")
        self.assertEqual(res["meta"]["agents_involved"], ["campaigns_agent"])
        self.assertIn("search_campaigns", res["meta"]["tools_used"])

        trace = AgentExecutionTrace.objects.first()
        self.assertIsNotNone(trace)
        self.assertTrue(trace.success)
        self.assertEqual(trace.agents_involved, ["campaigns_agent"])

    def test_hierarchical_multi_agent_collaboration_flow(self):
        """
        Flujo multi-agente colaborativo real (2 especialistas en secuencia + Human-in-the-Loop):
        Supervisor -> campaigns_agent (search_campaigns)
                   -> donations_agent (recibe ID de campaña -> search_donations -> propose_link_donation_to_campaign)
                   -> Sintetizador -> canal='multi_agent' + AgentExecutionTrace.
        """
        supervisor_plan_json = json.dumps({
            "reasoning": "Se requiere primero identificar la campaña rezagada y luego buscar/proponer una donación disponible.",
            "plan": [
                {"agent": "campaigns_agent", "task": "Identificar el ID de la campaña rezagada."},
                {"agent": "donations_agent", "task": "Buscar donaciones recibidas sin campaña y proponer vincular una a la campaña hallada."},
            ],
        })
        synthesizer_json = json.dumps({
            "canal": "donations_agent",
            "respuesta": "Se detectó la Campaña Invierno (15%) y se propuso vincular la Donación recibida de $1200.",
            "charts": [{"type": "bar", "title": "Comparativa", "labels": ["Recaudado", "Aporte Propuesto"], "series": [1500, 1200]}],
            "recommended_actions": [
                {"label": "Ver campañas", "action_route": "/campaigns"},
                {"label": "Ver donaciones", "action_route": "/inventario-donaciones"},
            ],
            "follow_up_question": "",
        }, ensure_ascii=False)

        # Sub-agente 1 (campaigns_agent)
        camp_ai_1 = AIMessage(
            content="",
            tool_calls=[{"name": "search_campaigns", "args": {"only_lagging": True}, "id": "call_c1"}],
        )
        camp_ai_2 = AIMessage(
            content=f"Campaña rezagada encontrada: ID {self.campaign.id} ('Campaña Invierno', 15.0% avance)."
        )
        camp_bound = MagicMock()
        camp_bound.invoke.side_effect = [camp_ai_1, camp_ai_2]
        camp_model = MagicMock()
        camp_model.bind_tools.return_value = camp_bound

        # Sub-agente 2 (donations_agent)
        don_ai_1 = AIMessage(
            content="",
            tool_calls=[{"name": "search_donations", "args": {"status": "received"}, "id": "call_d1"}],
        )
        don_ai_2 = AIMessage(
            content="",
            tool_calls=[{
                "name": "propose_link_donation_to_campaign",
                "args": {
                    "donation_id": self.donation.id,
                    "campaign_id": self.campaign.id,
                    "reason": "Apoyar la campaña rezagada Campaña Invierno.",
                },
                "id": "call_d2",
            }],
        )
        don_ai_3 = AIMessage(
            content=f"Se propuso vincular donación #{self.donation.id} ($1200) a la campaña #{self.campaign.id}."
        )
        don_bound = MagicMock()
        don_bound.invoke.side_effect = [don_ai_1, don_ai_2, don_ai_3]
        don_model = MagicMock()
        don_model.bind_tools.return_value = don_bound

        with (
            patch("agents.services.llm_client.LLMClientWrapper.invoke", side_effect=[supervisor_plan_json, synthesizer_json]),
            patch(
                "agents.services.llm_client.LLMClientWrapper.get_chat_models_ordered",
                side_effect=[[("groq", camp_model)], [("groq", don_model)]],
            ),
        ):
            from agents.graph.workflow import run_agents_workflow
            res = run_agents_workflow(
                message="Busca qué campaña está rezagada y propón asignarle una donación recibida disponible",
                user=self.admin_user,
            )

        self.assertEqual(res["canal"], "multi_agent", msg=f"Unexpected: {res}")
        self.assertEqual(res["meta"]["agents_involved"], ["campaigns_agent", "donations_agent"])
        self.assertEqual(
            res["meta"]["tools_used"],
            ["search_campaigns", "search_donations", "propose_link_donation_to_campaign"],
        )
        self.assertEqual(len(res["meta"]["pending_actions"]), 1)
        self.assertEqual(len(res["meta"]["specialist_traces"]), 2)

        # Verificar que el segundo especialista recibió el contexto colaborativo del primero
        second_call_messages = don_bound.invoke.call_args_list[0][0][0]
        system_texts = " ".join(str(m.content) for m in second_call_messages)
        self.assertIn("Campaña rezagada encontrada", system_texts)

        trace = AgentExecutionTrace.objects.first()
        self.assertIsNotNone(trace)
        self.assertEqual(trace.agents_involved, ["campaigns_agent", "donations_agent"])
        self.assertEqual(len(trace.tools_used), 3)

    def test_traces_api_endpoint(self):
        AgentExecutionTrace.objects.create(
            user=self.admin_user,
            user_message="Consulta multi-agente de prueba",
            supervisor_reasoning="Plan de 2 pasos",
            supervisor_plan=[
                {"agent": "campaigns_agent", "task": "Ver campañas"},
                {"agent": "donations_agent", "task": "Ver donaciones"},
            ],
            agents_involved=["campaigns_agent", "donations_agent"],
            tools_used=["search_campaigns", "search_donations"],
            specialist_traces=[],
            total_latency_ms=420,
            success=True,
        )

        # Voluntario sin permiso -> 403
        self.client.force_authenticate(user=self.volunteer_user)
        forbidden = self.client.get("/api/agents/traces/")
        self.assertEqual(forbidden.status_code, 403)

        # Admin con permiso -> 200 con métricas y trazas
        self.client.force_authenticate(user=self.admin_user)
        ok = self.client.get("/api/agents/traces/")
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.data["metrics"]["total_executions"], 1)
        self.assertEqual(ok.data["metrics"]["multi_agent_count"], 1)
        self.assertEqual(ok.data["metrics"]["avg_latency_ms"], 420)
        self.assertEqual(len(ok.data["traces"]), 1)

    def test_agentops_overview_api(self):
        base_pending = AgentActionProposal.objects.filter(status=AgentActionProposal.Status.PENDING).count()
        base_alerts = AgentProactiveAlert.objects.filter(is_resolved=False).count()

        AgentExecutionTrace.objects.create(
            user=self.admin_user,
            user_message="Campañas y donaciones",
            agents_involved=["campaigns_agent", "donations_agent"],
            tools_used=["search_campaigns", "search_donations"],
            specialist_traces=[
                {"agent": "campaigns_agent", "duration_ms": 200, "reasoning_steps": 2},
                {"agent": "donations_agent", "duration_ms": 300, "reasoning_steps": 2},
            ],
            total_latency_ms=550,
            success=True,
        )
        AgentExecutionTrace.objects.create(
            user=self.admin_user,
            user_message="Fallo simulado",
            agents_involved=["general_agent"],
            tools_used=[],
            specialist_traces=[{"agent": "general_agent", "duration_ms": 100, "reasoning_steps": 1}],
            total_latency_ms=120,
            success=False,
            error_message="Timeout",
        )

        AgentActionProposal.objects.create(
            action_type=AgentActionProposal.ActionType.CREATE_TASK_DRAFT,
            title="Pendiente",
            payload={"title": "T1"},
            requested_by=self.admin_user,
            status=AgentActionProposal.Status.PENDING,
        )
        AgentActionProposal.objects.create(
            action_type=AgentActionProposal.ActionType.CREATE_TASK_DRAFT,
            title="Ejecutada",
            payload={"title": "T2"},
            requested_by=self.admin_user,
            reviewed_by=self.admin_user,
            status=AgentActionProposal.Status.EXECUTED,
        )
        AgentActionProposal.objects.create(
            action_type=AgentActionProposal.ActionType.CREATE_TASK_DRAFT,
            title="Rechazada",
            payload={"title": "T3"},
            requested_by=self.admin_user,
            reviewed_by=self.admin_user,
            status=AgentActionProposal.Status.REJECTED,
        )
        AgentProactiveAlert.objects.create(
            severity=AgentProactiveAlert.Severity.CRITICAL,
            category=AgentProactiveAlert.Category.CAMPAIGN,
            title="Alerta crítica test",
            summary="Resumen",
        )

        # Voluntario sin permiso -> 403
        self.client.force_authenticate(user=self.volunteer_user)
        forbidden = self.client.get("/api/agents/ops/overview/")
        self.assertEqual(forbidden.status_code, 403)

        # Admin -> 200 con todas las secciones AgentOps
        self.client.force_authenticate(user=self.admin_user)
        res = self.client.get("/api/agents/ops/overview/")
        self.assertEqual(res.status_code, 200)

        kpis = res.data["kpis"]
        self.assertEqual(kpis["total_executions"], 2)
        self.assertEqual(kpis["successful_executions"], 1)
        self.assertEqual(kpis["failed_executions"], 1)
        self.assertEqual(kpis["success_rate"], 50.0)
        self.assertEqual(kpis["multi_agent_executions"], 1)
        self.assertEqual(kpis["pending_actions"], base_pending + 1)
        self.assertEqual(kpis["executed_actions"], 1)
        self.assertEqual(kpis["rejected_actions"], 1)
        self.assertEqual(kpis["approval_rate"], 50.0)
        self.assertEqual(kpis["unresolved_alerts"], base_alerts + 1)
        self.assertEqual(kpis["critical_alerts"], 1)

        self.assertEqual(len(res.data["usage_by_agent"]), 5)
        self.assertEqual(len(res.data["daily_activity"]), 7)
        self.assertEqual(len(res.data["actions_by_status"]), 4)
        self.assertEqual(res.data["top_tools"][0]["count"], 1)

        ph = res.data["provider_health"]
        self.assertIn("groq_configured", ph)
        self.assertIn("gemini_configured", ph)
        self.assertNotIn("groq_api_key", ph)
        self.assertNotIn("google_api_key", ph)

    def test_traces_filtering_and_proposal_audit_fields(self):
        AgentExecutionTrace.objects.create(
            user=self.admin_user,
            user_message="Revisar Campaña Invierno",
            supervisor_reasoning="Plan multi",
            agents_involved=["campaigns_agent", "donations_agent"],
            tools_used=["search_campaigns", "search_donations"],
            total_latency_ms=300,
            success=True,
        )
        AgentExecutionTrace.objects.create(
            user=self.admin_user,
            user_message="Saludo simple",
            supervisor_reasoning="Solo general",
            agents_involved=["general_agent"],
            tools_used=[],
            total_latency_ms=80,
            success=True,
        )

        AgentActionProposal.objects.create(
            proposed_by_agent="campaigns_agent",
            action_type=AgentActionProposal.ActionType.CREATE_TASK_DRAFT,
            title="Acción auditable",
            payload={"title": "Auditar"},
            requested_by=self.admin_user,
            reviewed_by=self.admin_user,
            status=AgentActionProposal.Status.EXECUTED,
        )

        self.client.force_authenticate(user=self.admin_user)

        # Filtro multi_only + agent + search
        res_filtered = self.client.get("/api/agents/traces/?agent=campaigns_agent&multi_only=true&search=Invierno")
        self.assertEqual(res_filtered.status_code, 200)
        self.assertEqual(len(res_filtered.data["traces"]), 1)
        self.assertEqual(res_filtered.data["traces"][0]["user_message"], "Revisar Campaña Invierno")

        # Auditoría en propuestas (filtrando la creada explícitamente en este test)
        res_actions = self.client.get("/api/agents/actions/?status=executed")
        self.assertEqual(res_actions.status_code, 200)
        self.assertEqual(len(res_actions.data["actions"]), 1)
        act = res_actions.data["actions"][0]
        self.assertEqual(act["proposed_by_agent"], "campaigns_agent")
        self.assertEqual(act["requested_by_email"], self.admin_user.email)
        self.assertEqual(act["reviewed_by_email"], self.admin_user.email)

    def test_sse_stream_endpoint_emits_realtime_events_and_persists_message(self):
        # Voluntario sin permiso -> 403
        self.client.force_authenticate(user=self.volunteer_user)
        forbidden = self.client.post(
            "/api/agents/chat/stream/",
            {"message": "Hola"},
            format="json",
            HTTP_ACCEPT="text/event-stream",
        )
        self.assertEqual(forbidden.status_code, 403)

        supervisor_plan_json = json.dumps({
            "reasoning": "Plan de 2 especialistas para SSE.",
            "plan": [
                {"agent": "campaigns_agent", "task": "Revisar campañas rezagadas"},
                {"agent": "donations_agent", "task": "Revisar donaciones disponibles"},
            ],
        })
        synthesizer_json = json.dumps({
            "canal": "campaigns_agent",
            "respuesta": "Streaming completado: Campaña Invierno al 15% y $1200 disponibles.",
            "charts": [],
            "recommended_actions": [{"label": "Ver campañas", "action_route": "/campaigns"}],
            "follow_up_question": "",
        }, ensure_ascii=False)

        camp_ai_1 = AIMessage(
            content="",
            tool_calls=[{"name": "search_campaigns", "args": {"only_lagging": True}, "id": "sse_c1"}],
        )
        camp_ai_2 = AIMessage(content=f"Campaña Invierno ID {self.campaign.id} rezagada (15%).")
        camp_bound = MagicMock()
        camp_bound.invoke.side_effect = [camp_ai_1, camp_ai_2]
        camp_model = MagicMock()
        camp_model.bind_tools.return_value = camp_bound

        don_ai_1 = AIMessage(
            content="",
            tool_calls=[{"name": "search_donations", "args": {"status": "received"}, "id": "sse_d1"}],
        )
        don_ai_2 = AIMessage(content=f"Donación #{self.donation.id} de $1200 disponible.")
        don_bound = MagicMock()
        don_bound.invoke.side_effect = [don_ai_1, don_ai_2]
        don_model = MagicMock()
        don_model.bind_tools.return_value = don_bound

        self.client.force_authenticate(user=self.admin_user)
        with (
            patch("agents.services.llm_client.LLMClientWrapper.invoke", side_effect=[supervisor_plan_json, synthesizer_json]),
            patch(
                "agents.services.llm_client.LLMClientWrapper.get_chat_models_ordered",
                side_effect=[[("groq", camp_model)], [("groq", don_model)]],
            ),
        ):
            res = self.client.post(
                "/api/agents/chat/stream/",
                {"message": "Revisa campañas rezagadas y donaciones disponibles"},
                format="json",
                HTTP_ACCEPT="text/event-stream",
            )
            self.assertEqual(res.status_code, 200)
            self.assertIn("text/event-stream", res["Content-Type"])
            self.assertIn("no-cache", res["Cache-Control"])

            raw_stream = b"".join(res.streaming_content).decode("utf-8")

        events = []
        for block in raw_stream.strip().split("\n\n"):
            ev_name = None
            ev_data = None
            for line in block.split("\n"):
                if line.startswith("event: "):
                    ev_name = line[7:].strip()
                elif line.startswith("data: "):
                    ev_data = json.loads(line[6:])
            if ev_name:
                events.append((ev_name, ev_data))

        event_names = [e[0] for e in events]
        for expected in ("session", "status", "plan", "agent_start", "tool_start", "tool_end", "agent_end", "final"):
            self.assertIn(expected, event_names, msg=f"Eventos recibidos: {event_names}")

        final_ev = [d for n, d in events if n == "final"][-1]
        self.assertEqual(final_ev["canal"], "multi_agent")
        self.assertIn("search_campaigns", final_ev["meta"]["tools_used"])
        self.assertIn("search_donations", final_ev["meta"]["tools_used"])

        # Verificar persistencia en BD (mensaje agente + traza)
        self.assertTrue(
            AgentMessage.objects.filter(
                sender=AgentMessage.Sender.AGENT,
                canal="multi_agent",
            ).exists()
        )
        self.assertTrue(
            AgentExecutionTrace.objects.filter(
                user=self.admin_user,
                success=True,
            ).exists()
        )

    def test_long_term_memory_summarization_and_injection(self):
        conv = AgentConversation.objects.create(user=self.admin_user, title="Sesión larga")
        for i in range(16):
            sender = AgentMessage.Sender.USER if i % 2 == 0 else AgentMessage.Sender.AGENT
            AgentMessage.objects.create(
                conversation=conv,
                sender=sender,
                text=f"Turno {i + 1}: revisión de Campaña Invierno #{self.campaign.id}.",
            )

        with patch(
            "agents.services.llm_client.LLMClientWrapper.invoke",
            return_value="Resumen consolidado: se revisó Campaña Invierno #1 y donación de $1200.",
        ):
            summary = refresh_conversation_summary(conv)

        conv.refresh_from_db()
        self.assertIn("Campaña Invierno", summary)
        self.assertGreater(conv.summarized_up_to_id, 0)

        loaded_summary, history = load_conversation_context(conv)
        self.assertEqual(loaded_summary, summary)
        self.assertEqual(len(history), MEMORY_WINDOW)

        # Verificar que el resumen se inyecta en el grafo jerárquico
        sup_plan = json.dumps({
            "reasoning": "Usa memoria de largo plazo.",
            "plan": [{"agent": "general_agent", "task": "Responder usando memoria"}],
        })
        synth_json = json.dumps({
            "canal": "general_agent",
            "respuesta": "Según nuestra memoria previa, la Campaña Invierno ya fue revisada.",
            "charts": [],
            "recommended_actions": [],
            "follow_up_question": "",
        })
        sub_ai = AIMessage(content="Confirmado en memoria: Campaña Invierno.")
        sub_bound = MagicMock()
        sub_bound.invoke.return_value = sub_ai
        sub_model = MagicMock()
        sub_model.bind_tools.return_value = sub_bound

        with (
            patch("agents.services.llm_client.LLMClientWrapper.invoke", side_effect=[sup_plan, synth_json]) as mock_invoke,
            patch("agents.services.llm_client.LLMClientWrapper.get_chat_models_ordered", return_value=[("groq", sub_model)]),
        ):
            from agents.graph.workflow import run_agents_workflow
            res = run_agents_workflow(
                message="¿Qué campaña habíamos revisado al inicio?",
                history=history,
                session_id=str(conv.id),
                user=self.admin_user,
                conversation=conv,
                conversation_summary=loaded_summary,
            )

        self.assertIn("Campaña Invierno", res["respuesta"])
        # Verificar que el Supervisor y el Sub-agente recibieron el bloque de memoria
        sup_user_prompt = mock_invoke.call_args_list[0][0][1]
        self.assertIn("MEMORIA DE LARGO PLAZO", sup_user_prompt)
        sub_msgs = " ".join(str(m.content) for m in sub_bound.invoke.call_args_list[0][0][0])
        self.assertIn("MEMORIA DE LARGO PLAZO", sub_msgs)

    def test_consolidated_matching_engine_compatibility(self):
        from campaigns.models import CampaignActivity, ActivityLocation, ActivitySkillRequirement
        from campaigns.agent import CampaignRecommendationAgent
        from task.agent import VolunteerRecommendationAgent
        from task.agents import VolunteerMatchmakerAgent

        task = Task.objects.create(
            title="Brigada de Salud",
            description="Atención básica",
            city="La Paz",
            required_volunteers=2,
            created_by=self.admin_user,
        )
        task.required_skills.add(self.skill)

        # Motor unificado directo
        engine = VolunteerMatchingEngine(task, is_campaign_activity=False, evaluate_age=False)
        direct_eval = engine.evaluate_single(self.volunteer_user, recommended_threshold=80)
        self.assertGreaterEqual(direct_eval["score"], 90)
        self.assertTrue(direct_eval["is_recommended"])

        # Wrapper de task/agent.py
        task_wrapper = VolunteerRecommendationAgent(task, self.volunteer_user).evaluate()
        self.assertEqual(task_wrapper["score"], direct_eval["score"])
        self.assertTrue(task_wrapper["is_recommended"])

        # Wrapper de task/agents.py
        mm = VolunteerMatchmakerAgent(task, [self.volunteer_user], is_campaign_activity=False)
        mm_score, _ = mm._score_volunteer(self.volunteer_user)
        self.assertEqual(mm_score, direct_eval["score"])

        # Wrapper de campaigns/agent.py con actividad de campaña
        activity = CampaignActivity.objects.create(
            campaign=self.campaign,
            title="Jornada Invierno",
            required_volunteers=3,
        )
        ActivityLocation.objects.create(activity=activity, address="Av. Arce", city="La Paz")
        ActivitySkillRequirement.objects.create(activity=activity, skill=self.skill)
        camp_eval = CampaignRecommendationAgent(activity, self.volunteer_user).evaluate()
        self.assertGreaterEqual(camp_eval["score"], 80)
        self.assertTrue(camp_eval["is_recommended"])

    def test_management_commands_proactive_and_eval(self):
        import io
        from django.core.management import call_command

        out_proactive = io.StringIO()
        call_command("run_proactive_agents", json=True, stdout=out_proactive)
        parsed_proactive = json.loads(out_proactive.getvalue())
        self.assertIn("new_alerts_created", parsed_proactive)

        out_eval = io.StringIO()
        call_command("eval_agents", stdout=out_eval)
        eval_text = out_eval.getvalue()
        self.assertIn("REPORTE DE EVALUACIÓN MULTI-AGENTE", eval_text)
        self.assertIn("6/6 (100.0%)", eval_text)

    def test_hybrid_rag_citations_and_accent_normalization(self):
        doc = DocumentKnowledge.objects.create(
            title="Política de Verificación Crítica",
            source="manual_emergencias.pdf",
            content="La aprobación de solicitudes críticas requiere verificación presencial en máximo 48 horas hábiles.",
        )

        # Búsqueda sin tildes contra texto con tildes (BM25)
        hits = EmbeddingsService().search_knowledge_structured("verificacion aprobacion criticas", limit=3)
        self.assertTrue(len(hits) >= 1)
        self.assertEqual(hits[0]["doc_id"], doc.id)
        self.assertEqual(hits[0]["source"], "manual_emergencias.pdf")
        self.assertEqual(hits[0]["method"], "bm25")

        # Propagación automática de citas verificables en run_agents_workflow
        sup_plan = json.dumps({
            "reasoning": "Consulta sobre políticas institucionales.",
            "plan": [{"agent": "general_agent", "task": "Buscar política de verificación"}],
        })
        synth_json = json.dumps({
            "canal": "general_agent",
            "respuesta": "El plazo máximo es de 48 horas según el manual.",
            "charts": [],
            "recommended_actions": [],
            "follow_up_question": "",
        })
        sub_1 = AIMessage(
            content="",
            tool_calls=[{"name": "search_institutional_policies", "args": {"query": "verificacion critica"}, "id": "rag_1"}],
        )
        sub_2 = AIMessage(content="Según manual_emergencias.pdf, plazo máximo 48 horas.")
        sub_bound = MagicMock()
        sub_bound.invoke.side_effect = [sub_1, sub_2]
        sub_model = MagicMock()
        sub_model.bind_tools.return_value = sub_bound

        with (
            patch("agents.services.llm_client.LLMClientWrapper.invoke", side_effect=[sup_plan, synth_json]),
            patch("agents.services.llm_client.LLMClientWrapper.get_chat_models_ordered", return_value=[("groq", sub_model)]),
        ):
            from agents.graph.workflow import run_agents_workflow
            res = run_agents_workflow(
                message="¿Cuál es el plazo de verificación crítica?",
                user=self.admin_user,
            )

        self.assertTrue(len(res["meta"]["citations"]) >= 1)
        self.assertEqual(res["meta"]["citations"][0]["source"], "manual_emergencias.pdf")

    def test_conversations_crud_api_and_user_isolation(self):
        # Crear otro usuario autorizado para probar aislamiento por dueño
        other_admin = User.objects.create_user(
            username="other_admin",
            email="other_admin@fundacion.org",
            password="pass1234",
            role=self.admin_role,
        )

        self.client.force_authenticate(user=self.admin_user)
        created = self.client.post("/api/agents/conversations/", {"title": "Sesión Inicial"}, format="json")
        self.assertEqual(created.status_code, 201)
        conv_id = created.data["id"]

        # Agregar un mensaje y consultar detalle
        AgentMessage.objects.create(
            conversation_id=conv_id,
            sender=AgentMessage.Sender.USER,
            text="Mensaje guardado",
        )
        listed = self.client.get("/api/agents/conversations/")
        self.assertEqual(listed.status_code, 200)
        self.assertTrue(any(c["id"] == conv_id and c["message_count"] == 1 for c in listed.data["conversations"]))

        detail = self.client.get(f"/api/agents/conversations/{conv_id}/")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(len(detail.data["messages"]), 1)

        renamed = self.client.patch(f"/api/agents/conversations/{conv_id}/", {"title": "Sesión Renombrada"}, format="json")
        self.assertEqual(renamed.status_code, 200)
        self.assertEqual(renamed.data["title"], "Sesión Renombrada")

        # Otro usuario no debe poder leer ni borrar esta conversación (404)
        self.client.force_authenticate(user=other_admin)
        self.assertEqual(self.client.get(f"/api/agents/conversations/{conv_id}/").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/agents/conversations/{conv_id}/").status_code, 404)

        # El dueño sí puede eliminarla
        self.client.force_authenticate(user=self.admin_user)
        deleted = self.client.delete(f"/api/agents/conversations/{conv_id}/")
        self.assertEqual(deleted.status_code, 200)
        self.assertFalse(AgentConversation.objects.filter(id=conv_id).exists())

    def test_executive_report_ai_endpoint(self):
        # Voluntario sin permiso -> 403
        self.client.force_authenticate(user=self.volunteer_user)
        self.assertEqual(self.client.post("/api/agents/reports/executive/", {}, format="json").status_code, 403)

        self.client.force_authenticate(user=self.admin_user)

        # 1. Con respuesta LLM simulada
        fake_report_json = json.dumps({
            "title": "Informe Ejecutivo Test",
            "executive_summary": "Resumen validado con $1200 recaudados.",
            "key_highlights": ["Hito 1"],
            "risks_and_alerts": ["Riesgo 1"],
            "strategic_recommendations": [{"priority": "Alta", "area": "Campañas", "action": "Impulsar campaña."}],
        })
        with patch("agents.services.llm_client.LLMClientWrapper.invoke", return_value=fake_report_json):
            res_llm = self.client.post("/api/agents/reports/executive/", {"scope": "general"}, format="json")
        self.assertEqual(res_llm.status_code, 200)
        self.assertEqual(res_llm.data["narrative"]["title"], "Informe Ejecutivo Test")
        self.assertIn("kpis", res_llm.data)
        self.assertIn("campaigns", res_llm.data["tables"])

        # 2. Fallback determinista cuando el LLM falla
        with patch("agents.services.llm_client.LLMClientWrapper.invoke", side_effect=RuntimeError("offline")):
            res_fallback = self.client.post("/api/agents/reports/executive/", {"scope": "general"}, format="json")
        self.assertEqual(res_fallback.status_code, 200)
        self.assertIn("Fundación Unifranz", res_fallback.data["narrative"]["executive_summary"])
        self.assertTrue(len(res_fallback.data["narrative"]["strategic_recommendations"]) >= 1)

    def test_campaign_health_and_hitl_deadline_and_announcement(self):
        from campaigns.models import CampaignAnnouncement

        self.client.force_authenticate(user=self.admin_user)
        # GET salud general y detalle
        all_res = self.client.get("/api/agents/campaigns/health/")
        self.assertEqual(all_res.status_code, 200)
        self.assertEqual(all_res.data["count"], 1)

        detail = self.client.get(f"/api/agents/campaigns/{self.campaign.id}/health/")
        self.assertEqual(detail.status_code, 200)
        self.assertGreaterEqual(detail.data["risk_score"], 25)

        # POST genera propuestas HITL (extender cierre + comunicado urgente)
        prop_res = self.client.post(f"/api/agents/campaigns/{self.campaign.id}/health/", {}, format="json")
        self.assertEqual(prop_res.status_code, 201)
        self.assertGreaterEqual(prop_res.data["count"], 1)

        old_end = self.campaign.end_date
        for prop in prop_res.data["proposals"]:
            confirm = self.client.post(f"/api/agents/actions/{prop['id']}/confirm/", {}, format="json")
            self.assertEqual(confirm.status_code, 200)

        self.campaign.refresh_from_db()
        self.assertGreater(self.campaign.end_date, old_end)
        self.assertTrue(CampaignAnnouncement.objects.filter(campaign=self.campaign).exists())

    def test_campaign_plan_copilot_and_activity_matcher_hitl(self):
        from campaigns.models import CampaignActivity, ActivityVolunteer

        self.client.force_authenticate(user=self.admin_user)
        # 1. Generar plan con fallback determinista cuando el LLM no está disponible
        with patch("agents.services.llm_client.LLMClientWrapper.invoke", side_effect=RuntimeError("offline")):
            gen = self.client.post(f"/api/agents/campaigns/{self.campaign.id}/plan/", {"mode": "generate"}, format="json")
        self.assertEqual(gen.status_code, 200)
        self.assertEqual(gen.data["source"], "fallback")
        self.assertGreaterEqual(len(gen.data["activities"]), 1)

        # 2. Proponer plan vía HITL y aprobar para crear actividades reales
        prop = self.client.post(
            f"/api/agents/campaigns/{self.campaign.id}/plan/",
            {"mode": "propose", "plan": gen.data},
            format="json",
        )
        self.assertEqual(prop.status_code, 201)
        for p in prop.data["proposals"]:
            res = self.client.post(f"/api/agents/actions/{p['id']}/confirm/", {}, format="json")
            self.assertEqual(res.status_code, 200)

        activity = CampaignActivity.objects.filter(campaign=self.campaign).first()
        self.assertIsNotNone(activity)

        # 3. Matchmaker de voluntarios para la actividad + propuesta HITL de invitación
        matches = self.client.get(f"/api/agents/campaigns/activities/{activity.id}/volunteers/")
        self.assertEqual(matches.status_code, 200)
        self.assertGreaterEqual(matches.data["count"], 1)

        inv_prop = self.client.post(
            f"/api/agents/campaigns/activities/{activity.id}/volunteers/",
            {"volunteer_id": self.volunteer_user.id, "reason": "Match alto en pruebas"},
            format="json",
        )
        self.assertEqual(inv_prop.status_code, 201)
        self.assertEqual(inv_prop.data["count"], 1)

        pid = inv_prop.data["proposals"][0]["id"]
        confirm = self.client.post(f"/api/agents/actions/{pid}/confirm/", {}, format="json")
        self.assertEqual(confirm.status_code, 200)
        self.assertTrue(
            ActivityVolunteer.objects.filter(
                activity=activity,
                user=self.volunteer_user,
                status=ActivityVolunteer.Status.INVITED,
            ).exists()
        )

    def test_campaign_donations_coverage_and_attendance_audit(self):
        from django.utils import timezone
        from campaigns.models import CampaignActivity

        self.client.force_authenticate(user=self.admin_user)

        # 1. Cobertura de donaciones libres vs campaña rezagada
        AgentActionProposal.objects.filter(
            action_type=AgentActionProposal.ActionType.LINK_DONATION_TO_CAMPAIGN
        ).delete()
        cov = self.client.get("/api/agents/campaigns/donations-coverage/")
        self.assertEqual(cov.status_code, 200)
        self.assertGreaterEqual(len(cov.data["suggestions"]), 1)
        first = cov.data["suggestions"][0]
        self.assertEqual(first["donation_id"], self.donation.id)

        link_prop = self.client.post(
            "/api/agents/campaigns/donations-coverage/",
            {"donation_id": first["donation_id"], "campaign_id": first["campaign_id"]},
            format="json",
        )
        self.assertEqual(link_prop.status_code, 201)
        self.assertEqual(link_prop.data["count"], 1)

        # 2. Auditoría de asistencia en actividad próxima (<72h) con cupos vacíos
        CampaignActivity.objects.create(
            campaign=self.campaign,
            title="Brigada Urgente 24h",
            start_time=timezone.now() + timedelta(hours=12),
            end_time=timezone.now() + timedelta(hours=16),
            required_volunteers=6,
            status=CampaignActivity.ActivityStatus.PENDING,
        )
        audit = self.client.get(f"/api/agents/campaigns/attendance-audit/?campaign_id={self.campaign.id}")
        self.assertEqual(audit.status_code, 200)
        self.assertEqual(len(audit.data["upcoming"]), 1)
        self.assertTrue(audit.data["upcoming"][0]["flagged"])
        self.assertGreater(audit.data["upcoming"][0]["recruit_target"], 0)

    def test_inventory_triage_matching_and_hitl_delivery(self):
        from aid_requests.models import HelpRequest, HelpRequestItem, HelpRequestVerificationReport
        from donations.models import Donation, DonationItem, DonationTracking
        from users.models import Notification

        self.client.force_authenticate(user=self.admin_user)

        # Solicitud crítica verificada con familia numerosa y niños
        hr_critical = HelpRequest.objects.create(
            user=self.volunteer_user,
            title="Emergencia inundación zona sur",
            description="Necesitan frazadas y leche para niños",
            request_type=HelpRequest.RequestType.DISASTER_VICTIM,
            contact_name="María Pérez",
            contact_phone="70011223",
            ciudad="Cochabamba",
            direccion="Zona Sur Km 4",
            lat=-17.4300,
            lng=-66.1500,
            status=HelpRequest.Status.VERIFIED,
        )
        HelpRequestItem.objects.create(help_request=hr_critical, item_name="Frazadas", quantity=4)
        HelpRequestVerificationReport.objects.create(
            help_request=hr_critical,
            verifier=self.admin_user,
            who_receives="Familia Pérez (6 personas)",
            where_is_it="Zona Sur",
            why_donate="Pérdida por riada",
            is_verified_genuine=True,
            urgency_level=HelpRequestVerificationReport.UrgencyLevel.CRITICAL,
            household_size=6,
            vulnerable_groups=["children", "elderly"],
        )

        # Solicitud de menor prioridad pidiendo lo mismo (genera conflicto de escasez)
        hr_low = HelpRequest.objects.create(
            user=self.volunteer_user,
            title="Apoyo abrigo invierno",
            description="Frazadas para adulto",
            request_type=HelpRequest.RequestType.SUPPLIES,
            contact_name="Juan López",
            contact_phone="70099887",
            ciudad="Cochabamba",
            direccion="Zona Norte",
            lat=-17.3600,
            lng=-66.1600,
            status=HelpRequest.Status.PENDING,
        )
        HelpRequestItem.objects.create(help_request=hr_low, item_name="Frazadas", quantity=2)

        # Donación aceptada con frazadas
        don_blankets = Donation.objects.create(
            donor=self.admin_user,
            status=Donation.DonationStatus.ACCEPTED,
            destination_type=Donation.DestinationType.FOUNDATION,
            notes="Lote de frazadas abrigadas",
        )
        DonationItem.objects.create(donation=don_blankets, name="Frazadas polares", quantity=5)

        # 1. Triaje: hr_critical debe superar ampliamente a hr_low
        triage = self.client.get("/api/agents/inventory/triage/")
        self.assertEqual(triage.status_code, 200)
        self.assertGreaterEqual(triage.data["count"], 2)
        self.assertEqual(triage.data["requests"][0]["help_request_id"], hr_critical.id)
        self.assertGreater(
            triage.data["requests"][0]["vulnerability_score"],
            triage.data["requests"][1]["vulnerability_score"],
        )

        # 2. Emparejamiento y resolución de conflicto a favor del solicitante crítico
        matches = self.client.get(f"/api/agents/inventory/matches/?donation_id={don_blankets.id}")
        self.assertEqual(matches.status_code, 200)
        self.assertGreaterEqual(len(matches.data["matches"]), 1)
        top_match = matches.data["matches"][0]
        self.assertEqual(top_match["help_request_id"], hr_critical.id)
        self.assertGreaterEqual(len(matches.data["conflict_resolutions"]), 1)

        # 3. Propuesta HITL + Confirmación -> entrega real con tracking y notificación
        prop_res = self.client.post(
            "/api/agents/inventory/matches/",
            {
                "donation_id": don_blankets.id,
                "help_request_id": hr_critical.id,
                "mark_completed": True,
                "reason": "Prioridad crítica verificada.",
            },
            format="json",
        )
        self.assertEqual(prop_res.status_code, 201)
        self.assertEqual(prop_res.data["count"], 1)
        proposal_id = prop_res.data["proposals"][0]["id"]

        confirm_res = self.client.post(f"/api/agents/actions/{proposal_id}/confirm/", {}, format="json")
        self.assertEqual(confirm_res.status_code, 200)

        don_blankets.refresh_from_db()
        hr_critical.refresh_from_db()
        self.assertEqual(don_blankets.status, Donation.DonationStatus.DISTRIBUTED)
        self.assertEqual(hr_critical.status, HelpRequest.Status.COMPLETED)
        self.assertTrue(
            DonationTracking.objects.filter(donation=don_blankets, event="distributed").exists()
        )
        self.assertTrue(
            Notification.objects.filter(user=self.volunteer_user, title__icontains="Entrega asignada").exists()
        )

    def test_inventory_route_vrp_deficits_and_arbitration(self):
        from django.utils import timezone
        from aid_requests.models import HelpRequest, HelpRequestItem, HelpRequestVerificationReport
        from donations.models import Donation, DonationItem

        self.client.force_authenticate(user=self.admin_user)

        # 3 solicitudes georreferenciadas en orden subóptimo de creación para probar 2-opt
        coords = [
            (-17.4600, -66.1200, "Parada Lejana Sur"),
            (-17.3950, -66.1550, "Parada Centro Cerca"),
            (-17.4200, -66.1400, "Parada Intermedia"),
        ]
        hr_ids = []
        for idx, (lat, lng, title) in enumerate(coords):
            hr = HelpRequest.objects.create(
                user=self.volunteer_user,
                title=title,
                description="Requiere medicamentos e insumos",
                request_type=HelpRequest.RequestType.SUPPLIES,
                contact_name=f"Contacto {idx+1}",
                contact_phone="70000001",
                ciudad="Cochabamba",
                direccion=f"Calle {idx+1}",
                lat=lat,
                lng=lng,
                status=HelpRequest.Status.VERIFIED,
            )
            HelpRequestItem.objects.create(help_request=hr, item_name="Antibióticos pediátricos", quantity=3)
            HelpRequestVerificationReport.objects.create(
                help_request=hr,
                verifier=self.admin_user,
                who_receives="Hogar",
                where_is_it="Cochabamba",
                why_donate="Necesidad verificada",
                is_verified_genuine=True,
                urgency_level=HelpRequestVerificationReport.UrgencyLevel.HIGH,
                household_size=4,
                vulnerable_groups=["children"],
            )
            hr_ids.append(hr.id)

        # 1. Ruta VRP optimizada (Nearest Neighbor + 2-opt) + voluntario recomendado
        route_res = self.client.get(
            f"/api/agents/inventory/delivery-route/?city=Cochabamba&origin_lat=-17.3935&origin_lng=-66.1570"
        )
        self.assertEqual(route_res.status_code, 200)
        self.assertEqual(len(route_res.data["ordered_stops"]), 3)
        self.assertGreaterEqual(route_res.data["distance_saved_km"], 0)
        self.assertLessEqual(route_res.data["total_distance_km"], route_res.data["unoptimized_distance_km"])
        self.assertIsNotNone(route_res.data["recommended_volunteer"])

        # 2. Donación estancada hace 12 días + déficit de 'Antibióticos pediátricos'
        stagnant_don = Donation.objects.create(
            donor=self.admin_user,
            status=Donation.DonationStatus.ACCEPTED,
            destination_type=Donation.DestinationType.FOUNDATION,
            notes="Cajas de arroz en depósito",
        )
        DonationItem.objects.create(donation=stagnant_don, name="Arroz", quantity=10)
        Donation.objects.filter(pk=stagnant_don.pk).update(created_at=timezone.now() - timedelta(days=12))

        deficits_res = self.client.get("/api/agents/inventory/deficits/?stagnant_days=7")
        self.assertEqual(deficits_res.status_code, 200)
        self.assertGreaterEqual(deficits_res.data["deficits_count"], 1)
        self.assertGreaterEqual(deficits_res.data["stagnant_count"], 1)

        scan_res = self.client.post("/api/agents/inventory/deficits/", {"mode": "scan"}, format="json")
        self.assertEqual(scan_res.status_code, 200)
        self.assertGreaterEqual(scan_res.data["new_alerts_created"], 1)

        # 3. Árbitro Multi-Agente (aid_requests_agent vs campaigns_agent) + propuesta HITL
        med_don = Donation.objects.create(
            donor=self.admin_user,
            status=Donation.DonationStatus.ACCEPTED,
            destination_type=Donation.DestinationType.FOUNDATION,
            notes="Lote de antibióticos pediátricos",
        )
        DonationItem.objects.create(donation=med_don, name="Antibióticos pediátricos", quantity=6)

        arb_res = self.client.get("/api/agents/inventory/arbitrate/")
        self.assertEqual(arb_res.status_code, 200)
        med_decision = next((d for d in arb_res.data["decisions"] if d["donation_id"] == med_don.id), None)
        self.assertIsNotNone(med_decision)
        self.assertEqual(med_decision["recommended_destination"], "help_request")
        self.assertIn(med_decision["aid_request_bid"]["help_request_id"], hr_ids)

        arb_prop = self.client.post(
            "/api/agents/inventory/arbitrate/",
            {
                "donation_id": med_don.id,
                "target_type": "help_request",
                "target_id": med_decision["aid_request_bid"]["help_request_id"],
            },
            format="json",
        )
        self.assertEqual(arb_prop.status_code, 201)
        self.assertEqual(arb_prop.data["count"], 1)

    def test_help_request_verifier_dispatcher_risks_and_verification_route(self):
        from django.utils import timezone
        from aid_requests.models import HelpRequest, HelpRequestVerificationAssignment
        from users.models import Role, Permission, VolunteerProfile

        self.client.force_authenticate(user=self.admin_user)

        perm_verify, _ = Permission.objects.get_or_create(
            codename="verify_help_request", defaults={"name": "Verificar"}
        )
        sup_role, _ = Role.objects.get_or_create(name="Supervisor Campo")
        sup_role.permissions.add(perm_verify)

        sup_cbba = User.objects.create_user(
            username="sup_cbba",
            email="sup_cbba@fundacion.org",
            password="pass1234",
            role=sup_role,
        )
        VolunteerProfile.objects.create(user=sup_cbba, ciudad="Cochabamba", is_available=True)

        sup_lpz = User.objects.create_user(
            username="sup_lpz",
            email="sup_lpz@fundacion.org",
            password="pass1234",
            role=sup_role,
        )
        VolunteerProfile.objects.create(user=sup_lpz, ciudad="La Paz", is_available=True)

        # Dos solicitudes en Cochabamba muy cercanas y mismo teléfono (duplicado + SLA vencido)
        hr_a = HelpRequest.objects.create(
            user=self.volunteer_user,
            title="Ayuda víveres zona sud Cochabamba",
            description="Familia requiere arroz azúcar aceite",
            request_type=HelpRequest.RequestType.SUPPLIES,
            contact_name="Carlos Vega",
            contact_phone="77788899",
            ciudad="Cochabamba",
            direccion="Calle Jordán #12",
            lat=-17.3940,
            lng=-66.1560,
            status=HelpRequest.Status.PENDING,
        )
        HelpRequest.objects.filter(pk=hr_a.pk).update(created_at=timezone.now() - timedelta(hours=36))

        hr_b = HelpRequest.objects.create(
            user=self.volunteer_user,
            title="Ayuda víveres urgentes zona sud Cochabamba",
            description="Familia requiere arroz azúcar aceite",
            request_type=HelpRequest.RequestType.SUPPLIES,
            contact_name="Carlos V.",
            contact_phone="77788899",
            ciudad="Cochabamba",
            direccion="Calle Jordán #14",
            lat=-17.3942,
            lng=-66.1562,
            status=HelpRequest.Status.PENDING,
        )
        hr_sla = HelpRequest.objects.create(
            user=self.volunteer_user,
            title="Emergencia techo dañado sin asignar",
            description="Techo colapsado por lluvia",
            request_type=HelpRequest.RequestType.DISASTER_VICTIM,
            contact_name="Elena Quispe",
            contact_phone="79900112",
            ciudad="Cochabamba",
            direccion="Zona Sud Km 7",
            lat=-17.4350,
            lng=-66.1420,
            status=HelpRequest.Status.PENDING,
        )
        HelpRequest.objects.filter(pk=hr_sla.pk).update(created_at=timezone.now() - timedelta(hours=36))

        # Carga previa a sup_lpz para probar balanceo + ciudad
        HelpRequestVerificationAssignment.objects.create(
            help_request=hr_b,
            verifier=sup_lpz,
            assigned_by=self.admin_user,
            status=HelpRequestVerificationAssignment.AssignmentStatus.PENDING,
        )

        # 1. Agente Despachador de Verificadores recomienda a sup_cbba sobre sup_lpz
        ver_res = self.client.get(f"/api/agents/help-requests/{hr_a.id}/verifiers/")
        self.assertEqual(ver_res.status_code, 200)
        self.assertGreaterEqual(ver_res.data["count"], 2)
        self.assertEqual(ver_res.data["recommended"][0]["verifier_id"], sup_cbba.id)

        # Propuesta HITL y confirmación de asignación
        prop_res = self.client.post(
            f"/api/agents/help-requests/{hr_a.id}/verifiers/",
            {"verifier_id": sup_cbba.id, "reason": "Misma ciudad y sin carga pendiente."},
            format="json",
        )
        self.assertEqual(prop_res.status_code, 201)
        pid = prop_res.data["proposals"][0]["id"]
        confirm = self.client.post(f"/api/agents/actions/{pid}/confirm/", {}, format="json")
        self.assertEqual(confirm.status_code, 200)
        self.assertTrue(
            HelpRequestVerificationAssignment.objects.filter(help_request=hr_a, verifier=sup_cbba).exists()
        )

        # 2. Detector de Duplicados y Riesgos SLA
        risks_res = self.client.get("/api/agents/help-requests/risks/")
        self.assertEqual(risks_res.status_code, 200)
        self.assertGreaterEqual(risks_res.data["duplicates_count"], 1)
        self.assertGreaterEqual(risks_res.data["sla_breaches_count"], 1)

        scan_res = self.client.post("/api/agents/help-requests/risks/", {}, format="json")
        self.assertEqual(scan_res.status_code, 200)
        self.assertGreaterEqual(scan_res.data["new_alerts_created"], 1)

        # 3. Ruta de Verificación en Campo 2-opt
        route_res = self.client.get("/api/agents/help-requests/verification-route/?city=Cochabamba")
        self.assertEqual(route_res.status_code, 200)
        self.assertGreaterEqual(route_res.data["stops_count"], 2)
        self.assertLessEqual(route_res.data["total_distance_km"], route_res.data["unoptimized_distance_km"])

    def test_volunteer_intake_screening_risks_onboarding_and_hitl_approval(self):
        from django.utils import timezone
        from volunteer.models import VolunteerApplication
        from users.models import Role, VolunteerProfile

        self.client.force_authenticate(user=self.admin_user)
        Role.objects.get_or_create(name="Voluntario")
        inv_role, _ = Role.objects.get_or_create(name="Invitado")

        cand_strong = User.objects.create_user(
            username="cand_strong",
            email="cand_strong@fundacion.org",
            password="pass1234",
            role=inv_role,
        )
        cand_weak = User.objects.create_user(
            username="cand_weak",
            email="cand_weak@fundacion.org",
            password="pass1234",
            role=inv_role,
        )

        # Tarea activa en La Paz con cupos disponibles para probar demanda + onboarding
        Task.objects.create(
            title="Brigada de primeros auxilios La Paz",
            description="Apoyo sanitario en campamento urbano",
            location="Plaza Murillo",
            city="La Paz",
            required_volunteers=5,
            current_volunteers=1,
            priority=Task.Priority.HIGH,
            status=Task.Status.OPEN,
            created_by=self.admin_user,
        )

        # La Paz tiene tarea activa arriba requiring voluntarios en La Paz
        app_strong = VolunteerApplication.objects.create(
            user=cand_strong,
            nombre="Sofía",
            apellido="Rojas",
            ci="8881112",
            telefono="71112233",
            fecha_nacimiento="1998-03-10",
            genero="Femenino",
            ciudad="La Paz",
            ocupacion="Enfermera de emergencias",
            direccion="Zona Centro",
            disponibilidad="Fines de semana",
            experiencia="3 años en brigadas médicas de primeros auxilios y logística humanitaria en campañas.",
            motivacion="Quiero aportar mis conocimientos en primeros auxilios y organización comunitaria en La Paz.",
            contacto_emergencia="Luis Rojas",
            telefono_emergencia="71119999",
            accepted_terms=True,
            accepted_verification=True,
            status=VolunteerApplication.Status.PENDING,
        )
        VolunteerApplication.objects.filter(pk=app_strong.pk).update(
            created_at=timezone.now() - timedelta(hours=60)
        )

        app_weak = VolunteerApplication.objects.create(
            user=cand_weak,
            nombre="Pedro",
            apellido="Salazar",
            ci="8882223",
            telefono="70001122",
            fecha_nacimiento="2001-07-01",
            genero="Masculino",
            ciudad="Tarija",
            ocupacion="Sin ocupación",
            direccion="Centro",
            disponibilidad="Noche",
            experiencia="Nada",
            motivacion="Ayudar",
            contacto_emergencia="",
            telefono_emergencia="",
            salud="Asma leve en esfuerzos prolongados",
            accepted_terms=False,
            accepted_verification=False,
            status=VolunteerApplication.Status.PENDING,
        )

        # 1. Ranking de idoneidad: Sofía supera claramente a Pedro
        rank_res = self.client.get("/api/agents/volunteers/intake-ranking/")
        self.assertEqual(rank_res.status_code, 200)
        self.assertGreaterEqual(rank_res.data["count"], 2)
        self.assertEqual(rank_res.data["applications"][0]["application_id"], app_strong.id)
        self.assertGreater(
            rank_res.data["applications"][0]["suitability_score"],
            rank_res.data["applications"][1]["suitability_score"],
        )

        # 2. Onboarding: Sofía matchea tareas/actividades abiertas en La Paz
        onb_res = self.client.get(f"/api/agents/volunteers/applications/{app_strong.id}/onboarding/")
        self.assertEqual(onb_res.status_code, 200)
        self.assertGreaterEqual(onb_res.data["matches_count"], 1)

        # 3. Riesgos, salud y SLA (>48h) + escáner proactivo
        risks_res = self.client.get("/api/agents/volunteers/intake-risks/?sla_hours=48")
        self.assertEqual(risks_res.status_code, 200)
        self.assertGreaterEqual(risks_res.data["sla_breaches_count"], 1)
        self.assertGreaterEqual(risks_res.data["health_alerts_count"], 1)
        self.assertGreaterEqual(risks_res.data["doc_alerts_count"], 1)

        scan_res = self.client.post("/api/agents/volunteers/intake-risks/", {}, format="json")
        self.assertEqual(scan_res.status_code, 200)
        self.assertGreaterEqual(scan_res.data["new_alerts_created"], 1)

        # 4. Propuesta HITL de aprobación y confirmación real
        prop_res = self.client.post(
            "/api/agents/volunteers/intake-ranking/",
            {"application_id": app_strong.id, "reason": "Perfil sanitario compatible con demanda en La Paz."},
            format="json",
        )
        self.assertEqual(prop_res.status_code, 201)
        pid = prop_res.data["proposals"][0]["id"]
        confirm = self.client.post(f"/api/agents/actions/{pid}/confirm/", {}, format="json")
        self.assertEqual(confirm.status_code, 200)

        app_strong.refresh_from_db()
        cand_strong.refresh_from_db()
        self.assertEqual(app_strong.status, VolunteerApplication.Status.APPROVED)
        self.assertEqual(cand_strong.role.name, "Voluntario")
        self.assertTrue(VolunteerProfile.objects.filter(user=cand_strong, ciudad="La Paz").exists())

    def test_solicitudes_queue_conflicts_risks_and_hitl_approval(self):
        from django.utils import timezone
        from campaigns.models import CampaignActivity, ActivityVolunteer
        from users.models import Notification

        self.client.force_authenticate(user=self.admin_user)
        now = timezone.now()

        act_target = CampaignActivity.objects.create(
            campaign=self.campaign,
            title="Armado Canastas Mañana",
            start_time=now + timedelta(hours=20),
            end_time=now + timedelta(hours=24),
            required_volunteers=2,
        )
        act_overlap = CampaignActivity.objects.create(
            campaign=self.campaign,
            title="Actividad Simultánea",
            start_time=now + timedelta(hours=21),
            end_time=now + timedelta(hours=23),
            required_volunteers=3,
        )

        # Candidato libre (recomendable) vs candidato con conflicto horario
        vol_free = User.objects.create_user(
            username="vol_free", email="vol_free@fundacion.org", password="pass1234", role=self.vol_role
        )
        # volunteer_user ya está aprobado en actividad simultánea
        ActivityVolunteer.objects.create(
            activity=act_overlap, user=self.volunteer_user, status=ActivityVolunteer.Status.APPROVED
        )

        av_conflict = ActivityVolunteer.objects.create(
            activity=act_target, user=self.volunteer_user, status=ActivityVolunteer.Status.APPLIED
        )
        av_free = ActivityVolunteer.objects.create(
            activity=act_target, user=vol_free, status=ActivityVolunteer.Status.APPLIED
        )
        ActivityVolunteer.objects.filter(pk=av_free.pk).update(applied_at=now - timedelta(hours=60))

        # 1. Cola óptima detecta conflicto horario y recomienda solo a vol_free
        q_res = self.client.get(f"/api/agents/solicitudes/queue/?activity_id={act_target.id}")
        self.assertEqual(q_res.status_code, 200)
        self.assertEqual(q_res.data["activities_count"], 1)
        queue = q_res.data["queues"][0]
        self.assertIn(av_free.id, queue["optimal_recommended_ids"])
        self.assertNotIn(av_conflict.id, queue["optimal_recommended_ids"])

        # 2. Riesgos: detecta actividad próxima (<72h), postulación >48h y conflicto horario + escáner
        r_res = self.client.get("/api/agents/solicitudes/risks/?horizon_hours=72&stale_hours=48")
        self.assertEqual(r_res.status_code, 200)
        self.assertGreaterEqual(r_res.data["urgent_count"], 1)
        self.assertGreaterEqual(r_res.data["stale_count"], 1)
        self.assertGreaterEqual(r_res.data["conflicts_count"], 1)

        scan_res = self.client.post("/api/agents/solicitudes/risks/", {}, format="json")
        self.assertEqual(scan_res.status_code, 200)
        self.assertGreaterEqual(scan_res.data["new_alerts_created"], 1)

        # 3. Propuesta HITL + Confirmación -> aprueba av_free, actualiza assigned_volunteers y notifica
        p_res = self.client.post(
            "/api/agents/solicitudes/queue/",
            {"activity_volunteer_id": av_free.id, "reason": "Sin conflicto horario."},
            format="json",
        )
        self.assertEqual(p_res.status_code, 201)
        pid = p_res.data["proposals"][0]["id"]
        confirm = self.client.post(f"/api/agents/actions/{pid}/confirm/", {}, format="json")
        self.assertEqual(confirm.status_code, 200)

        av_free.refresh_from_db()
        act_target.refresh_from_db()
        self.assertEqual(av_free.status, ActivityVolunteer.Status.APPROVED)
        self.assertEqual(act_target.assigned_volunteers, 1)
        self.assertTrue(
            Notification.objects.filter(user=vol_free, title__icontains="Postulación aprobada").exists()
        )

"""
Herramientas reales (@tool) para el Agente ReAct en LangGraph (Nivel 3 + Nivel 4).
Cada herramienta acepta parámetros dinámicos que el LLM elige según la consulta,
valida permisos RBAC del usuario y, para operaciones de escritura, crea propuestas
Human-in-the-Loop (AgentActionProposal) que requieren confirmación humana.
"""
import json
from datetime import date, timedelta
from typing import Optional
from django.db.models import Sum, Count, Q
from django.contrib.auth import get_user_model
from langchain_core.tools import tool

from donations.models import Donation
from users.models import VolunteerProfile, Skill, UserSkill
from campaigns.models import Campaign
from aid_requests.models import HelpRequest
from task.models import Task
from agents.models import AgentActionProposal, AgentProactiveAlert
from agents.services.embeddings import EmbeddingsService
from agents.services.action_executor import create_action_proposal, serialize_proposal

User = get_user_model()


def _has_any_perm(user, perms: list) -> bool:
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if getattr(user, "is_superuser", False):
        return True
    return any(user.has_perm(p) for p in perms)


def build_tools_for_context(
    user=None,
    conversation=None,
    created_proposals_collector: list = None,
    citations_collector: list = None,
):
    """
    Construye dinámicamente la lista de herramientas `@tool` permitidas para el usuario actual.
    `created_proposals_collector` recolecta las propuestas de acción creadas durante este turno
    y `citations_collector` recolecta las citas RAG verificables consultadas.
    """
    if created_proposals_collector is None:
        created_proposals_collector = []
    if citations_collector is None:
        citations_collector = []

    is_admin_or_coord = _has_any_perm(
        user,
        [
            "view_admin_dashboard",
            "manage_donations",
            "manage_campaigns",
            "manage_tasks",
            "manage_help_requests",
            "manage_volunteers",
            "use_ai_agent",
        ],
    )

    tools = []

    # =========================================================================
    # NIVEL 3: HERRAMIENTAS DE CONSULTA Y ANÁLISIS PARAMETRIZABLES
    # =========================================================================

    @tool
    def search_institutional_policies(query: str) -> str:
        """
        Busca en los manuales, políticas y documentos institucionales de la Fundación Unifranz (RAG).
        Úsala para dudas sobre reglas de voluntariado, plazos de aprobación, ética o recepción de donaciones.
        """
        rag = EmbeddingsService()
        hits = rag.search_knowledge_structured(query, limit=3)
        if not hits:
            return "No se encontró información relevante en los manuales de la fundación para esta consulta."

        seen_ids = {c.get("doc_id") for c in citations_collector}
        for h in hits:
            if h["doc_id"] not in seen_ids:
                seen_ids.add(h["doc_id"])
                citations_collector.append({
                    "doc_id": h["doc_id"],
                    "title": h["title"],
                    "source": h["source"],
                    "snippet": h["snippet"],
                    "score": h["score"],
                    "method": h["method"],
                })

        return "\n\n---\n\n".join(
            f"[Fuente: {h['source']} | {h['title']} | Método: {h['method']} | Score: {h['score']}]\n"
            f"Contenido: {h['content']}"
            for h in hits
        )

    tools.append(search_institutional_policies)

    @tool
    def search_campaigns(
        status: Optional[str] = None,
        city: Optional[str] = None,
        category: Optional[str] = None,
        only_lagging: bool = False,
        limit: int = 10,
    ) -> str:
        """
        Consulta campañas de recaudación con filtros opcionales.
        - status: 'draft', 'active', 'paused', 'finished' (o vacío para activas).
        - city: filtrar por ciudad (ej. 'La Paz', 'Cochabamba').
        - category: filtrar por categoría (ej. 'Salud', 'Educación').
        - only_lagging: True para mostrar solo campañas con <50% de avance o próximas a cerrar.
        """
        qs = Campaign.objects.all().order_by("-created_at")
        if status:
            qs = qs.filter(status=status)
        else:
            qs = qs.filter(status__in=["active", "draft", "paused"])
        if city:
            qs = qs.filter(city__icontains=city)
        if category:
            qs = qs.filter(category__icontains=category)

        today = date.today()
        items = []
        for c in qs[: max(1, min(limit, 25))]:
            goal = float(c.goal_amount or 0)
            raised = float(c.collected_amount or 0)
            pct = round((raised / goal * 100), 1) if goal > 0 else 0.0
            days_left = (c.end_date - today).days if c.end_date else None
            is_lagging = (goal > 0 and pct < 50.0) or (days_left is not None and 0 <= days_left <= 10 and pct < 80.0)
            if only_lagging and not is_lagging:
                continue
            items.append({
                "id": c.id,
                "title": c.title,
                "status": c.status,
                "city": c.city or "General",
                "category": c.category or "Sin categoría",
                "goal_amount": goal,
                "collected_amount": raised,
                "progress_pct": pct,
                "end_date": str(c.end_date) if c.end_date else None,
                "days_left": days_left,
                "is_lagging": is_lagging,
            })

        return json.dumps({"count": len(items), "campaigns": items}, ensure_ascii=False)

    tools.append(search_campaigns)

    if is_admin_or_coord:
        @tool
        def search_donations(
            status: Optional[str] = None,
            donor_email: Optional[str] = None,
            campaign_id: Optional[int] = None,
            min_amount: Optional[float] = None,
            limit: int = 10,
        ) -> str:
            """
            Busca y analiza donaciones registradas con filtros dinámicos.
            - status: 'pending', 'received', 'accepted', 'rejected', 'distributed', 'cancelled'.
            - donor_email: buscar por email parcial del donante.
            - campaign_id: filtrar donaciones de una campaña específica.
            - min_amount: monto mínimo en dinero.
            Retorna totales agregados, conteo por estado y detalle de donaciones coincidentes.
            """
            qs = Donation.objects.select_related("donor", "campaign").prefetch_related("items").order_by("-created_at")
            if status:
                qs = qs.filter(status=status)
            if donor_email:
                qs = qs.filter(donor__email__icontains=donor_email)
            if campaign_id:
                qs = qs.filter(campaign_id=campaign_id)
            if min_amount is not None:
                qs = qs.filter(money_amount__gte=min_amount)

            totals = {
                "total_received_money": float(
                    Donation.objects.filter(status="received").aggregate(t=Sum("money_amount"))["t"] or 0
                ),
                "total_pending_money": float(
                    Donation.objects.filter(status="pending").aggregate(t=Sum("money_amount"))["t"] or 0
                ),
                "filtered_money": float(qs.aggregate(t=Sum("money_amount"))["t"] or 0),
                "filtered_count": qs.count(),
                "by_status": {
                    row["status"]: row["count"]
                    for row in Donation.objects.values("status").annotate(count=Count("id"))
                },
            }

            donations_list = []
            for d in qs[: max(1, min(limit, 25))]:
                donations_list.append({
                    "id": d.id,
                    "donor_email": d.donor.email,
                    "status": d.status,
                    "money_amount": float(d.money_amount or 0),
                    "campaign": d.campaign.title if d.campaign else None,
                    "campaign_id": d.campaign_id,
                    "requires_pickup": d.requires_pickup,
                    "items": [{"name": it.name, "quantity": it.quantity, "condition": it.condition} for it in d.items.all()],
                    "created_at": d.created_at.strftime("%Y-%m-%d"),
                })

            return json.dumps({"summary": totals, "donations": donations_list}, ensure_ascii=False)

        tools.append(search_donations)

        @tool
        def search_volunteers(
            city: Optional[str] = None,
            skill_name: Optional[str] = None,
            available_only: bool = False,
            limit: int = 10,
        ) -> str:
            """
            Busca voluntarios y estadísticas globales de usuarios por rol.
            - city: filtrar por ciudad (ej. 'La Paz', 'Santa Cruz', 'Cochabamba').
            - skill_name: filtrar por habilidad (ej. 'Primeros Auxilios', 'Logística').
            - available_only: True para traer solo voluntarios actualmente disponibles.
            """
            qs = VolunteerProfile.objects.select_related("user", "user__role").filter(
                user__role__name__iexact="Voluntario"
            )
            if city:
                qs = qs.filter(ciudad__icontains=city)
            if available_only:
                qs = qs.filter(is_available=True)
            if skill_name:
                matching_user_ids = UserSkill.objects.filter(
                    skill__name__icontains=skill_name
                ).values_list("user_id", flat=True)
                qs = qs.filter(user_id__in=matching_user_ids)

            qs = qs.order_by("-total_hours", "-experience_level")

            role_breakdown = {
                (r["role__name"] or "Sin Rol"): r["count"]
                for r in User.objects.values("role__name").annotate(count=Count("id"))
            }

            vols = []
            for vp in qs[: max(1, min(limit, 25))]:
                skills = [us.skill.name for us in vp.user.skills.select_related("skill").all()]
                vols.append({
                    "user_id": vp.user_id,
                    "email": vp.user.email,
                    "username": vp.user.username,
                    "city": vp.ciudad,
                    "is_available": vp.is_available,
                    "experience_level": vp.experience_level,
                    "total_hours": vp.total_hours,
                    "skills": skills,
                })

            top_skills = list(
                Skill.objects.annotate(count=Count("userskill")).order_by("-count").values("name", "count")[:6]
            )

            return json.dumps({
                "global_users_total": User.objects.count(),
                "users_by_role": role_breakdown,
                "matching_volunteers_count": qs.count(),
                "top_skills": top_skills,
                "volunteers": vols,
            }, ensure_ascii=False)

        tools.append(search_volunteers)

        @tool
        def search_tasks(
            status: Optional[str] = None,
            priority: Optional[str] = None,
            city: Optional[str] = None,
            campaign_id: Optional[int] = None,
            limit: int = 10,
        ) -> str:
            """
            Consulta tareas de voluntariado activas o filtradas.
            - status: 'open', 'in_progress', 'full', 'completed', 'cancelled'.
            - priority: 'low', 'medium', 'high', 'urgent'.
            - city: filtrar por ciudad.
            - campaign_id: filtrar por campaña asociada.
            """
            qs = Task.objects.filter(is_deleted=False).prefetch_related("required_skills").order_by("-created_at")
            if status:
                qs = qs.filter(status=status)
            if priority:
                qs = qs.filter(priority=priority)
            if city:
                qs = qs.filter(city__icontains=city)
            if campaign_id:
                qs = qs.filter(campaign_id=campaign_id)

            tasks_list = []
            for t in qs[: max(1, min(limit, 25))]:
                tasks_list.append({
                    "id": t.id,
                    "title": t.title,
                    "city": t.city or "Cualquiera",
                    "status": t.status,
                    "priority": t.priority,
                    "required_volunteers": t.required_volunteers,
                    "current_volunteers": t.current_volunteers,
                    "volunteers_needed": max(0, t.required_volunteers - t.current_volunteers),
                    "required_skills": [s.name for s in t.required_skills.all()],
                    "campaign_id": t.campaign_id,
                    "deadline": t.deadline.strftime("%Y-%m-%d") if t.deadline else None,
                })

            return json.dumps({"count": qs.count(), "tasks": tasks_list}, ensure_ascii=False)

        tools.append(search_tasks)

        @tool
        def search_help_requests(
            status: Optional[str] = None,
            ciudad: Optional[str] = None,
            request_type: Optional[str] = None,
            urgency: Optional[str] = None,
            limit: int = 10,
        ) -> str:
            """
            Busca solicitudes de ayuda humanitaria de beneficiarios con filtros opcionales.
            - status: 'pending', 'assigned', 'verified', 'rejected', 'completed'.
            - ciudad: ciudad del beneficiario.
            - request_type: 'volunteers', 'supplies', 'disaster_victim', 'other'.
            - urgency: 'low', 'medium', 'high', 'critical' (según reporte de verificación).
            """
            qs = HelpRequest.objects.prefetch_related("items").select_related("verification_report").order_by("-created_at")
            if status:
                qs = qs.filter(status=status)
            if ciudad:
                qs = qs.filter(ciudad__icontains=ciudad)
            if request_type:
                qs = qs.filter(request_type=request_type)
            if urgency:
                qs = qs.filter(verification_report__urgency_level=urgency)

            by_status = {
                row["status"]: row["count"]
                for row in HelpRequest.objects.values("status").annotate(count=Count("id"))
            }

            reqs = []
            for hr in qs[: max(1, min(limit, 25))]:
                report = getattr(hr, "verification_report", None)
                reqs.append({
                    "id": hr.id,
                    "title": hr.title,
                    "contact_name": hr.contact_name,
                    "ciudad": hr.ciudad,
                    "status": hr.status,
                    "request_type": hr.request_type,
                    "urgency_level": report.urgency_level if report else "sin_verificar",
                    "recommendation": report.recommendation if report else None,
                    "items": [{"name": it.item_name, "quantity": it.quantity, "unit": it.unit} for it in hr.items.all()],
                    "created_at": hr.created_at.strftime("%Y-%m-%d"),
                })

            return json.dumps({
                "total_all": HelpRequest.objects.count(),
                "by_status": by_status,
                "filtered_count": qs.count(),
                "help_requests": reqs,
            }, ensure_ascii=False)

        tools.append(search_help_requests)

        @tool
        def match_volunteers_for_task(task_id: int) -> str:
            """
            Evalúa y rankea los mejores voluntarios disponibles para una tarea específica (por task_id)
            usando el motor de scoring real (ubicación, habilidades y experiencia).
            """
            task = Task.objects.filter(id=task_id, is_deleted=False).first()
            if not task:
                return json.dumps({"error": f"La tarea #{task_id} no existe."}, ensure_ascii=False)

            volunteers = User.objects.filter(
                role__name__iexact="Voluntario",
                profile__is_available=True,
            ).select_related("profile").prefetch_related("skills__skill")

            from task.agents import VolunteerMatchmakerAgent
            agent = VolunteerMatchmakerAgent(task, volunteers, is_campaign_activity=False)
            # Evitar llamadas LLM síncronas extra aquí porque el ReAct agent ya redactará la explicación
            scored = []
            for v in volunteers:
                score, reasons = agent._score_volunteer(v)
                scored.append({
                    "user_id": v.id,
                    "email": v.email,
                    "username": v.username,
                    "city": v.profile.ciudad if hasattr(v, "profile") else None,
                    "score": score,
                    "is_recommended": score >= 60,
                    "reasons": reasons,
                })
            scored.sort(key=lambda x: x["score"], reverse=True)

            return json.dumps({
                "task": {
                    "id": task.id,
                    "title": task.title,
                    "city": task.city,
                    "required_skills": [s.name for s in task.required_skills.all()],
                },
                "top_candidates": scored[:6],
            }, ensure_ascii=False)

        tools.append(match_volunteers_for_task)

        @tool
        def match_resources_for_help_request(help_request_id: int) -> str:
            """
            Cruza una solicitud de ayuda (por help_request_id) con las donaciones en especie recibidas
            y fondos monetarios disponibles para recomendar cómo cubrirla.
            """
            hr = HelpRequest.objects.prefetch_related("items").filter(id=help_request_id).first()
            if not hr:
                return json.dumps({"error": f"La solicitud #{help_request_id} no existe."}, ensure_ascii=False)

            hr_items = list(hr.items.all())
            available_donations = Donation.objects.filter(status__in=["received", "accepted"]).prefetch_related("items")

            matches = []
            for donation in available_donations:
                for d_item in donation.items.all():
                    for hr_item in hr_items:
                        if (
                            hr_item.item_name.lower() in d_item.name.lower()
                            or d_item.name.lower() in hr_item.item_name.lower()
                        ):
                            matches.append({
                                "donation_id": donation.id,
                                "donation_item": d_item.name,
                                "quantity": d_item.quantity,
                                "condition": d_item.condition,
                                "matches_need": hr_item.item_name,
                            })

            available_funds = float(
                Donation.objects.filter(status="received", campaign__isnull=True).aggregate(
                    t=Sum("money_amount")
                )["t"] or 0
            )

            return json.dumps({
                "help_request": {
                    "id": hr.id,
                    "title": hr.title,
                    "beneficiary": hr.contact_name,
                    "ciudad": hr.ciudad,
                    "items_needed": [{"name": it.item_name, "quantity": it.quantity} for it in hr_items],
                },
                "matching_in_kind_donations": matches[:10],
                "unallocated_monetary_funds": available_funds,
            }, ensure_ascii=False)

        tools.append(match_resources_for_help_request)

        @tool
        def get_proactive_alerts(only_unresolved: bool = True) -> str:
            """
            Consulta las alertas proactivas generadas automáticamente por el sistema (Nivel 5),
            tales como solicitudes críticas pendientes, campañas rezagadas o donaciones urgentes.
            """
            qs = AgentProactiveAlert.objects.all()
            if only_unresolved:
                qs = qs.filter(is_resolved=False)

            alerts = []
            for a in qs[:10]:
                alerts.append({
                    "id": a.id,
                    "severity": a.severity,
                    "category": a.category,
                    "title": a.title,
                    "summary": a.summary,
                    "target_route": a.target_route,
                    "proposal_id": a.recommended_action_proposal_id,
                    "created_at": a.created_at.strftime("%Y-%m-%d %H:%M"),
                })

            return json.dumps({"count": len(alerts), "alerts": alerts}, ensure_ascii=False)

        tools.append(get_proactive_alerts)

    # =========================================================================
    # NIVEL 4: HERRAMIENTAS DE ACCIÓN REAL CON HUMAN-IN-THE-LOOP (PROPUESTAS)
    # =========================================================================

    if _has_any_perm(user, ["manage_tasks", "view_admin_dashboard"]):
        @tool
        def propose_assign_volunteer_to_task(task_id: int, volunteer_email: str, reason: str) -> str:
            """
            Propone invitar/asignar un voluntario a una tarea específica.
            NO modifica la base de datos de inmediato: crea una propuesta pendiente que el usuario
            deberá confirmar en el chat antes de ejecutarse.
            """
            task = Task.objects.filter(id=task_id, is_deleted=False).first()
            if not task:
                return json.dumps({"error": f"No existe la tarea #{task_id}."})
            volunteer = User.objects.filter(email=volunteer_email).first()
            if not volunteer:
                return json.dumps({"error": f"No existe un usuario con email '{volunteer_email}'."})

            proposal = create_action_proposal(
                action_type=AgentActionProposal.ActionType.ASSIGN_VOLUNTEER_TO_TASK,
                title=f"Invitar a {volunteer.email} a la tarea #{task.id} ('{task.title}')",
                description=reason,
                payload={"task_id": task.id, "volunteer_email": volunteer.email, "reason": reason},
                requested_by=user,
                conversation=conversation,
            )
            created_proposals_collector.append(serialize_proposal(proposal))
            return json.dumps({
                "status": "proposal_created",
                "proposal_id": proposal.id,
                "message": "Propuesta creada. Pide al usuario que confirme mediante el botón en el chat.",
            }, ensure_ascii=False)

        @tool
        def propose_create_task(
            title: str,
            description: str,
            city: str = "",
            required_volunteers: int = 3,
            priority: str = "medium",
            campaign_id: Optional[int] = None,
        ) -> str:
            """
            Propone crear una nueva tarea de voluntariado en el sistema.
            Queda pendiente de confirmación del usuario en el chat antes de crearse.
            """
            proposal = create_action_proposal(
                action_type=AgentActionProposal.ActionType.CREATE_TASK_DRAFT,
                title=f"Crear tarea: {title}",
                description=f"Prioridad: {priority} | Voluntarios: {required_volunteers} | Ciudad: {city or 'General'}. {description[:180]}",
                payload={
                    "title": title,
                    "description": description,
                    "city": city,
                    "required_volunteers": max(1, int(required_volunteers)),
                    "priority": priority,
                    "campaign_id": campaign_id,
                },
                requested_by=user,
                conversation=conversation,
            )
            created_proposals_collector.append(serialize_proposal(proposal))
            return json.dumps({
                "status": "proposal_created",
                "proposal_id": proposal.id,
                "message": "Propuesta de creación de tarea lista para confirmación humana.",
            }, ensure_ascii=False)

        tools.extend([propose_assign_volunteer_to_task, propose_create_task])

    if _has_any_perm(user, ["manage_help_requests", "view_admin_dashboard"]):
        @tool
        def propose_update_help_request_status(help_request_id: int, new_status: str, reason: str) -> str:
            """
            Propone cambiar el estado de una solicitud de ayuda ('pending', 'assigned', 'verified', 'rejected', 'completed').
            Requiere confirmación humana en el chat antes de ejecutarse.
            """
            hr = HelpRequest.objects.filter(id=help_request_id).first()
            if not hr:
                return json.dumps({"error": f"No existe la solicitud de ayuda #{help_request_id}."})

            proposal = create_action_proposal(
                action_type=AgentActionProposal.ActionType.UPDATE_HELP_REQUEST_STATUS,
                title=f"Cambiar solicitud #{hr.id} ('{hr.title}') a estado '{new_status}'",
                description=reason,
                payload={"help_request_id": hr.id, "new_status": new_status, "reason": reason},
                requested_by=user,
                conversation=conversation,
            )
            created_proposals_collector.append(serialize_proposal(proposal))
            return json.dumps({
                "status": "proposal_created",
                "proposal_id": proposal.id,
                "message": "Propuesta de cambio de estado lista para confirmación.",
            }, ensure_ascii=False)

        @tool
        def propose_assign_verifier(help_request_id: int, verifier_email: str, reason: str) -> str:
            """
            Propone asignar un verificador/voluntario para realizar la visita en sitio de una solicitud de ayuda.
            Requiere confirmación humana antes de ejecutarse.
            """
            hr = HelpRequest.objects.filter(id=help_request_id).first()
            if not hr:
                return json.dumps({"error": f"No existe la solicitud #{help_request_id}."})
            verifier = User.objects.filter(email=verifier_email).first()
            if not verifier:
                return json.dumps({"error": f"No existe el usuario '{verifier_email}'."})

            proposal = create_action_proposal(
                action_type=AgentActionProposal.ActionType.ASSIGN_VERIFIER_TO_HELP_REQUEST,
                title=f"Asignar verificador {verifier.email} a solicitud #{hr.id}",
                description=reason,
                payload={"help_request_id": hr.id, "verifier_email": verifier.email, "reason": reason},
                requested_by=user,
                conversation=conversation,
            )
            created_proposals_collector.append(serialize_proposal(proposal))
            return json.dumps({
                "status": "proposal_created",
                "proposal_id": proposal.id,
                "message": "Propuesta de asignación de verificador creada para confirmación.",
            }, ensure_ascii=False)

        tools.extend([propose_update_help_request_status, propose_assign_verifier])

    if _has_any_perm(user, ["manage_donations", "view_admin_dashboard"]):
        @tool
        def propose_link_donation_to_campaign(donation_id: int, campaign_id: int, reason: str) -> str:
            """
            Propone vincular una donación existente a una campaña activa específica.
            Requiere confirmación humana antes de ejecutarse.
            """
            donation = Donation.objects.filter(id=donation_id).first()
            if not donation:
                return json.dumps({"error": f"No existe la donación #{donation_id}."})
            campaign = Campaign.objects.filter(id=campaign_id).first()
            if not campaign:
                return json.dumps({"error": f"No existe la campaña #{campaign_id}."})

            proposal = create_action_proposal(
                action_type=AgentActionProposal.ActionType.LINK_DONATION_TO_CAMPAIGN,
                title=f"Vincular donación #{donation.id} a campaña '{campaign.title}'",
                description=reason,
                payload={"donation_id": donation.id, "campaign_id": campaign.id, "reason": reason},
                requested_by=user,
                conversation=conversation,
            )
            created_proposals_collector.append(serialize_proposal(proposal))
            return json.dumps({
                "status": "proposal_created",
                "proposal_id": proposal.id,
                "message": "Propuesta de vinculación lista para confirmación humana.",
            }, ensure_ascii=False)

        tools.append(propose_link_donation_to_campaign)

    if is_admin_or_coord:
        @tool
        def propose_send_notification(
            recipient_email: str,
            title: str,
            message: str,
            notification_type: str = "info",
        ) -> str:
            """
            Propone enviar una notificación interna a un usuario (voluntario, coordinador o beneficiario).
            Requiere confirmación humana antes de enviarse.
            """
            recipient = User.objects.filter(email=recipient_email).first()
            if not recipient:
                return json.dumps({"error": f"No existe un usuario con email '{recipient_email}'."})

            proposal = create_action_proposal(
                action_type=AgentActionProposal.ActionType.SEND_NOTIFICATION,
                title=f"Enviar notificación a {recipient.email}: {title}",
                description=message,
                payload={
                    "recipient_email": recipient.email,
                    "title": title,
                    "message": message,
                    "notification_type": notification_type,
                },
                requested_by=user,
                conversation=conversation,
            )
            created_proposals_collector.append(serialize_proposal(proposal))
            return json.dumps({
                "status": "proposal_created",
                "proposal_id": proposal.id,
                "message": "Propuesta de notificación creada para confirmación.",
            }, ensure_ascii=False)

        tools.append(propose_send_notification)

    # Herramientas especializadas del módulo /campaigns
    if _has_any_perm(user, ["manage_campaigns", "manage_activities", "view_admin_dashboard"]):
        @tool
        def analyze_campaign_health(campaign_id: int) -> str:
            """
            Evalúa la salud operativa y riesgo de incumplimiento (0-100) de una campaña activa:
            proyección de recaudación al cierre, cobertura de voluntarios y actividades próximas en riesgo.
            """
            from agents.services.campaign_agents import compute_campaign_health
            camp = Campaign.objects.filter(id=campaign_id).first()
            if not camp:
                return json.dumps({"error": f"No existe la campaña #{campaign_id}."})
            return json.dumps(compute_campaign_health(camp), ensure_ascii=False)

        @tool
        def audit_campaign_attendance(campaign_id: Optional[int] = None) -> str:
            """
            Audita el riesgo de ausentismo en actividades próximas (72h) usando tasas históricas
            de asistencia y calcula las mejores franjas horarias de convocatoria.
            """
            from agents.services.campaign_agents import audit_activity_attendance
            camp = Campaign.objects.filter(id=campaign_id).first() if campaign_id else None
            return json.dumps(audit_activity_attendance(campaign=camp), ensure_ascii=False)

        @tool
        def propose_extend_campaign_deadline(campaign_id: int, new_end_date: str, reason: str) -> str:
            """
            Propone extender la fecha de cierre de una campaña (formato YYYY-MM-DD).
            Requiere confirmación humana (HITL).
            """
            camp = Campaign.objects.filter(id=campaign_id).first()
            if not camp:
                return json.dumps({"error": f"No existe la campaña #{campaign_id}."})
            proposal = create_action_proposal(
                action_type=AgentActionProposal.ActionType.EXTEND_CAMPAIGN_DEADLINE,
                title=f"Extender cierre de '{camp.title}' hasta {new_end_date}",
                description=reason,
                payload={"campaign_id": camp.id, "new_end_date": new_end_date, "reason": reason},
                requested_by=user,
                conversation=conversation,
                proposed_by_agent="campaigns_agent",
            )
            created_proposals_collector.append(serialize_proposal(proposal))
            return json.dumps({"status": "proposal_created", "proposal_id": proposal.id}, ensure_ascii=False)

        @tool
        def propose_publish_campaign_announcement(campaign_id: int, title: str, content: str, is_urgent: bool = False) -> str:
            """
            Propone publicar un comunicado oficial en una campaña y notificar a sus voluntarios.
            Requiere confirmación humana (HITL).
            """
            camp = Campaign.objects.filter(id=campaign_id).first()
            if not camp:
                return json.dumps({"error": f"No existe la campaña #{campaign_id}."})
            proposal = create_action_proposal(
                action_type=AgentActionProposal.ActionType.PUBLISH_CAMPAIGN_ANNOUNCEMENT,
                title=f"Publicar comunicado '{title}' en '{camp.title}'",
                description=content,
                payload={"campaign_id": camp.id, "title": title, "content": content, "is_urgent": bool(is_urgent)},
                requested_by=user,
                conversation=conversation,
                proposed_by_agent="campaigns_agent",
            )
            created_proposals_collector.append(serialize_proposal(proposal))
            return json.dumps({"status": "proposal_created", "proposal_id": proposal.id}, ensure_ascii=False)

        @tool
        def propose_invite_volunteer_to_activity(activity_id: int, volunteer_email: str, reason: str) -> str:
            """
            Propone invitar a un voluntario compatible a una actividad específica de campaña.
            Requiere confirmación humana (HITL).
            """
            from campaigns.models import CampaignActivity
            act = CampaignActivity.objects.filter(id=activity_id).first()
            if not act:
                return json.dumps({"error": f"No existe la actividad #{activity_id}."})
            vol = User.objects.filter(email=volunteer_email).first()
            if not vol:
                return json.dumps({"error": f"No existe el voluntario '{volunteer_email}'."})
            proposal = create_action_proposal(
                action_type=AgentActionProposal.ActionType.INVITE_VOLUNTEER_TO_ACTIVITY,
                title=f"Invitar a {vol.email} a actividad '{act.title}'",
                description=reason,
                payload={"activity_id": act.id, "volunteer_id": vol.id, "volunteer_email": vol.email, "reason": reason},
                requested_by=user,
                conversation=conversation,
                proposed_by_agent="volunteer_agent",
            )
            created_proposals_collector.append(serialize_proposal(proposal))
            return json.dumps({"status": "proposal_created", "proposal_id": proposal.id}, ensure_ascii=False)

        tools.extend([
            analyze_campaign_health,
            audit_campaign_attendance,
            propose_extend_campaign_deadline,
            propose_publish_campaign_announcement,
            propose_invite_volunteer_to_activity,
        ])

    # Herramientas especializadas de inventario, triaje de solicitantes y rutas GPS
    if _has_any_perm(user, ["manage_donations", "manage_help_requests", "view_admin_dashboard"]):
        @tool
        def triage_help_requests(limit: int = 10) -> str:
            """
            Calcula el Índice de Vulnerabilidad (0-100) y prioridad SLA de las solicitudes
            de ayuda activas para decidir quién necesita primero los recursos del inventario.
            """
            from agents.services.inventory_agents import rank_help_requests
            return json.dumps(rank_help_requests(limit=limit), ensure_ascii=False)

        @tool
        def match_inventory_deliveries(donation_id: Optional[int] = None) -> str:
            """
            Empareja donaciones aceptadas en inventario con solicitudes de ayuda prioritarias,
            resolviendo conflictos de escasez entre múltiples solicitantes.
            """
            from agents.services.inventory_agents import match_inventory_to_requests
            return json.dumps(match_inventory_to_requests(donation_id=donation_id), ensure_ascii=False)

        @tool
        def optimize_delivery_routes(city: Optional[str] = None, max_stops: int = 8) -> str:
            """
            Calcula la ruta óptima de entrega puerta a puerta (TSP Nearest Neighbor + 2-opt)
            entre solicitantes georreferenciados y recomienda al mejor voluntario disponible.
            """
            from agents.services.inventory_agents import optimize_delivery_route
            return json.dumps(optimize_delivery_route(city=city, max_stops=max_stops), ensure_ascii=False)

        @tool
        def propose_distribute_donation_to_help_request(
            donation_id: int,
            help_request_id: int,
            reason: str,
            mark_completed: bool = True,
        ) -> str:
            """
            Propone entregar formalmente una donación aceptada del inventario a una solicitud de ayuda
            específica (requiere confirmación humana HITL antes de ejecutarse).
            """
            from agents.services.inventory_agents import propose_inventory_distribution
            from donations.models import Donation as _Don
            from aid_requests.models import HelpRequest as _HR
            if not _Don.objects.filter(id=donation_id).exists() or not _HR.objects.filter(id=help_request_id).exists():
                return json.dumps({"error": "Donación o solicitud de ayuda no encontrada."}, ensure_ascii=False)
            proposals = propose_inventory_distribution(
                donation_id=donation_id,
                help_request_id=help_request_id,
                user=user,
                reason=reason,
                mark_completed=mark_completed,
            )
            if not proposals:
                return json.dumps({"error": "Ya existe una propuesta pendiente idéntica para esta entrega."}, ensure_ascii=False)
            for p in proposals:
                created_proposals_collector.append(p)
            return json.dumps({
                "status": "proposal_created",
                "proposal_id": proposals[0]["id"],
                "message": "Propuesta de entrega a solicitante creada para confirmación humana.",
            }, ensure_ascii=False)

        @tool
        def recommend_verifiers_for_help_request(help_request_id: int) -> str:
            """
            Evalúa supervisores verificadores disponibles ponderando ciudad/GPS, carga de trabajo
            pendiente e historial de cumplimiento para una solicitud de ayuda.
            """
            from aid_requests.models import HelpRequest as _HR
            from agents.services.help_request_agents import recommend_verifiers_for_request
            hr = _HR.objects.filter(id=help_request_id).first()
            if not hr:
                return json.dumps({"error": f"No existe la solicitud #{help_request_id}."})
            return json.dumps(recommend_verifiers_for_request(hr), ensure_ascii=False)

        @tool
        def detect_help_request_risks(days: int = 30) -> str:
            """
            Detecta posibles solicitudes duplicadas (teléfono, GPS o similitud léxica) y
            vencimientos de SLA sin supervisor asignado.
            """
            from agents.services.help_request_agents import detect_duplicate_or_risk_requests
            return json.dumps(detect_duplicate_or_risk_requests(days=days), ensure_ascii=False)

        @tool
        def optimize_verification_routes(city: Optional[str] = None, max_stops: int = 10) -> str:
            """
            Optimiza con Nearest Neighbor + 2-opt el recorrido de visitas de verificación en terreno
            para solicitudes pendientes o asignadas con coordenadas GPS.
            """
            from agents.services.help_request_agents import optimize_verification_route
            return json.dumps(optimize_verification_route(city=city, max_stops=max_stops), ensure_ascii=False)

        tools.extend([
            triage_help_requests,
            match_inventory_deliveries,
            optimize_delivery_routes,
            propose_distribute_donation_to_help_request,
            recommend_verifiers_for_help_request,
            detect_help_request_risks,
            optimize_verification_routes,
        ])

    # Herramientas especializadas de admisión de voluntarios (/volunteer-requests y /solicitudes)
    if _has_any_perm(user, ["manage_volunteers", "manage_activities", "manage_solicitudes", "view_admin_dashboard"]):
        @tool
        def rank_volunteer_intake_candidates(limit: int = 15, status_filter: str = "open") -> str:
            """
            Evalúa y ordena postulaciones de voluntariado (0-100) según completitud documental,
            habilidades inferidas, motivación y demanda actual por ciudad.
            """
            from agents.services.volunteer_intake_agents import rank_volunteer_applications
            return json.dumps(rank_volunteer_applications(status_filter=status_filter, limit=limit), ensure_ascii=False)

        @tool
        def detect_volunteer_intake_issues(sla_hours: int = 48) -> str:
            """
            Detecta postulaciones de voluntariado sin revisar (>48h), observaciones médicas o
            documentación legal incompleta.
            """
            from agents.services.volunteer_intake_agents import detect_volunteer_intake_risks
            return json.dumps(detect_volunteer_intake_risks(sla_hours=sla_hours), ensure_ascii=False)

        @tool
        def propose_approve_volunteer_application(application_id: int, reason: str) -> str:
            """
            Propone aprobar una postulación de voluntariado pendiente o en entrevista (requiere confirmación HITL).
            """
            from volunteer.models import VolunteerApplication
            from agents.services.volunteer_intake_agents import propose_approve_volunteer
            if not VolunteerApplication.objects.filter(id=application_id).exists():
                return json.dumps({"error": f"No existe la postulación #{application_id}."})
            proposals = propose_approve_volunteer(application_id, user, reason=reason)
            if not proposals:
                return json.dumps({"error": "Ya existe una propuesta pendiente para esta postulación."}, ensure_ascii=False)
            for p in proposals:
                created_proposals_collector.append(p)
            return json.dumps({
                "status": "proposal_created",
                "proposal_id": proposals[0]["id"],
                "message": "Propuesta de aprobación de postulación lista para confirmación humana.",
            }, ensure_ascii=False)

        @tool
        def analyze_activity_applicants(activity_id: Optional[int] = None) -> str:
            """
            Evalúa postulantes pendientes a actividades de campaña agrupados por actividad,
            detecta traslapes horarios y recomienda el subconjunto óptimo según cupos.
            """
            from agents.services.activity_applicants_agents import analyze_activity_applicants_queue
            return json.dumps(analyze_activity_applicants_queue(activity_id=activity_id), ensure_ascii=False)

        tools.extend([
            rank_volunteer_intake_candidates,
            detect_volunteer_intake_issues,
            propose_approve_volunteer_application,
            analyze_activity_applicants,
        ])

    return tools


def build_tools_by_domain(
    user=None,
    conversation=None,
    created_proposals_collector: list = None,
    citations_collector: list = None,
) -> dict:
    """
    Construye y agrupa las herramientas `@tool` por agente especialista (Arquitectura Multi-Agente Jerárquica).
    Cada sub-agente ReAct recibe únicamente las herramientas relevantes de su dominio,
    respetando los permisos RBAC del usuario actual.
    """
    all_tools = build_tools_for_context(
        user=user,
        conversation=conversation,
        created_proposals_collector=created_proposals_collector,
        citations_collector=citations_collector,
    )
    by_name = {t.name: t for t in all_tools}

    domain_tool_names = {
        "donations_agent": [
            "search_donations",
            "match_resources_for_help_request",
            "triage_help_requests",
            "match_inventory_deliveries",
            "optimize_delivery_routes",
            "search_institutional_policies",
            "propose_link_donation_to_campaign",
            "propose_distribute_donation_to_help_request",
            "propose_send_notification",
        ],
        "volunteer_agent": [
            "search_volunteers",
            "search_tasks",
            "match_volunteers_for_task",
            "rank_volunteer_intake_candidates",
            "detect_volunteer_intake_issues",
            "analyze_activity_applicants",
            "search_institutional_policies",
            "propose_assign_volunteer_to_task",
            "propose_invite_volunteer_to_activity",
            "propose_approve_volunteer_application",
            "propose_create_task",
            "propose_send_notification",
        ],
        "campaigns_agent": [
            "search_campaigns",
            "search_tasks",
            "analyze_campaign_health",
            "audit_campaign_attendance",
            "get_proactive_alerts",
            "search_institutional_policies",
            "propose_create_task",
            "propose_extend_campaign_deadline",
            "propose_publish_campaign_announcement",
        ],
        "aid_requests_agent": [
            "search_help_requests",
            "match_resources_for_help_request",
            "triage_help_requests",
            "match_inventory_deliveries",
            "optimize_delivery_routes",
            "recommend_verifiers_for_help_request",
            "detect_help_request_risks",
            "optimize_verification_routes",
            "get_proactive_alerts",
            "search_institutional_policies",
            "propose_update_help_request_status",
            "propose_distribute_donation_to_help_request",
            "propose_assign_verifier",
            "propose_send_notification",
        ],
        "general_agent": [
            "search_institutional_policies",
            "get_proactive_alerts",
        ],
    }

    return {
        agent_name: [by_name[name] for name in names if name in by_name]
        for agent_name, names in domain_tool_names.items()
    }

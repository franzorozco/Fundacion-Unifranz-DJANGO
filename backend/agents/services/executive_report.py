"""
Generador de Reportes Ejecutivos con IA (1 clic).
Recopila métricas reales de todos los módulos de la Fundación Unifranz,
sintetiza hallazgos estratégicos mediante el LLM (con fallback determinista)
y retorna JSON estructurado listo para exportar a PDF en el frontend.
"""
import json
import re
import logging
from datetime import date
from django.db.models import Sum
from django.utils import timezone

from donations.models import Donation
from campaigns.models import Campaign
from users.models import VolunteerProfile
from task.models import Task
from aid_requests.models import HelpRequest
from agents.models import AgentActionProposal, AgentProactiveAlert, AgentExecutionTrace
from agents.services.llm_client import LLMClientWrapper

logger = logging.getLogger(__name__)

REPORT_SYSTEM_PROMPT = """Eres el Director de Analítica e Impacto de la Fundación Unifranz.
Recibes métricas y tablas reales de la base de datos de la fundación.
Redacta un INFORME EJECUTIVO claro, objetivo y accionable en formato JSON estricto con estas claves exactas:
{
  "title": "Título ejecutivo del informe",
  "executive_summary": "Resumen ejecutivo de 1 párrafo sólido con las cifras reales más relevantes.",
  "key_highlights": ["Logro o indicador destacado 1", "Logro 2", "Logro 3"],
  "risks_and_alerts": ["Riesgo o cuello de botella 1", "Riesgo 2"],
  "strategic_recommendations": [
    {"priority": "Alta | Media | Crítica", "area": "Campañas | Donaciones | Voluntariado | Solicitudes", "action": "Acción concreta recomendada"}
  ]
}
Usa EXCLUSIVAMENTE cifras presentes en los datos suministrados. No inventes datos."""


def _parse_json(raw: str) -> dict:
    if not raw:
        return {}
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        s = cleaned.find("{")
        e = cleaned.rfind("}")
        if s != -1 and e > s:
            try:
                return json.loads(cleaned[s : e + 1])
            except json.JSONDecodeError:
                pass
    return {}


def generate_executive_report(user, scope: str = "general", focus_prompt: str = "") -> dict:
    today = date.today()

    # 1. KPIs reales de BD
    total_received_money = float(
        Donation.objects.filter(status="received").aggregate(t=Sum("money_amount"))["t"] or 0
    )
    total_pending_money = float(
        Donation.objects.filter(status="pending").aggregate(t=Sum("money_amount"))["t"] or 0
    )
    donations_count = Donation.objects.count()

    active_campaigns = list(Campaign.objects.filter(status="active").order_by("-created_at"))
    active_campaigns_count = len(active_campaigns)
    progress_list = [float(c.progress_percentage()) for c in active_campaigns if c.goal_amount]
    avg_campaign_progress_pct = round(sum(progress_list) / len(progress_list), 1) if progress_list else 0.0

    vol_qs = VolunteerProfile.objects.filter(user__role__name__iexact="Voluntario")
    total_volunteers = vol_qs.count()
    available_volunteers = vol_qs.filter(is_available=True).count()
    total_volunteer_hours = int(vol_qs.aggregate(t=Sum("total_hours"))["t"] or 0)

    open_tasks = Task.objects.filter(is_deleted=False, status="open")
    open_tasks_count = open_tasks.count()
    urgent_tasks_count = open_tasks.filter(priority__in=["high", "urgent"]).count()

    total_help_requests = HelpRequest.objects.count()
    pending_help_requests = HelpRequest.objects.filter(status="pending").count()

    unresolved_alerts = AgentProactiveAlert.objects.filter(is_resolved=False).count()
    pending_actions = AgentActionProposal.objects.filter(status=AgentActionProposal.Status.PENDING).count()
    mas_executions = AgentExecutionTrace.objects.count()

    kpis = {
        "total_received_money": round(total_received_money, 2),
        "total_pending_money": round(total_pending_money, 2),
        "donations_count": donations_count,
        "active_campaigns_count": active_campaigns_count,
        "avg_campaign_progress_pct": avg_campaign_progress_pct,
        "total_volunteers": total_volunteers,
        "available_volunteers": available_volunteers,
        "total_volunteer_hours": total_volunteer_hours,
        "open_tasks_count": open_tasks_count,
        "urgent_tasks_count": urgent_tasks_count,
        "total_help_requests": total_help_requests,
        "pending_help_requests": pending_help_requests,
        "unresolved_alerts": unresolved_alerts,
        "pending_actions": pending_actions,
        "mas_executions": mas_executions,
    }

    # 2. Tablas reales
    campaigns_table = [
        {
            "id": c.id,
            "title": c.title,
            "city": c.city or "General",
            "goal_amount": float(c.goal_amount or 0),
            "collected_amount": float(c.collected_amount or 0),
            "progress_pct": round(float(c.progress_percentage()), 1),
            "end_date": str(c.end_date) if c.end_date else "Sin fecha",
        }
        for c in active_campaigns[:10]
    ]

    recent_donations_table = [
        {
            "id": d.id,
            "donor_email": d.donor.email,
            "status": d.get_status_display(),
            "money_amount": float(d.money_amount or 0),
            "campaign": d.campaign.title if d.campaign else "Fondo General",
            "created_at": d.created_at.strftime("%Y-%m-%d"),
        }
        for d in Donation.objects.select_related("donor", "campaign").order_by("-created_at")[:10]
    ]

    pending_requests_table = [
        {
            "id": hr.id,
            "title": hr.title,
            "contact_name": hr.contact_name,
            "ciudad": hr.ciudad,
            "request_type": hr.get_request_type_display(),
            "created_at": hr.created_at.strftime("%Y-%m-%d"),
        }
        for hr in HelpRequest.objects.filter(status="pending").order_by("-created_at")[:10]
    ]

    priority_tasks_table = [
        {
            "id": t.id,
            "title": t.title,
            "city": t.city or "General",
            "priority": t.get_priority_display(),
            "current_volunteers": t.current_volunteers,
            "required_volunteers": t.required_volunteers,
        }
        for t in open_tasks.order_by("-created_at")[:10]
    ]

    tables = {
        "campaigns": campaigns_table,
        "recent_donations": recent_donations_table,
        "pending_help_requests": pending_requests_table,
        "priority_tasks": priority_tasks_table,
    }

    # 3. Narrativa ejecutiva generada con IA (y fallback determinista seguro)
    fallback_narrative = {
        "title": f"Informe Ejecutivo Operativo — Fundación Unifranz ({today.isoformat()})",
        "executive_summary": (
            f"A la fecha ({today.isoformat()}), la Fundación Unifranz registra ${total_received_money:.2f} "
            f"en donaciones recibidas ({donations_count} en total) y {active_campaigns_count} campaña(s) activa(s) "
            f"con un avance promedio de {avg_campaign_progress_pct}%. El cuerpo de voluntariado suma "
            f"{total_volunteers} voluntarios ({available_volunteers} disponibles) con {total_volunteer_hours} horas acumuladas, "
            f"mientras existen {pending_help_requests} solicitud(es) de ayuda pendiente(s) y {unresolved_alerts} alerta(s) proactiva(s)."
        ),
        "key_highlights": [
            f"Recaudación confirmada (recibida): ${total_received_money:.2f} (pendiente por validar: ${total_pending_money:.2f}).",
            f"Voluntariado activo: {available_volunteers}/{total_volunteers} disponibles y {total_volunteer_hours} horas acumuladas.",
            f"Observabilidad Multi-Agente: {mas_executions} ejecución(es) trazada(s) en AgentOps.",
        ],
        "risks_and_alerts": [
            f"{unresolved_alerts} alerta(s) proactiva(s) abierta(s) y {pending_actions} acción(es) esperando confirmación humana.",
            f"{pending_help_requests} solicitud(es) de ayuda en estado pendiente y {urgent_tasks_count} tarea(s) prioritaria(s) abierta(s).",
        ],
        "strategic_recommendations": [
            {
                "priority": "Alta" if pending_help_requests > 0 else "Media",
                "area": "Solicitudes",
                "action": "Asignar verificadores a las solicitudes pendientes para cumplir el SLA institucional de 48 horas.",
            },
            {
                "priority": "Alta" if avg_campaign_progress_pct < 50 else "Media",
                "area": "Campañas",
                "action": "Vincular fondos o donaciones en espera hacia las campañas activas con menor porcentaje de cumplimiento.",
            },
            {
                "priority": "Media",
                "area": "Voluntariado",
                "action": "Invitar voluntarios disponibles mediante el motor de matching para cubrir tareas abiertas prioritarias.",
            },
        ],
    }

    narrative = fallback_narrative
    try:
        user_prompt = (
            f"Alcance del informe: {scope}.\n"
            f"Enfoque adicional solicitado: {focus_prompt or 'Análisis integral de todos los módulos'}.\n\n"
            f"KPIs REALES:\n{json.dumps(kpis, ensure_ascii=False)}\n\n"
            f"TABLAS DE DATOS:\n{json.dumps(tables, ensure_ascii=False)}"
        )
        raw = LLMClientWrapper().invoke(REPORT_SYSTEM_PROMPT, user_prompt, temperature=0.2, json_mode=True)
        parsed = _parse_json(raw)
        if parsed.get("executive_summary"):
            narrative = {
                "title": parsed.get("title") or fallback_narrative["title"],
                "executive_summary": parsed.get("executive_summary"),
                "key_highlights": parsed.get("key_highlights") or fallback_narrative["key_highlights"],
                "risks_and_alerts": parsed.get("risks_and_alerts") or fallback_narrative["risks_and_alerts"],
                "strategic_recommendations": parsed.get("strategic_recommendations") or fallback_narrative["strategic_recommendations"],
            }
    except Exception as e:
        logger.debug("[ExecutiveReport] Usando narrativa determinista de respaldo: %s", e)

    return {
        "generated_at": timezone.localtime().isoformat(),
        "generated_by": getattr(user, "email", "sistema"),
        "scope": scope,
        "narrative": narrative,
        "kpis": kpis,
        "tables": tables,
    }

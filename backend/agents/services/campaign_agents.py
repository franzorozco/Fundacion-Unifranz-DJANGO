"""
Agentes especializados del módulo /campaigns.

Cada agente combina razonamiento determinista (matemática, estadística, investigación
operativa) con el LLM solo donde aporta valor (redacción / planificación creativa):

1. Agente de Salud de Campaña  -> `compute_campaign_health` (predicción de meta y cobertura, sin LLM).
2. Agente Matchmaker de Actividades -> `suggest_volunteers_for_activity` (utilidad multi-criterio:
   habilidades, ciudad, distancia Haversine, carga actual, historial de asistencia).
3. Agente de Cobertura de Recursos -> `suggest_donation_coverage` (donaciones libres vs. brecha de campañas).
4. Agente Auditor de Asistencia -> `audit_activity_attendance` (tasas históricas de asistencia,
   sobre-reclutamiento recomendado y mejores franjas horarias).
5. Asistente de Campaña (Copilot) -> `generate_campaign_plan` (actividades + habilidades + comunicado).

Toda escritura pasa por `AgentActionProposal` (Human-in-the-Loop): los agentes proponen,
una persona autorizada confirma.
"""
import json
import math
import re
from collections import defaultdict
from datetime import date, datetime, timedelta

from django.contrib.auth import get_user_model
from django.db.models import Count, Q
from django.utils import timezone

from agents.models import AgentActionProposal, AgentProactiveAlert
from agents.services.action_executor import create_action_proposal, serialize_proposal
from agents.services.llm_client import LLMClientWrapper
from agents.services.matching_engine import VolunteerMatchingEngine
from campaigns.models import Campaign, CampaignActivity, ActivityVolunteer
from donations.models import Donation
from users.models import Skill

User = get_user_model()

CONFIRMED_STATUSES = (
    ActivityVolunteer.Status.APPROVED,
    ActivityVolunteer.Status.PRESENT,
    ActivityVolunteer.Status.COMPLETED,
)
ATTENDED_STATUSES = (ActivityVolunteer.Status.PRESENT, ActivityVolunteer.Status.COMPLETED)
OPEN_ACTIVITY_STATUSES = (
    CampaignActivity.ActivityStatus.PENDING,
    CampaignActivity.ActivityStatus.IN_PROGRESS,
)

HEALTH_LEVELS = [
    (25, "low", "Saludable"),
    (50, "medium", "Atención"),
    (75, "high", "En riesgo"),
    (101, "critical", "Crítica"),
]

DEFAULT_ATTENDANCE_RATE = 0.8


# =============================================================================
# Utilidades comunes
# =============================================================================
def _clamp(value, low, high):
    return max(low, min(high, value))


def _level_for(score: float):
    for limit, key, label in HEALTH_LEVELS:
        if score < limit:
            return key, label
    return "critical", "Crítica"


def _activities_with_confirmed(qs):
    return qs.annotate(
        confirmed=Count("volunteers", filter=Q(volunteers__status__in=CONFIRMED_STATUSES))
    )


def _pending_proposal_exists(action_type: str, **payload_filters) -> bool:
    qs = AgentActionProposal.objects.filter(
        status=AgentActionProposal.Status.PENDING,
        action_type=action_type,
    )
    for key, value in payload_filters.items():
        qs = qs.filter(**{f"payload__{key}": value})
    return qs.exists()


def _create_unique_proposal(action_type, title, description, payload, user, agent_name, dedupe_keys):
    """Crea una propuesta HITL salvo que ya exista una pendiente equivalente."""
    filters = {k: payload[k] for k in dedupe_keys if k in payload}
    if _pending_proposal_exists(action_type, **filters):
        return None
    return create_action_proposal(
        action_type=action_type,
        title=title,
        description=description,
        payload=payload,
        requested_by=user if getattr(user, "is_authenticated", False) else None,
        proposed_by_agent=agent_name,
    )


# =============================================================================
# 1. AGENTE DE SALUD DE CAMPAÑA (predicción determinista, sin LLM)
# =============================================================================
def compute_campaign_health(campaign: Campaign, today: date = None) -> dict:
    """
    Calcula un índice de riesgo 0-100 combinando:
    - Proyección de recaudación al cierre (velocidad diaria x días restantes).
    - Cobertura de cupos de voluntarios en las actividades.
    - Actividades próximas (72 h) con cupos por debajo del 60 %.
    - Ausencia de actividades planificadas.
    """
    today = today or timezone.localdate()
    now = timezone.now()

    base = {
        "campaign_id": campaign.id,
        "title": campaign.title,
        "status": campaign.status,
    }

    if campaign.status != Campaign.CampaignStatus.ACTIVE:
        return {
            **base,
            "risk_score": None,
            "level": "inactive",
            "level_label": "No activa",
            "metrics": {},
            "reasons": ["La campaña no está activa; no se evalúa riesgo operativo."],
            "recommended_actions": [],
        }

    goal = float(campaign.goal_amount or 0)
    collected = float(campaign.collected_amount or 0)
    pct = round(collected / goal * 100, 1) if goal > 0 else None

    start, end = campaign.start_date, campaign.end_date
    days_left = (end - today).days if end else None
    total_days = (end - start).days if (end and start) else None
    elapsed_days = max((today - start).days, 0) if start else 0
    time_pct = None
    if total_days and total_days > 0:
        time_pct = round(min(elapsed_days / total_days * 100, 100), 1)

    velocity = collected / max(elapsed_days, 1)
    projected = projected_pct = required_daily = None
    if days_left is not None:
        projected = collected + velocity * max(days_left, 0)
        if goal > 0:
            projected_pct = round(projected / goal * 100, 1)
    if goal > collected and days_left and days_left > 0:
        required_daily = round((goal - collected) / days_left, 2)

    activities = list(_activities_with_confirmed(
        campaign.activities.exclude(status=CampaignActivity.ActivityStatus.CANCELLED)
    ))
    required_total = sum(a.required_volunteers for a in activities)
    covered_total = sum(min(a.confirmed, a.required_volunteers) for a in activities)
    coverage_pct = round(covered_total / required_total * 100, 1) if required_total else None

    horizon = now + timedelta(hours=72)
    at_risk = [
        a for a in activities
        if a.status in OPEN_ACTIVITY_STATUSES
        and a.start_time
        and now <= a.start_time <= horizon
        and a.required_volunteers
        and a.confirmed / a.required_volunteers < 0.6
    ]

    reasons, actions = [], []

    # --- Riesgo de recaudación (hasta 50) ---
    funding_risk = 0.0
    if goal > 0 and (pct or 0) < 100:
        if days_left is not None and days_left < 0:
            funding_risk = 50.0
            reasons.append(f"La campaña superó su fecha de cierre con solo {pct}% de la meta.")
        elif projected_pct is not None:
            if projected_pct < 100:
                funding_risk = _clamp((100 - projected_pct) * 0.5, 0, 50)
                reasons.append(
                    f"Al ritmo actual (Bs {velocity:,.0f}/día) alcanzará ≈{projected_pct:.0f}% de la meta al cierre."
                )
        elif pct is not None and pct < 50:
            funding_risk = _clamp((50 - pct) * 0.3, 0, 15)
            reasons.append(f"Lleva {pct}% de la meta y no tiene fecha de cierre definida.")
        if time_pct is not None and pct is not None and time_pct - pct >= 25:
            reasons.append(
                f"El avance de recaudación ({pct}%) está {time_pct - pct:.0f} pts por debajo del avance del tiempo ({time_pct}%)."
            )

    # --- Riesgo de voluntariado (hasta 30) ---
    volunteer_risk = 0.0
    if coverage_pct is not None:
        volunteer_risk = _clamp((100 - coverage_pct) * 0.3, 0, 30)
        if coverage_pct < 70:
            reasons.append(f"Solo {coverage_pct}% de los cupos de voluntarios están cubiertos.")

    # --- Riesgo de urgencia (hasta 20) ---
    urgency_risk = _clamp(len(at_risk) * 10, 0, 20)
    for a in at_risk:
        reasons.append(
            f"Actividad próxima '{a.title}' con {a.confirmed}/{a.required_volunteers} cupos confirmados (< 60%)."
        )

    # --- Sin actividades (10) ---
    structure_risk = 0.0
    if not activities:
        structure_risk = 10.0
        reasons.append("La campaña no tiene actividades planificadas.")
        actions.append({
            "type": "create_activities",
            "label": "Planificar actividades con el Asistente de Campaña IA",
            "params": {},
            "proposable": False,
        })

    risk_score = round(_clamp(funding_risk + volunteer_risk + urgency_risk + structure_risk, 0, 100), 1)
    level, level_label = _level_for(risk_score)

    # --- Acciones recomendadas ---
    if end and goal > collected and (projected_pct is None or projected_pct < 100):
        if velocity > 0 and projected is not None:
            extra_days = math.ceil((goal - projected) / velocity)
        else:
            extra_days = 14
        extra_days = int(_clamp(extra_days, 3, 60))
        new_end = max(end, today) + timedelta(days=extra_days)
        actions.append({
            "type": "extend_deadline",
            "label": f"Extender el cierre {extra_days} día(s) (hasta {new_end.isoformat()})",
            "params": {"new_end_date": new_end.isoformat(), "extra_days": extra_days},
            "proposable": True,
        })

    if risk_score >= 25:
        actions.append({
            "type": "publish_urgent_announcement",
            "label": "Publicar comunicado urgente de refuerzo a los voluntarios",
            "params": {},
            "proposable": True,
        })

    if at_risk:
        actions.append({
            "type": "recruit_volunteers",
            "label": f"Reclutar voluntarios para {len(at_risk)} actividad(es) en riesgo",
            "params": {"activity_ids": [a.id for a in at_risk]},
            "proposable": True,
        })

    if not reasons:
        reasons.append("Recaudación, cupos y actividades dentro de los parámetros esperados.")

    return {
        **base,
        "risk_score": risk_score,
        "level": level,
        "level_label": level_label,
        "breakdown": {
            "funding": round(funding_risk, 1),
            "volunteers": round(volunteer_risk, 1),
            "urgency": round(urgency_risk, 1),
            "structure": round(structure_risk, 1),
        },
        "metrics": {
            "progress_pct": pct,
            "time_pct": time_pct,
            "days_left": days_left,
            "daily_velocity": round(velocity, 2),
            "projected_amount": round(projected, 2) if projected is not None else None,
            "projected_pct": projected_pct,
            "required_daily": required_daily,
            "activities_count": len(activities),
            "volunteer_coverage_pct": coverage_pct,
            "at_risk_activities": len(at_risk),
        },
        "reasons": reasons,
        "recommended_actions": actions,
    }


def compute_all_campaign_health(only_active: bool = False) -> list:
    qs = Campaign.objects.all().order_by("-priority", "-created_at")
    if only_active:
        qs = qs.filter(status=Campaign.CampaignStatus.ACTIVE)
    return [compute_campaign_health(c) for c in qs]


def build_urgent_announcement(campaign: Campaign, health: dict) -> dict:
    metrics = health.get("metrics", {})
    days_left = metrics.get("days_left")
    pct = metrics.get("progress_pct")
    parts = [f"La campaña «{campaign.title}» necesita tu apoyo."]
    if pct is not None:
        parts.append(f"Llevamos {pct}% de nuestra meta" + (f" y quedan {days_left} día(s)." if days_left is not None and days_left >= 0 else "."))
    if metrics.get("at_risk_activities"):
        parts.append("Hay actividades próximas con cupos disponibles: inscríbete como voluntario.")
    parts.append("Comparte esta campaña, dona o súmate a una actividad. ¡Cada aporte cuenta!")
    return {
        "title": f"Última llamada: {campaign.title}"[:255],
        "content": " ".join(parts),
        "is_urgent": True,
    }


def propose_health_actions(campaign: Campaign, user, health: dict = None) -> list:
    """Convierte las acciones recomendadas por el Agente de Salud en propuestas HITL."""
    health = health or compute_campaign_health(campaign)
    agent = "campaign_health_agent"
    created = []

    for action in health.get("recommended_actions", []):
        a_type = action["type"]

        if a_type == "extend_deadline":
            p = _create_unique_proposal(
                AgentActionProposal.ActionType.EXTEND_CAMPAIGN_DEADLINE,
                f"Extender cierre de '{campaign.title}' hasta {action['params']['new_end_date']}",
                "; ".join(health.get("reasons", [])[:3]),
                {
                    "campaign_id": campaign.id,
                    "new_end_date": action["params"]["new_end_date"],
                    "reason": f"Proyección de recaudación insuficiente (riesgo {health['risk_score']}).",
                },
                user, agent, ["campaign_id"],
            )
            if p:
                created.append(p)

        elif a_type == "publish_urgent_announcement":
            text = build_urgent_announcement(campaign, health)
            p = _create_unique_proposal(
                AgentActionProposal.ActionType.PUBLISH_CAMPAIGN_ANNOUNCEMENT,
                f"Publicar comunicado urgente en '{campaign.title}'",
                text["content"],
                {"campaign_id": campaign.id, **text},
                user, agent, ["campaign_id", "title"],
            )
            if p:
                created.append(p)

        elif a_type == "recruit_volunteers":
            for activity in CampaignActivity.objects.filter(id__in=action["params"]["activity_ids"]):
                created.extend(propose_invitations(activity, user, top_n=1, min_score=50))

    return created


# =============================================================================
# 2. AGENTE MATCHMAKER DE ACTIVIDADES (utilidad multi-criterio, sin LLM)
# =============================================================================
def _volunteer_pool():
    return (
        User.objects.filter(is_active=True)
        .filter(Q(role__name__iexact="Voluntario") | Q(role__permissions__codename="participate_activities"))
        .filter(Q(profile__isnull=True) | Q(profile__is_available=True))
        .select_related("profile")
        .prefetch_related("skills__skill")
        .distinct()
    )


def _activity_coords(activity):
    try:
        loc = activity.location
    except Exception:
        return None
    if loc and loc.latitude is not None and loc.longitude is not None:
        return loc.latitude, loc.longitude
    return None


def suggest_volunteers_for_activity(activity: CampaignActivity, limit: int = 8, exclude_existing: bool = True) -> list:
    """
    Ranking de voluntarios para una actividad. Función de utilidad:
      score = motor_base (ubicación, habilidades, experiencia, edad)
              ± distancia Haversine ± carga actual ± confiabilidad histórica
              − penalización por habilidades obligatorias faltantes
    """
    now = timezone.now()
    pool = _volunteer_pool()
    if exclude_existing:
        pool = pool.exclude(activities__activity=activity)
    volunteers = list(pool)
    if not volunteers:
        return []

    ids = [v.id for v in volunteers]
    past = Q(activity__status=CampaignActivity.ActivityStatus.DONE) | Q(activity__end_time__lt=now)
    open_now = Q(
        status__in=[ActivityVolunteer.Status.APPROVED, ActivityVolunteer.Status.INVITED],
        activity__status__in=OPEN_ACTIVITY_STATUSES,
    ) & ~Q(activity_id=activity.id)
    stats = {
        row["user_id"]: row
        for row in ActivityVolunteer.objects.filter(user_id__in=ids)
        .values("user_id")
        .annotate(
            committed=Count("id", filter=Q(status__in=CONFIRMED_STATUSES) & past),
            attended=Count("id", filter=Q(status__in=ATTENDED_STATUSES) & past),
            active=Count("id", filter=open_now),
        )
    }

    engine = VolunteerMatchingEngine(activity, is_campaign_activity=True, evaluate_age=True)
    coords = _activity_coords(activity)
    mandatory = {
        r.skill_id: r.skill.name
        for r in activity.skill_requirements.select_related("skill").filter(is_mandatory=True)
    }

    ranked = []
    for v in volunteers:
        base_score, reasons = engine.score_candidate(v)
        adjustments = []
        profile = getattr(v, "profile", None)

        # Distancia Haversine
        distance_km = None
        if coords and profile and profile.lat is not None and profile.lng is not None:
            distance_km = round(VolunteerMatchingEngine.haversine_km(profile.lat, profile.lng, *coords), 1)
            max_km = profile.max_distance_km or 10
            if distance_km <= max_km:
                bonus = round((1 - distance_km / max_km) * 10)
                adjustments.append((bonus, f"📍 A {distance_km} km (dentro de su radio de {max_km:g} km)."))
            else:
                adjustments.append((-15, f"⚠️ A {distance_km} km, fuera de su radio máximo de {max_km:g} km."))

        # Carga de trabajo actual
        st = stats.get(v.id, {})
        active = st.get("active", 0)
        if active > 1:
            penalty = -min((active - 1) * 4, 12)
            adjustments.append((penalty, f"⚖️ Ya tiene {active} compromisos abiertos."))

        # Confiabilidad histórica
        committed, attended = st.get("committed", 0), st.get("attended", 0)
        if committed >= 2:
            reliability = attended / committed
            bonus = round((reliability - 0.5) * 20)
            adjustments.append((bonus, f"📈 Asistió a {attended} de {committed} actividades confirmadas ({reliability:.0%})."))
        else:
            adjustments.append((0, "ℹ️ Historial de asistencia insuficiente."))

        # Habilidades obligatorias
        if mandatory:
            owned = {us.skill_id for us in v.skills.all()}
            missing = [name for sid, name in mandatory.items() if sid not in owned]
            if missing:
                adjustments.append((-20, f"❌ Le falta(n) habilidad(es) obligatoria(s): {', '.join(missing)}."))

        total = int(_clamp(base_score + sum(a[0] for a in adjustments), 0, 100))
        ranked.append({
            "volunteer_id": v.id,
            "username": v.username,
            "email": v.email,
            "city": profile.ciudad if profile else None,
            "experience_level": profile.experience_level if profile else None,
            "distance_km": distance_km,
            "score": total,
            "base_score": base_score,
            "reasoning": reasons + [a[1] for a in adjustments],
            "is_recommended": total >= 60,
        })

    ranked.sort(key=lambda r: r["score"], reverse=True)
    return ranked[:limit]


def propose_invitations(activity: CampaignActivity, user, top_n: int = 3, min_score: int = 50) -> list:
    """Crea propuestas HITL de invitación para los mejores candidatos de una actividad."""
    created = []
    for cand in suggest_volunteers_for_activity(activity, limit=top_n):
        if cand["score"] < min_score:
            continue
        p = _create_unique_proposal(
            AgentActionProposal.ActionType.INVITE_VOLUNTEER_TO_ACTIVITY,
            f"Invitar a {cand['email']} a '{activity.title}' (Match {cand['score']}%)",
            " ".join(cand["reasoning"]),
            {
                "activity_id": activity.id,
                "volunteer_id": cand["volunteer_id"],
                "volunteer_email": cand["email"],
                "reason": f"Recomendado por el Agente Matchmaker (Match {cand['score']}%).",
            },
            user, "activity_matchmaker_agent", ["activity_id", "volunteer_id"],
        )
        if p:
            created.append(p)
    return created


# =============================================================================
# 3. AGENTE DE COBERTURA DE RECURSOS (donaciones libres vs. brecha de campañas)
# =============================================================================
_STOPWORDS = {
    "para", "como", "pero", "este", "esta", "esto", "unos", "unas", "desde", "hasta", "sobre", "entre",
    "donde", "cuando", "tiene", "tienen", "hacer", "ayuda", "apoyo", "campaña", "campana", "donacion",
    "donación", "familias", "personas", "nuestra", "nuestro", "todos", "todas", "bien", "estado", "nuevo",
}


def _tokens(text: str) -> set:
    words = re.findall(r"[a-záéíóúñü]{4,}", (text or "").lower())
    return {w for w in words if w not in _STOPWORDS}


def suggest_donation_coverage(limit: int = 10) -> dict:
    today = timezone.localdate()
    campaigns = list(Campaign.objects.filter(status=Campaign.CampaignStatus.ACTIVE))

    gaps = []
    for c in campaigns:
        goal = float(c.goal_amount or 0)
        collected = float(c.collected_amount or 0)
        gap = max(goal - collected, 0)
        gaps.append({
            "campaign": c,
            "gap": gap,
            "need_ratio": (gap / goal) if goal > 0 else 0.0,
            "days_left": (c.end_date - today).days if c.end_date else None,
            "tokens": _tokens(" ".join(filter(None, [c.title, c.description, c.category, c.tags, c.goal_description]))),
        })

    free_donations = (
        Donation.objects.filter(
            campaign__isnull=True,
            status__in=[Donation.DonationStatus.RECEIVED, Donation.DonationStatus.ACCEPTED],
        )
        .select_related("donor")
        .prefetch_related("items")
        .order_by("-created_at")[:50]
    )

    suggestions = []
    for d in free_donations:
        money = float(d.money_amount or 0)
        item_names = [i.name for i in d.items.all()]
        d_tokens = _tokens(" ".join(item_names + [d.notes or ""]))

        best = None
        for g in gaps:
            if g["gap"] <= 0:
                continue
            overlap = (len(d_tokens & g["tokens"]) / max(min(len(d_tokens), 5), 1)) if d_tokens else 0.0
            urgency = 0.15 if (g["days_left"] is not None and 0 <= g["days_left"] <= 10) else 0.0
            if money > 0 and not item_names:
                score = g["need_ratio"] * 0.8 + urgency + min(money / max(g["gap"], 1), 1) * 0.05
            else:
                score = g["need_ratio"] * 0.45 + overlap * 0.4 + urgency
            if best is None or score > best["score"]:
                best = {"score": score, "overlap": overlap, "gap": g}

        if not best:
            continue

        c = best["gap"]["campaign"]
        reasons = [f"Brecha pendiente de la campaña: Bs {best['gap']['gap']:,.0f} ({best['gap']['need_ratio']:.0%} de su meta)."]
        if best["overlap"] > 0:
            reasons.append(f"Coincidencia temática entre los ítems donados y la campaña ({best['overlap']:.0%}).")
        if best["gap"]["days_left"] is not None and 0 <= best["gap"]["days_left"] <= 10:
            reasons.append(f"La campaña cierra en {best['gap']['days_left']} día(s).")

        suggestions.append({
            "donation_id": d.id,
            "donor_email": d.donor.email if d.donor else None,
            "money_amount": money,
            "items": item_names,
            "campaign_id": c.id,
            "campaign_title": c.title,
            "score": int(_clamp(best["score"] * 100, 0, 100)),
            "reasons": reasons,
            "already_proposed": _pending_proposal_exists(
                AgentActionProposal.ActionType.LINK_DONATION_TO_CAMPAIGN, donation_id=d.id
            ),
        })

    suggestions.sort(key=lambda s: s["score"], reverse=True)
    gaps_out = sorted(
        (
            {
                "campaign_id": g["campaign"].id,
                "title": g["campaign"].title,
                "gap_amount": round(g["gap"], 2),
                "need_pct": round(g["need_ratio"] * 100, 1),
                "days_left": g["days_left"],
            }
            for g in gaps if g["gap"] > 0
        ),
        key=lambda x: x["need_pct"],
        reverse=True,
    )
    return {
        "free_donations_count": len(list(free_donations)),
        "suggestions": suggestions[:limit],
        "campaign_gaps": gaps_out[:8],
    }


def propose_donation_links(user, limit: int = 5, min_score: int = 20) -> list:
    created = []
    for s in suggest_donation_coverage(limit=limit)["suggestions"]:
        if s["score"] < min_score or s["already_proposed"]:
            continue
        p = _create_unique_proposal(
            AgentActionProposal.ActionType.LINK_DONATION_TO_CAMPAIGN,
            f"Vincular donación #{s['donation_id']} a campaña '{s['campaign_title']}'",
            " ".join(s["reasons"]),
            {
                "donation_id": s["donation_id"],
                "campaign_id": s["campaign_id"],
                "reason": f"Agente de Cobertura de Recursos (afinidad {s['score']}%).",
            },
            user, "resource_coverage_agent", ["donation_id"],
        )
        if p:
            created.append(p)
    return created


# =============================================================================
# 4. AGENTE AUDITOR DE ASISTENCIA Y LOGÍSTICA (estadística, sin LLM)
# =============================================================================
def _historical_attendance(now):
    """Tasas históricas de asistencia global y por ciudad (solo actividades ya realizadas)."""
    rows = ActivityVolunteer.objects.filter(
        status__in=CONFIRMED_STATUSES,
    ).filter(
        Q(activity__status=CampaignActivity.ActivityStatus.DONE) | Q(activity__end_time__lt=now)
    ).select_related("activity__location")

    total, attended = 0, 0
    by_city = defaultdict(lambda: [0, 0])
    for r in rows:
        did_attend = r.status in ATTENDED_STATUSES or r.arrived_at is not None
        total += 1
        attended += 1 if did_attend else 0
        try:
            city = (r.activity.location.city or "").strip().lower()
        except Exception:
            city = ""
        if city:
            by_city[city][0] += 1
            by_city[city][1] += 1 if did_attend else 0

    global_rate = (attended / total) if total >= 5 else DEFAULT_ATTENDANCE_RATE
    city_rates = {
        city: (att / tot) for city, (tot, att) in by_city.items() if tot >= 3
    }
    return global_rate, city_rates, total


def _time_bucket(dt):
    hour = timezone.localtime(dt).hour
    if hour < 12:
        return "mañana"
    if hour < 18:
        return "tarde"
    return "noche"


def audit_activity_attendance(campaign: Campaign = None, horizon_hours: int = 72) -> dict:
    now = timezone.now()
    global_rate, city_rates, samples = _historical_attendance(now)

    qs = CampaignActivity.objects.filter(
        status__in=OPEN_ACTIVITY_STATUSES,
        start_time__isnull=False,
        start_time__gte=now,
        start_time__lte=now + timedelta(hours=horizon_hours),
    ).select_related("campaign", "location")
    if campaign:
        qs = qs.filter(campaign=campaign)

    upcoming = []
    for a in _activities_with_confirmed(qs):
        try:
            city = (a.location.city or "").strip().lower()
        except Exception:
            city = ""
        rate = city_rates.get(city, global_rate)
        required = max(a.required_volunteers, 1)
        expected = a.confirmed * rate
        shortage = max(math.ceil(required - expected), 0)
        recruit_target = max(math.ceil(required / max(rate, 0.3)) - a.confirmed, 0)
        hours_left = round((a.start_time - now).total_seconds() / 3600, 1)
        fill = a.confirmed / required

        if shortage == 0:
            level = "ok"
        elif hours_left <= 24 and fill < 0.6:
            level = "critical"
        elif fill < 0.5:
            level = "high"
        else:
            level = "medium"

        upcoming.append({
            "activity_id": a.id,
            "title": a.title,
            "campaign_id": a.campaign_id,
            "campaign_title": a.campaign.title,
            "start_time": a.start_time.isoformat(),
            "hours_left": hours_left,
            "required": a.required_volunteers,
            "confirmed": a.confirmed,
            "fill_pct": round(fill * 100, 1),
            "attendance_rate": round(rate, 2),
            "expected_attendance": round(expected, 1),
            "shortage": shortage,
            "recruit_target": recruit_target,
            "level": level,
            "flagged": level != "ok",
        })
    upcoming.sort(key=lambda x: (x["level"] == "ok", x["hours_left"]))

    # Mejores franjas horarias (tasa de llenado histórica)
    buckets = defaultdict(lambda: [0, 0.0])
    for a in _activities_with_confirmed(
        CampaignActivity.objects.exclude(status=CampaignActivity.ActivityStatus.CANCELLED).filter(start_time__isnull=False)
    ):
        key = (timezone.localtime(a.start_time).strftime("%A"), _time_bucket(a.start_time))
        buckets[key][0] += 1
        buckets[key][1] += min(a.confirmed / max(a.required_volunteers, 1), 1.0)
    slots = sorted(
        (
            {"day": day, "period": period, "samples": n, "avg_fill_pct": round(total / n * 100, 1)}
            for (day, period), (n, total) in buckets.items() if n >= 2
        ),
        key=lambda s: s["avg_fill_pct"],
        reverse=True,
    )[:3]

    recommendations = []
    flagged = [u for u in upcoming if u["flagged"]]
    if flagged:
        recommendations.append(
            f"{len(flagged)} actividad(es) próximas no alcanzarían su cupo esperado; se recomienda sobre-reclutar según la tasa de asistencia."
        )
    for s in slots:
        recommendations.append(
            f"Las actividades del {s['day']} por la {s['period']} completan en promedio {s['avg_fill_pct']}% de sus cupos."
        )

    return {
        "global_attendance_rate": round(global_rate, 2),
        "historical_samples": samples,
        "city_attendance_rates": {k: round(v, 2) for k, v in city_rates.items()},
        "upcoming": upcoming,
        "best_slots": slots,
        "recommendations": recommendations,
    }


# =============================================================================
# Escáneres proactivos (alimentan AgentProactiveAlert)
# =============================================================================
def run_campaign_health_scan() -> list:
    created = []
    for campaign in Campaign.objects.filter(status=Campaign.CampaignStatus.ACTIVE):
        health = compute_campaign_health(campaign)
        if health["risk_score"] is None or health["risk_score"] < 50:
            continue
        if AgentProactiveAlert.objects.filter(
            is_resolved=False,
            category=AgentProactiveAlert.Category.CAMPAIGN,
            metadata__campaign_id=campaign.id,
            metadata__kind="health_risk",
        ).exists():
            continue
        severity = (
            AgentProactiveAlert.Severity.CRITICAL if health["level"] == "critical"
            else AgentProactiveAlert.Severity.HIGH
        )
        alert = AgentProactiveAlert.objects.create(
            severity=severity,
            category=AgentProactiveAlert.Category.CAMPAIGN,
            title=f"Salud de campaña {health['level_label'].lower()}: '{campaign.title}' (riesgo {health['risk_score']})",
            summary=" ".join(health["reasons"][:3]),
            target_route="/campaigns",
            metadata={"campaign_id": campaign.id, "kind": "health_risk", "risk_score": health["risk_score"]},
        )
        created.append(alert.id)
    return created


def run_attendance_scan() -> list:
    created = []
    audit = audit_activity_attendance()
    for item in audit["upcoming"]:
        if not item["flagged"] or item["level"] == "medium":
            continue
        if AgentProactiveAlert.objects.filter(
            is_resolved=False,
            category=AgentProactiveAlert.Category.VOLUNTEER,
            metadata__activity_id=item["activity_id"],
            metadata__kind="attendance_risk",
        ).exists():
            continue

        activity = CampaignActivity.objects.get(id=item["activity_id"])
        proposals = propose_invitations(activity, None, top_n=1, min_score=50)
        severity = (
            AgentProactiveAlert.Severity.CRITICAL if item["level"] == "critical"
            else AgentProactiveAlert.Severity.HIGH
        )
        alert = AgentProactiveAlert.objects.create(
            severity=severity,
            category=AgentProactiveAlert.Category.VOLUNTEER,
            title=f"Riesgo de ausentismo: '{item['title']}' ({item['confirmed']}/{item['required']} cupos)",
            summary=(
                f"Faltan {item['hours_left']} h. Con una asistencia histórica de {item['attendance_rate']:.0%} se esperan "
                f"≈{item['expected_attendance']} voluntarios; se recomienda reclutar {item['recruit_target']} más."
            ),
            recommended_action_proposal=proposals[0] if proposals else None,
            target_route="/campaigns",
            metadata={"activity_id": item["activity_id"], "kind": "attendance_risk", "campaign_id": item["campaign_id"]},
        )
        created.append(alert.id)
    return created


def run_campaign_agents_scan() -> dict:
    health_ids = run_campaign_health_scan()
    attendance_ids = run_attendance_scan()
    return {
        "health_alerts": health_ids,
        "attendance_alerts": attendance_ids,
        "new_alerts_created": len(health_ids) + len(attendance_ids),
    }


# =============================================================================
# 5. ASISTENTE DE CAMPAÑA (Copilot): actividades + habilidades + comunicado
# =============================================================================
PLAN_SYSTEM_PROMPT = (
    "Eres el Asistente de Planificación de Campañas de la Fundación Unifranz (Bolivia). "
    "Diseñas planes operativos realistas para campañas solidarias. "
    "Responde EXCLUSIVAMENTE con un JSON válido, sin texto adicional."
)


def _fallback_plan(campaign: Campaign, skill_names: list) -> dict:
    title = campaign.title
    picked = skill_names[:2]
    activities = [
        {
            "title": f"Convocatoria y difusión de '{title}'",
            "description": "Difusión en redes y comunidades para captar voluntarios y donantes.",
            "required_volunteers": 4, "skills": picked[:1], "is_urgent": False,
            "offset_days": 1, "duration_hours": 3, "requires_transport": False,
        },
        {
            "title": f"Jornada principal: {title}",
            "description": "Ejecución del trabajo de campo con equipos coordinados por un responsable.",
            "required_volunteers": 10, "skills": picked, "is_urgent": False,
            "offset_days": 5, "duration_hours": 5, "requires_transport": True,
        },
        {
            "title": "Cierre, balance y agradecimiento",
            "description": "Rendición de cuentas, registro fotográfico y agradecimiento a participantes.",
            "required_volunteers": 3, "skills": [], "is_urgent": False,
            "offset_days": 10, "duration_hours": 2, "requires_transport": False,
        },
    ]
    return {
        "activities": activities,
        "announcement": {
            "title": f"¡Súmate a '{title}'!",
            "content": (
                f"Te invitamos a participar en la campaña '{title}'. Inscríbete en una de nuestras actividades "
                "como voluntario o realiza tu donación. ¡Juntos hacemos la diferencia!"
            ),
            "is_urgent": False,
        },
        "rationale": "Plan base generado de forma determinista (el modelo de IA no estuvo disponible).",
    }


def _sanitize_plan(raw: dict, skills_catalog: dict) -> dict:
    activities, unmatched = [], set()
    for item in (raw.get("activities") or [])[:6]:
        title = str(item.get("title", "")).strip()[:255]
        if not title:
            continue
        skills = []
        for s in item.get("skills") or item.get("suggested_skills") or []:
            key = str(s).strip().lower()
            if key in skills_catalog and skills_catalog[key] not in skills:
                skills.append(skills_catalog[key])
            elif key:
                unmatched.add(str(s).strip())

        def _int(name, default, lo, hi):
            try:
                return int(_clamp(int(item.get(name, default)), lo, hi))
            except (TypeError, ValueError):
                return default

        activities.append({
            "title": title,
            "description": str(item.get("description", "")).strip(),
            "required_volunteers": _int("required_volunteers", 5, 1, 200),
            "skills": skills,
            "is_urgent": bool(item.get("is_urgent", False)),
            "offset_days": _int("offset_days", 0, 0, 120),
            "duration_hours": _int("duration_hours", 3, 1, 24),
            "requires_transport": bool(item.get("requires_transport", False)),
        })

    ann = raw.get("announcement") or {}
    announcement = None
    if str(ann.get("title", "")).strip() and str(ann.get("content", "")).strip():
        announcement = {
            "title": str(ann["title"]).strip()[:255],
            "content": str(ann["content"]).strip(),
            "is_urgent": bool(ann.get("is_urgent", False)),
        }
    return {
        "activities": activities,
        "announcement": announcement,
        "unmatched_skills": sorted(unmatched),
        "rationale": str(raw.get("rationale", "")).strip(),
    }


def generate_campaign_plan(campaign: Campaign, prompt: str = "") -> dict:
    skill_names = list(Skill.objects.order_by("name").values_list("name", flat=True)[:60])
    skills_catalog = {n.lower(): n for n in skill_names}
    existing = list(campaign.activities.values_list("title", flat=True)[:15])

    user_prompt = (
        f"Campaña: {campaign.title}\n"
        f"Descripción: {(campaign.description or '')[:700]}\n"
        f"Categoría: {campaign.category or 'N/D'} | Ciudad: {campaign.city or 'N/D'}\n"
        f"Inicio: {campaign.start_date} | Cierre: {campaign.end_date or 'sin definir'} | "
        f"Meta: Bs {campaign.goal_amount or 0}\n"
        f"Actividades ya existentes (no duplicar): {existing or 'ninguna'}\n"
        f"Habilidades disponibles en el sistema (usa SOLO estas): {skill_names or 'ninguna'}\n"
        f"Indicaciones del coordinador: {prompt or 'Sin indicaciones adicionales.'}\n\n"
        "Devuelve un JSON con esta forma exacta:\n"
        '{"activities":[{"title":"...","description":"...","required_volunteers":5,"skills":["..."],'
        '"is_urgent":false,"offset_days":0,"duration_hours":3,"requires_transport":false}],'
        '"announcement":{"title":"...","content":"...","is_urgent":false},'
        '"rationale":"por qué este plan"}\n'
        "Máximo 5 actividades coherentes y escalonadas en el tiempo (offset_days desde el inicio)."
    )

    source = "llm"
    try:
        raw_text = LLMClientWrapper().invoke(
            PLAN_SYSTEM_PROMPT, user_prompt, temperature=0.3, json_mode=True
        ).strip()
        if raw_text.startswith("```"):
            raw_text = raw_text.replace("```json", "").replace("```", "").strip()
        plan = _sanitize_plan(json.loads(raw_text), skills_catalog)
        if not plan["activities"]:
            raise ValueError("El modelo no devolvió actividades válidas.")
    except Exception:
        source = "fallback"
        plan = _sanitize_plan(_fallback_plan(campaign, skill_names), skills_catalog)

    plan["source"] = source
    plan["campaign_id"] = campaign.id
    return plan


def propose_campaign_plan(campaign: Campaign, plan: dict, user) -> list:
    """Convierte el plan (posiblemente editado por el humano) en propuestas HITL."""
    skills_catalog = {n.lower(): n for n in Skill.objects.values_list("name", flat=True)}
    clean = _sanitize_plan(plan or {}, skills_catalog)
    proposals = []

    if clean["activities"]:
        p = create_action_proposal(
            action_type=AgentActionProposal.ActionType.CREATE_CAMPAIGN_ACTIVITIES,
            title=f"Crear {len(clean['activities'])} actividad(es) en '{campaign.title}'",
            description="; ".join(a["title"] for a in clean["activities"]),
            payload={"campaign_id": campaign.id, "activities": clean["activities"]},
            requested_by=user,
            proposed_by_agent="campaign_planner_agent",
        )
        proposals.append(p)

    if clean["announcement"]:
        p = create_action_proposal(
            action_type=AgentActionProposal.ActionType.PUBLISH_CAMPAIGN_ANNOUNCEMENT,
            title=f"Publicar comunicado '{clean['announcement']['title']}'",
            description=clean["announcement"]["content"],
            payload={"campaign_id": campaign.id, **clean["announcement"]},
            requested_by=user,
            proposed_by_agent="campaign_planner_agent",
        )
        proposals.append(p)

    return proposals


def serialize_proposals(proposals: list) -> list:
    return [serialize_proposal(p) for p in proposals]

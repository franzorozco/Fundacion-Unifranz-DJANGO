"""
Agentes Especializados del Módulo /coordinator/help-requests.

Implementan lógica real de sistemas multi-agente y optimización sin depender de un LLM:

1. Agente de Triaje y Priorización (`rank_help_requests` reutilizado desde `inventory_agents`).
2. Agente Despachador de Verificadores en Campo (`recommend_verifiers_for_request`):
   Evalúa proximidad por ciudad/GPS, balanceo de carga pendiente, tasa histórica de
   cumplimiento y disponibilidad para sugerir al mejor supervisor verificador.
3. Agente Detector de Duplicados y Riesgo Operativo (`detect_duplicate_or_risk_requests`):
   Detecta solicitudes duplicadas (teléfono repetido, cercanía GPS < 150 m o alta similitud
   léxica en español) y casos críticos sin asignar > 24 h / con reportes inconsistentes.
4. Agente de Ruta de Verificación en Campo (`optimize_verification_route`):
   Ordena solicitudes pendientes/asignadas con GPS usando Nearest Neighbor + 2-opt
   (VRP) para optimizar el recorrido de los supervisores en terreno.
"""
from datetime import timedelta
from django.contrib.auth import get_user_model
from django.db.models import Count, Q
from django.utils import timezone

from agents.models import AgentActionProposal, AgentProactiveAlert
from agents.services.action_executor import serialize_proposal
from agents.services.campaign_agents import _create_unique_proposal
from agents.services.embeddings import normalize_text, tokenize_spanish
from agents.services.inventory_agents import (
    DEFAULT_DEPOT_COORDS,
    _clamp,
    _route_distance,
    _two_opt,
    rank_help_requests,
)
from agents.services.matching_engine import VolunteerMatchingEngine
from aid_requests.models import (
    HelpRequest,
    HelpRequestVerificationAssignment,
)

User = get_user_model()


def _text_jaccard(text_a: str, text_b: str) -> float:
    toks_a = set(tokenize_spanish(text_a or ""))
    toks_b = set(tokenize_spanish(text_b or ""))
    if not toks_a or not toks_b:
        return 0.0
    return len(toks_a & toks_b) / max(len(toks_a | toks_b), 1)


# =============================================================================
# 1. AGENTE DESPACHADOR DE VERIFICADORES EN CAMPO
# =============================================================================
def recommend_verifiers_for_request(help_request: HelpRequest, limit: int = 8) -> dict:
    """
    Evalúa supervisores con permiso `verify_help_request` ponderando:
    - Proximidad geográfica (ciudad / GPS)
    - Balanceo de carga operativa (asignaciones pendientes actuales)
    - Efectividad histórica (tasa de reportes completados)
    - Disponibilidad declarada
    """
    supervisors = (
        User.objects.filter(
            is_active=True,
            role__permissions__codename="verify_help_request",
        )
        .select_related("profile", "role")
        .annotate(
            pending_count=Count(
                "help_verification_assignments",
                filter=Q(
                    help_verification_assignments__status=HelpRequestVerificationAssignment.AssignmentStatus.PENDING
                ),
                distinct=True,
            ),
            completed_count=Count(
                "help_verification_assignments",
                filter=Q(
                    help_verification_assignments__status=HelpRequestVerificationAssignment.AssignmentStatus.COMPLETED
                ),
                distinct=True,
            ),
        )
        .distinct()
    )

    already_assigned_ids = set(
        HelpRequestVerificationAssignment.objects.filter(
            help_request=help_request,
            status=HelpRequestVerificationAssignment.AssignmentStatus.PENDING,
        ).values_list("verifier_id", flat=True)
    )

    req_city = normalize_text(help_request.ciudad or "").strip()
    scored = []

    for sup in supervisors:
        profile = getattr(sup, "profile", None)
        sup_city_raw = getattr(profile, "ciudad", "") or ""
        sup_city = normalize_text(sup_city_raw).strip()
        reasons = []

        # A. Proximidad geográfica (0 - 35 pts)
        geo_pts = 10
        sup_lat = getattr(profile, "lat", None)
        sup_lng = getattr(profile, "lng", None)
        dist_km = None
        if sup_lat is not None and sup_lng is not None and help_request.lat is not None and help_request.lng is not None:
            dist_km = round(
                VolunteerMatchingEngine.haversine_km(sup_lat, sup_lng, help_request.lat, help_request.lng),
                2,
            )
            if dist_km <= 5:
                geo_pts = 35
            elif dist_km <= 15:
                geo_pts = 28
            elif dist_km <= 35:
                geo_pts = 20
            else:
                geo_pts = 8
            reasons.append(f"Distancia estimada al caso: {dist_km} km.")
        elif req_city and sup_city and req_city == sup_city:
            geo_pts = 33
            reasons.append(f"Misma ciudad que el solicitante ({help_request.ciudad}).")
        elif not sup_city:
            geo_pts = 16
            reasons.append("Sin ciudad fija registrada en perfil.")
        else:
            reasons.append(f"Base en otra ciudad ({sup_city_raw}).")

        # B. Balanceo de carga operativa (0 - 35 pts)
        pending = int(getattr(sup, "pending_count", 0) or 0)
        load_pts = max(0, 35 - pending * 8)
        if pending == 0:
            reasons.append("Sin verificaciones pendientes (disponibilidad inmediata).")
        else:
            reasons.append(f"Carga actual: {pending} verificación(es) pendiente(s).")

        # C. Efectividad histórica (0 - 20 pts)
        completed = int(getattr(sup, "completed_count", 0) or 0)
        total_hist = completed + pending
        if total_hist == 0:
            hist_pts = 12
        else:
            rate = completed / total_hist
            hist_pts = round(8 + rate * 12)
            if completed > 0:
                reasons.append(f"Historial: {completed} verificación(es) completada(s).")

        # D. Disponibilidad (0 - 10 pts)
        is_available = bool(getattr(profile, "is_available", True))
        avail_pts = 10 if is_available else 2

        total_score = int(_clamp(round(geo_pts + load_pts + hist_pts + avail_pts), 0, 100))
        full_name = f"{sup.first_name or ''} {sup.last_name or ''}".strip() or sup.username

        scored.append({
            "verifier_id": sup.id,
            "username": sup.username,
            "full_name": full_name,
            "email": sup.email,
            "ciudad": sup_city_raw or None,
            "pending_assignments": pending,
            "completed_verifications": completed,
            "is_available": is_available,
            "already_assigned": sup.id in already_assigned_ids,
            "distance_km": dist_km,
            "match_score": total_score,
            "reasons": reasons,
        })

    scored.sort(key=lambda x: (not x["already_assigned"], x["match_score"]), reverse=True)
    return {
        "help_request_id": help_request.id,
        "help_request_title": help_request.title,
        "ciudad": help_request.ciudad,
        "count": len(scored),
        "recommended": scored[:limit],
    }


def propose_verifier_assignment(
    help_request_id: int,
    verifier_id: int,
    user,
    reason: str = "",
) -> list:
    hr = HelpRequest.objects.get(id=help_request_id)
    verifier = User.objects.get(id=verifier_id)
    final_reason = reason.strip() or (
        f"Supervisor recomendado por Agente Despachador para verificar caso #{hr.id} en {hr.ciudad}."
    )
    p = _create_unique_proposal(
        AgentActionProposal.ActionType.ASSIGN_VERIFIER_TO_HELP_REQUEST,
        f"Asignar verificador {verifier.username} a solicitud #{hr.id}",
        final_reason,
        {
            "help_request_id": hr.id,
            "verifier_email": verifier.email,
            "reason": final_reason,
        },
        user,
        "verifier_dispatcher_agent",
        ["help_request_id", "verifier_email"],
    )
    return [serialize_proposal(p)] if p else []


# =============================================================================
# 2. AGENTE DETECTOR DE DUPLICADOS Y RIESGO OPERATIVO
# =============================================================================
def detect_duplicate_or_risk_requests(days: int = 30, limit: int = 25) -> dict:
    """
    Detecta posibles solicitudes duplicadas y riesgos de control interno:
    - Teléfono repetido en solicitudes abiertas distintas
    - Cercanía geográfica < 150 metros en la misma ciudad con descripción/ítems similares
    - Alta similitud léxica (>= 0.65) entre solicitudes recientes
    - Riesgo SLA: solicitudes sin asignar > 24 h o casos marcados no genuinos
    """
    now = timezone.now()
    cutoff = now - timedelta(days=days)
    recent = list(
        HelpRequest.objects.filter(created_at__gte=cutoff)
        .exclude(status=HelpRequest.Status.REJECTED)
        .select_related("user", "verification_report")
        .prefetch_related("items")
        .order_by("-created_at")[:120]
    )

    duplicates = []
    seen_pairs = set()

    for i in range(len(recent)):
        a = recent[i]
        phone_a = "".join(ch for ch in (a.contact_phone or "") if ch.isdigit())
        city_a = normalize_text(a.ciudad or "").strip()
        text_a = f"{a.title} {a.description} " + " ".join(it.item_name for it in a.items.all())

        for j in range(i + 1, len(recent)):
            b = recent[j]
            pair_key = (min(a.id, b.id), max(a.id, b.id))
            if pair_key in seen_pairs:
                continue

            reasons = []
            risk_score = 0

            phone_b = "".join(ch for ch in (b.contact_phone or "") if ch.isdigit())
            if len(phone_a) >= 6 and phone_a == phone_b:
                risk_score += 50
                reasons.append(f"Mismo teléfono de contacto ({a.contact_phone}).")

            city_b = normalize_text(b.ciudad or "").strip()
            if a.lat is not None and a.lng is not None and b.lat is not None and b.lng is not None:
                dist_km = VolunteerMatchingEngine.haversine_km(a.lat, a.lng, b.lat, b.lng)
                if dist_km <= 0.15:
                    risk_score += 35
                    reasons.append(f"Coordenadas casi idénticas ({int(dist_km * 1000)} m de distancia).")

            sim = _text_jaccard(
                text_a,
                f"{b.title} {b.description} " + " ".join(it.item_name for it in b.items.all()),
            )
            if sim >= 0.55 and city_a == city_b:
                risk_score += round(sim * 50)
                reasons.append(f"Similitud textual alta ({int(sim * 100)}%) en {a.ciudad}.")

            if risk_score >= 45:
                seen_pairs.add(pair_key)
                duplicates.append({
                    "request_a": {
                        "id": a.id,
                        "title": a.title,
                        "contact_name": a.contact_name,
                        "ciudad": a.ciudad,
                        "status": a.status,
                    },
                    "request_b": {
                        "id": b.id,
                        "title": b.title,
                        "contact_name": b.contact_name,
                        "ciudad": b.ciudad,
                        "status": b.status,
                    },
                    "similarity_score": min(100, risk_score),
                    "reasons": reasons,
                })

    duplicates.sort(key=lambda x: x["similarity_score"], reverse=True)

    sla_breaches = []
    risk_flags = []
    for hr in recent:
        wait_h = max((now - hr.created_at).total_seconds() / 3600.0, 0.0) if hr.created_at else 0.0
        if hr.status == HelpRequest.Status.PENDING and wait_h >= 24:
            sla_breaches.append({
                "help_request_id": hr.id,
                "title": hr.title,
                "ciudad": hr.ciudad,
                "request_type": hr.get_request_type_display(),
                "wait_hours": round(wait_h, 1),
                "severity": "critical" if wait_h >= 48 or hr.request_type == HelpRequest.RequestType.DISASTER_VICTIM else "high",
            })

        rep = getattr(hr, "verification_report", None)
        if rep and not rep.is_verified_genuine and hr.status != HelpRequest.Status.REJECTED:
            risk_flags.append({
                "help_request_id": hr.id,
                "title": hr.title,
                "ciudad": hr.ciudad,
                "flag": "Reporte de campo marcó el caso como NO genuino, pero la solicitud sigue abierta.",
            })

    return {
        "duplicate_pairs": duplicates[:limit],
        "duplicates_count": len(duplicates),
        "sla_breaches": sla_breaches[:limit],
        "sla_breaches_count": len(sla_breaches),
        "risk_flags": risk_flags[:limit],
        "risk_flags_count": len(risk_flags),
    }


# =============================================================================
# 3. AGENTE DE RUTA DE VERIFICACIÓN EN CAMPO (VRP 2-opt)
# =============================================================================
def optimize_verification_route(
    city: str = None,
    origin_lat: float = None,
    origin_lng: float = None,
    max_stops: int = 10,
) -> dict:
    """
    Ordena las visitas de verificación pendientes o asignadas (con coordenadas GPS)
    minimizando la distancia total de recorrido con Nearest Neighbor + 2-opt.
    """
    triage = rank_help_requests(limit=60, status_filter="open")
    candidates = [
        r for r in triage["requests"]
        if r["status"] in (HelpRequest.Status.PENDING, HelpRequest.Status.ASSIGNED)
        and r["lat"] is not None
        and r["lng"] is not None
    ]

    if city:
        city_norm = normalize_text(city).strip()
        candidates = [r for r in candidates if normalize_text(r["ciudad"]).strip() == city_norm]

    stops = candidates[:max_stops]
    if not stops:
        return {
            "stops_count": 0,
            "ordered_stops": [],
            "total_distance_km": 0.0,
            "unoptimized_distance_km": 0.0,
            "distance_saved_km": 0.0,
            "savings_pct": 0.0,
            "estimated_duration_min": 0,
            "message": "No hay solicitudes pendientes o asignadas con coordenadas GPS válidas para rutear.",
        }

    depot = (
        (float(origin_lat), float(origin_lng))
        if origin_lat is not None and origin_lng is not None
        else DEFAULT_DEPOT_COORDS
    )

    unoptimized_dist = _route_distance(depot, stops)
    remaining = list(stops)
    nn_route = []
    cur = depot
    while remaining:
        nearest_idx = min(
            range(len(remaining)),
            key=lambda idx: VolunteerMatchingEngine.haversine_km(
                cur[0], cur[1], remaining[idx]["lat"], remaining[idx]["lng"]
            ),
        )
        chosen = remaining.pop(nearest_idx)
        nn_route.append(chosen)
        cur = (chosen["lat"], chosen["lng"])

    optimized = _two_opt(depot, nn_route)
    total_dist = _route_distance(depot, optimized)
    saved_km = max(unoptimized_dist - total_dist, 0.0)
    savings_pct = round((saved_km / unoptimized_dist) * 100, 1) if unoptimized_dist > 0 else 0.0

    ordered_out = []
    prev = depot
    cum_km = 0.0
    for idx, st in enumerate(optimized, start=1):
        leg_km = VolunteerMatchingEngine.haversine_km(prev[0], prev[1], st["lat"], st["lng"])
        cum_km += leg_km
        ordered_out.append({
            "stop_number": idx,
            "help_request_id": st["help_request_id"],
            "title": st["title"],
            "status": st["status"],
            "status_label": st["status_label"],
            "contact_name": st["contact_name"],
            "contact_phone": st["contact_phone"],
            "ciudad": st["ciudad"],
            "direccion": st["direccion"],
            "lat": st["lat"],
            "lng": st["lng"],
            "vulnerability_score": st["vulnerability_score"],
            "level": st["level"],
            "leg_distance_km": round(leg_km, 2),
            "cumulative_distance_km": round(cum_km, 2),
        })
        prev = (st["lat"], st["lng"])

    est_minutes = int(round((total_dist / 25.0) * 60 + len(ordered_out) * 15))
    return {
        "stops_count": len(ordered_out),
        "origin": {"lat": depot[0], "lng": depot[1]},
        "total_distance_km": round(total_dist, 2),
        "unoptimized_distance_km": round(unoptimized_dist, 2),
        "distance_saved_km": round(saved_km, 2),
        "savings_pct": savings_pct,
        "estimated_duration_min": est_minutes,
        "ordered_stops": ordered_out,
    }


# =============================================================================
# 4. ESCÁNER PROACTIVO DE SOLICITUDES DE AYUDA
# =============================================================================
def run_help_requests_agents_scan() -> dict:
    audit = detect_duplicate_or_risk_requests(days=21, limit=15)
    created_ids = []

    for sla in audit["sla_breaches"]:
        title = f"SLA verificación vencido: Solicitud #{sla['help_request_id']}"
        exists = AgentProactiveAlert.objects.filter(
            title=title, is_resolved=False
        ).exists()
        if exists:
            continue
        alert = AgentProactiveAlert.objects.create(
            severity=(
                AgentProactiveAlert.Severity.CRITICAL
                if sla["severity"] == "critical"
                else AgentProactiveAlert.Severity.HIGH
            ),
            category=AgentProactiveAlert.Category.HELP_REQUEST,
            title=title,
            summary=(
                f"La solicitud '{sla['title']}' en {sla['ciudad']} ({sla['request_type']}) lleva "
                f"{sla['wait_hours']}h esperando asignación de supervisor. "
                "Abrir el Despachador de Verificadores IA en /coordinator/help-requests."
            ),
            target_route="/coordinator/help-requests",
            metadata={"help_request_id": sla["help_request_id"], "wait_hours": sla["wait_hours"]},
        )
        created_ids.append(alert.id)

    for dup in audit["duplicate_pairs"]:
        if dup["similarity_score"] < 65:
            continue
        title = f"Posible solicitud duplicada: #{dup['request_a']['id']} vs #{dup['request_b']['id']}"
        if AgentProactiveAlert.objects.filter(title=title, is_resolved=False).exists():
            continue
        alert = AgentProactiveAlert.objects.create(
            severity=AgentProactiveAlert.Severity.MEDIUM,
            category=AgentProactiveAlert.Category.HELP_REQUEST,
            title=title,
            summary=(
                f"Similitud {dup['similarity_score']}% entre '{dup['request_a']['title']}' y "
                f"'{dup['request_b']['title']}': {' '.join(dup['reasons'])} "
                "Revisar en Detector de Duplicados dentro de /coordinator/help-requests."
            ),
            target_route="/coordinator/help-requests",
            metadata={
                "request_a": dup["request_a"]["id"],
                "request_b": dup["request_b"]["id"],
                "score": dup["similarity_score"],
            },
        )
        created_ids.append(alert.id)

    return {"new_alerts_created": len(created_ids), "alert_ids": created_ids}

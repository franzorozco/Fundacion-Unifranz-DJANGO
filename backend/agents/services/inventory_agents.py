"""
Agentes Especializados del Módulo /inventario-donaciones.

Implementan lógica real de IA simbólica, optimización matemática y sistemas multi-agente
sin depender de un LLM:

1. Agente de Triaje y Priorización (`rank_help_requests`):
   Calcula un Índice de Vulnerabilidad (0-100) usando urgencia verificada, grupos vulnerables,
   tamaño del hogar, tipo de emergencia y SLA de espera (horas sin atención).
2. Agente de Emparejamiento Óptimo Inventario <-> Solicitantes (`match_inventory_to_requests`):
   Normaliza nombres de artículos en español (sin tildes ni stopwords), calcula similitud
   y cobertura porcentual, resolviendo conflictos a favor del solicitante más vulnerable.
3. Agente Optimizador de Rutas de Entrega (`optimize_delivery_route`):
   Heurística VRP (Nearest Neighbor + mejora local 2-opt) con distancia Haversine sobre GPS
   real de solicitantes, reportando kilómetros ahorrados y mejor voluntario para la ruta.
4. Agente Detector de Déficit y Stock Estancado (`detect_inventory_deficits_and_stagnation`):
   Compara demanda verificada/abierta contra inventario activo para detectar faltantes críticos
   y donaciones estancadas sin despacho.
5. Árbitro Multi-Agente de Destino (`arbitrate_all_inventory`):
   Enfrenta las pujas de `aid_requests_agent` (entrega directa a solicitante) vs.
   `campaigns_agent` (asignación a campaña rezagada) para recomendar el mejor destino.
"""
from collections import defaultdict
from datetime import timedelta
from django.contrib.auth import get_user_model
from django.db.models import Q
from django.utils import timezone

from agents.models import AgentActionProposal, AgentProactiveAlert
from agents.services.action_executor import create_action_proposal, serialize_proposal
from agents.services.campaign_agents import _create_unique_proposal, _pending_proposal_exists, suggest_donation_coverage
from agents.services.embeddings import normalize_text, tokenize_spanish
from agents.services.matching_engine import VolunteerMatchingEngine
from aid_requests.models import HelpRequest
from donations.models import Donation

User = get_user_model()

OPEN_HELP_STATUSES = (
    HelpRequest.Status.PENDING,
    HelpRequest.Status.ASSIGNED,
    HelpRequest.Status.VERIFIED,
)
INVENTORY_STATUSES = (
    Donation.DonationStatus.ACCEPTED,
    Donation.DonationStatus.RECEIVED,
)
URGENCY_SCORES = {
    "critical": 40,
    "high": 30,
    "medium": 18,
    "low": 8,
}
VULNERABLE_GROUP_LABELS = {
    "children": "Niños",
    "elderly": "Adultos mayores",
    "disabled": "Discapacidad",
    "chronically_ill": "Enfermedad crónica",
}
DEFAULT_DEPOT_COORDS = (-17.3935, -66.1570)  # Cochabamba centro por defecto


def _clamp(val: float, low: float, high: float) -> float:
    return max(low, min(high, val))


def _normalize_item_key(name: str) -> str:
    tokens = tokenize_spanish(name or "")
    if tokens:
        return " ".join(sorted(tokens))
    return normalize_text(name or "").strip()


def _items_similarity(don_item_name: str, req_item_name: str) -> float:
    """Similitud léxica normalizada [0.0, 1.0] entre un ítem de inventario y uno solicitado."""
    norm_d = normalize_text(don_item_name).strip()
    norm_r = normalize_text(req_item_name).strip()
    if not norm_d or not norm_r:
        return 0.0
    if norm_d == norm_r:
        return 1.0
    if len(norm_d) >= 4 and len(norm_r) >= 4 and (norm_d in norm_r or norm_r in norm_d):
        return 0.85

    toks_d = set(tokenize_spanish(don_item_name))
    toks_r = set(tokenize_spanish(req_item_name))
    if not toks_d or not toks_r:
        return 0.0

    # Coincidencia por raíz simple (ej. frazada vs frazadas, medicamento vs medicamentos)
    matched = 0
    for td in toks_d:
        for tr in toks_r:
            if td == tr or (len(td) >= 4 and len(tr) >= 4 and (td[:4] == tr[:4])):
                matched += 1
                break

    union_len = len(toks_d | toks_r)
    return round(matched / max(union_len, 1), 3)


def _priority_level(score: int) -> tuple:
    if score >= 75:
        return "critical", "Crítica"
    if score >= 55:
        return "high", "Alta"
    if score >= 35:
        return "medium", "Media"
    return "low", "Baja"


# =============================================================================
# 1. AGENTE DE TRIAJE Y PRIORIZACIÓN (Índice de Vulnerabilidad 0-100)
# =============================================================================
def score_help_request(hr: HelpRequest, now=None) -> dict:
    now = now or timezone.now()
    report = getattr(hr, "verification_report", None)
    reasons = []

    # A. Urgencia y verificación (0 - 48 pts)
    urgency_pts = 0
    urgency_label = "Sin reporte"
    if report:
        urgency_pts = URGENCY_SCORES.get(report.urgency_level, 18)
        urgency_label = report.get_urgency_level_display()
        reasons.append(f"Urgencia verificada en sitio: {urgency_label}.")
        if hr.status == HelpRequest.Status.VERIFIED and report.is_verified_genuine:
            urgency_pts += 8
            reasons.append("Solicitud verificada genuinamente en terreno.")
    else:
        inferred = {
            HelpRequest.RequestType.DISASTER_VICTIM: 28,
            HelpRequest.RequestType.SUPPLIES: 16,
            HelpRequest.RequestType.VOLUNTEERS: 10,
            HelpRequest.RequestType.OTHER: 10,
        }
        urgency_pts = inferred.get(hr.request_type, 10)
        reasons.append("Pendiente de verificación en sitio (urgencia estimada por tipo).")

    # B. Vulnerabilidad familiar (0 - 20 pts)
    household_size = (report.household_size if report and report.household_size else 1)
    vuln_groups = (report.vulnerable_groups if report and isinstance(report.vulnerable_groups, list) else [])
    household_pts = min(max(household_size - 1, 0) * 2.5, 10) + min(len(vuln_groups) * 4, 10)
    if household_size > 1:
        reasons.append(f"Hogar de {household_size} persona(s).")
    if vuln_groups:
        labels = [VULNERABLE_GROUP_LABELS.get(g, g) for g in vuln_groups]
        reasons.append(f"Grupos vulnerables: {', '.join(labels)}.")

    # C. Tiempo de espera SLA 48h (0 - 22 pts)
    wait_hours = max((now - hr.created_at).total_seconds() / 3600.0, 0.0) if hr.created_at else 0.0
    sla_pts = round(min((wait_hours / 48.0) * 22.0, 22.0), 1)
    if wait_hours >= 48:
        reasons.append(f"Excedió SLA de 48h ({wait_hours:.0f}h en espera).")
    elif wait_hours >= 24:
        reasons.append(f"Lleva {wait_hours:.0f}h esperando atención.")

    # D. Tipo de emergencia (0 - 10 pts)
    emergency_pts = (
        10 if hr.request_type == HelpRequest.RequestType.DISASTER_VICTIM
        else 6 if hr.request_type == HelpRequest.RequestType.SUPPLIES
        else 2
    )
    if hr.request_type == HelpRequest.RequestType.DISASTER_VICTIM:
        reasons.append("Caso de persona damnificada (prioridad humanitaria).")

    total_score = int(_clamp(round(urgency_pts + household_pts + sla_pts + emergency_pts), 0, 100))
    level, level_label = _priority_level(total_score)

    items = [
        {
            "id": it.id,
            "name": it.item_name,
            "quantity": it.quantity,
            "unit": it.unit or "unidades",
        }
        for it in hr.items.all()
    ]

    return {
        "help_request_id": hr.id,
        "title": hr.title,
        "description": hr.description,
        "request_type": hr.request_type,
        "request_type_label": hr.get_request_type_display(),
        "status": hr.status,
        "status_label": hr.get_status_display(),
        "contact_name": hr.contact_name,
        "contact_phone": hr.contact_phone,
        "ciudad": hr.ciudad,
        "direccion": hr.direccion,
        "lat": hr.lat,
        "lng": hr.lng,
        "is_verified": hr.status == HelpRequest.Status.VERIFIED,
        "urgency_level": report.urgency_level if report else "unverified",
        "urgency_label": urgency_label,
        "household_size": household_size,
        "vulnerable_groups": vuln_groups,
        "wait_hours": round(wait_hours, 1),
        "vulnerability_score": total_score,
        "level": level,
        "level_label": level_label,
        "breakdown": {
            "urgency": round(urgency_pts, 1),
            "household": round(household_pts, 1),
            "sla_wait": round(sla_pts, 1),
            "emergency": emergency_pts,
        },
        "items": items,
        "reasons": reasons,
    }


def rank_help_requests(limit: int = 20, status_filter: str = "open") -> dict:
    qs = HelpRequest.objects.select_related("user", "verification_report").prefetch_related("items")
    if status_filter == "verified":
        qs = qs.filter(status=HelpRequest.Status.VERIFIED)
    elif status_filter == "open":
        qs = qs.filter(status__in=OPEN_HELP_STATUSES)

    now = timezone.now()
    scored = [score_help_request(hr, now=now) for hr in qs]
    scored.sort(key=lambda x: x["vulnerability_score"], reverse=True)

    return {
        "count": len(scored),
        "critical_count": sum(1 for x in scored if x["level"] in ("critical", "high")),
        "verified_count": sum(1 for x in scored if x["is_verified"]),
        "requests": scored[:limit],
    }


# =============================================================================
# 2. AGENTE DE EMPAREJAMIENTO ÓPTIMO INVENTARIO <-> SOLICITANTES
# =============================================================================
def _score_donation_vs_request(donation: Donation, hr_data: dict) -> dict:
    don_items = list(donation.items.all())
    req_items = hr_data.get("items", [])
    matched_items = []
    coverage_ratio = 0.0

    if req_items and don_items:
        total_req_qty = sum(max(i["quantity"], 1) for i in req_items)
        covered_qty = 0.0

        for req_it in req_items:
            best_sim = 0.0
            best_don_it = None
            for don_it in don_items:
                sim = _items_similarity(don_it.name, req_it["name"])
                if sim > best_sim:
                    best_sim = sim
                    best_don_it = don_it

            if best_sim >= 0.45 and best_don_it is not None:
                usable_qty = min(best_don_it.quantity, req_it["quantity"])
                covered_qty += usable_qty * best_sim
                matched_items.append({
                    "requested_item": req_it["name"],
                    "requested_qty": req_it["quantity"],
                    "donation_item": best_don_it.name,
                    "donation_qty": best_don_it.quantity,
                    "similarity": round(best_sim * 100),
                })

        coverage_ratio = min(covered_qty / max(total_req_qty, 1), 1.0)
    else:
        # Cruce textual entre notas/items de la donación y descripción/título de la solicitud
        d_text = " ".join([i.name for i in don_items] + [donation.notes or ""])
        r_text = f"{hr_data['title']} {hr_data['description']}"
        toks_d = set(tokenize_spanish(d_text))
        toks_r = set(tokenize_spanish(r_text))
        if toks_d and toks_r:
            overlap = len(toks_d & toks_r) / max(min(len(toks_r), 5), 1)
            coverage_ratio = min(overlap * 0.7, 0.7)
        elif float(donation.money_amount or 0) > 0:
            # Aporte monetario puede cubrir cualquier solicitud urgente verificada
            coverage_ratio = 0.35 if hr_data["is_verified"] else 0.2

    vuln_pts = (hr_data["vulnerability_score"] / 100.0) * 35.0
    coverage_pts = coverage_ratio * 55.0
    notes_sim = 0.0
    if donation.notes:
        d_toks = set(tokenize_spanish(donation.notes))
        r_toks = set(tokenize_spanish(f"{hr_data['title']} {hr_data['ciudad']}"))
        if d_toks & r_toks:
            notes_sim = 10.0

    # Bonus si la donación es monetaria o ítems sin coincidencia directa pero hay alta vulnerabilidad
    match_score = int(_clamp(round(coverage_pts + vuln_pts + notes_sim), 0, 100))

    reasons = []
    if matched_items:
        pairs = ", ".join(f"{m['donation_item']} -> {m['requested_item']}" for m in matched_items[:3])
        reasons.append(f"Coincidencia directa de ítems ({round(coverage_ratio * 100)}% cobertura): {pairs}.")
    elif float(donation.money_amount or 0) > 0:
        reasons.append(f"Fondo monetario (${float(donation.money_amount):.2f}) utilizable para cubrir la necesidad.")
    else:
        reasons.append("Sin coincidencia exacta de ítems; evaluado por contexto y urgencia.")

    reasons.append(
        f"Prioridad del solicitante: {hr_data['vulnerability_score']}/100 ({hr_data['level_label']}, {hr_data['ciudad']})."
    )

    return {
        "donation_id": donation.id,
        "donor_username": donation.donor.username if donation.donor else "Anónimo",
        "donation_items": [f"{i.name} (x{i.quantity})" for i in don_items],
        "money_amount": float(donation.money_amount or 0),
        "help_request_id": hr_data["help_request_id"],
        "help_request_title": hr_data["title"],
        "contact_name": hr_data["contact_name"],
        "ciudad": hr_data["ciudad"],
        "vulnerability_score": hr_data["vulnerability_score"],
        "level": hr_data["level"],
        "level_label": hr_data["level_label"],
        "coverage_pct": round(coverage_ratio * 100, 1),
        "match_score": match_score,
        "matched_items": matched_items,
        "reasons": reasons,
        "already_proposed": _pending_proposal_exists(
            AgentActionProposal.ActionType.DISTRIBUTE_DONATION_TO_HELP_REQUEST,
            donation_id=donation.id,
            help_request_id=hr_data["help_request_id"],
        ),
    }


def match_inventory_to_requests(donation_id: int = None, limit: int = 12) -> dict:
    triage = rank_help_requests(limit=30, status_filter="open")
    open_requests = triage["requests"]

    don_qs = (
        Donation.objects.filter(status__in=INVENTORY_STATUSES)
        .select_related("donor", "campaign")
        .prefetch_related("items")
        .order_by("-created_at")
    )
    if donation_id:
        don_qs = don_qs.filter(id=donation_id)

    donations = list(don_qs[:40])
    if not donations or not open_requests:
        return {
            "inventory_count": len(donations),
            "open_requests_count": len(open_requests),
            "matches": [],
            "conflict_resolutions": [],
        }

    all_pairs = []
    for don in donations:
        best_for_don = []
        for hr_data in open_requests:
            pair = _score_donation_vs_request(don, hr_data)
            # Filtrar pares sin señal real salvo que la donación sea monetaria y solicitante verificado
            if pair["matched_items"] or pair["coverage_pct"] >= 15 or (pair["money_amount"] > 0 and hr_data["is_verified"]):
                best_for_don.append(pair)
        best_for_don.sort(key=lambda m: (m["match_score"], m["vulnerability_score"]), reverse=True)
        all_pairs.extend(best_for_don[:3])

    all_pairs.sort(key=lambda m: (m["match_score"], m["vulnerability_score"]), reverse=True)

    # Resolución de conflictos greedy: cada donación se asigna al solicitante más vulnerable compatible
    assigned_donations = set()
    conflict_resolutions = []
    by_don = defaultdict(list)
    for p in all_pairs:
        by_don[p["donation_id"]].append(p)

    for don_id, candidates in by_don.items():
        if len(candidates) >= 2 and don_id not in assigned_donations:
            winner = max(candidates, key=lambda c: (c["vulnerability_score"], c["match_score"]))
            runner_up = [c for c in candidates if c["help_request_id"] != winner["help_request_id"]][0]
            assigned_donations.add(don_id)
            conflict_resolutions.append({
                "donation_id": don_id,
                "winner_request_id": winner["help_request_id"],
                "winner_name": winner["contact_name"],
                "winner_vulnerability": winner["vulnerability_score"],
                "runner_up_request_id": runner_up["help_request_id"],
                "runner_up_name": runner_up["contact_name"],
                "runner_up_vulnerability": runner_up["vulnerability_score"],
                "explanation": (
                    f"Donación #{don_id} disputada entre '{winner['help_request_title']}' "
                    f"(vulnerabilidad {winner['vulnerability_score']}/100) y '{runner_up['help_request_title']}' "
                    f"({runner_up['vulnerability_score']}/100). Priorizada para {winner['contact_name']}."
                ),
            })

    return {
        "inventory_count": len(donations),
        "open_requests_count": len(open_requests),
        "matches": all_pairs[:limit],
        "conflict_resolutions": conflict_resolutions[:5],
    }


# =============================================================================
# 3. AGENTE OPTIMIZADOR DE RUTAS DE ENTREGA (Nearest Neighbor + 2-opt VRP)
# =============================================================================
def _route_distance(depot: tuple, stops: list) -> float:
    if not stops:
        return 0.0
    total = VolunteerMatchingEngine.haversine_km(depot[0], depot[1], stops[0]["lat"], stops[0]["lng"])
    for idx in range(len(stops) - 1):
        total += VolunteerMatchingEngine.haversine_km(
            stops[idx]["lat"], stops[idx]["lng"], stops[idx + 1]["lat"], stops[idx + 1]["lng"]
        )
    return total


def _two_opt(depot: tuple, route: list) -> list:
    if len(route) < 3:
        return route
    best = list(route)
    best_dist = _route_distance(depot, best)
    improved = True
    while improved:
        improved = False
        for i in range(len(best) - 1):
            for j in range(i + 1, len(best)):
                candidate = best[:i] + list(reversed(best[i : j + 1])) + best[j + 1 :]
                cand_dist = _route_distance(depot, candidate)
                if cand_dist + 1e-6 < best_dist:
                    best = candidate
                    best_dist = cand_dist
                    improved = True
    return best


def optimize_delivery_route(
    city: str = None,
    request_ids: list = None,
    origin_lat: float = None,
    origin_lng: float = None,
    max_stops: int = 8,
) -> dict:
    triage = rank_help_requests(limit=40, status_filter="open")
    candidates = [
        r for r in triage["requests"]
        if r["lat"] is not None and r["lng"] is not None
    ]

    if city:
        city_norm = normalize_text(city).strip()
        candidates = [r for r in candidates if normalize_text(r["ciudad"]).strip() == city_norm]

    if request_ids:
        id_set = {int(rid) for rid in request_ids}
        candidates = [r for r in candidates if r["help_request_id"] in id_set]

    stops = candidates[:max_stops]
    if not stops:
        return {
            "stops_count": 0,
            "ordered_stops": [],
            "total_distance_km": 0.0,
            "unoptimized_distance_km": 0.0,
            "distance_saved_km": 0.0,
            "savings_pct": 0.0,
            "recommended_volunteer": None,
            "message": "No hay solicitudes abiertas con coordenadas GPS válidas para calcular ruta.",
        }

    if origin_lat is not None and origin_lng is not None:
        depot = (float(origin_lat), float(origin_lng))
    else:
        depot = DEFAULT_DEPOT_COORDS

    unoptimized_dist = _route_distance(depot, stops)

    # Nearest Neighbor desde el depósito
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
            "order": idx,
            "help_request_id": st["help_request_id"],
            "title": st["title"],
            "contact_name": st["contact_name"],
            "contact_phone": st["contact_phone"],
            "ciudad": st["ciudad"],
            "direccion": st["direccion"],
            "lat": st["lat"],
            "lng": st["lng"],
            "vulnerability_score": st["vulnerability_score"],
            "level": st["level"],
            "level_label": st["level_label"],
            "leg_distance_km": round(leg_km, 2),
            "cumulative_distance_km": round(cum_km, 2),
            "items": st["items"],
        })
        prev = (st["lat"], st["lng"])

    # Sugerir mejor voluntario disponible cerca de la primera parada / ciudad
    target_city = city or ordered_out[0]["ciudad"]
    recommended_vol = _find_best_delivery_volunteer(target_city, (ordered_out[0]["lat"], ordered_out[0]["lng"]))

    return {
        "depot": {"lat": depot[0], "lng": depot[1]},
        "city": target_city,
        "stops_count": len(ordered_out),
        "ordered_stops": ordered_out,
        "total_distance_km": round(total_dist, 2),
        "unoptimized_distance_km": round(unoptimized_dist, 2),
        "distance_saved_km": round(saved_km, 2),
        "savings_pct": savings_pct,
        "estimated_duration_min": int(round((total_dist / 25.0) * 60 + len(ordered_out) * 10)),
        "recommended_volunteer": recommended_vol,
    }


def _find_best_delivery_volunteer(city: str, stop_coords: tuple):
    vols = (
        User.objects.filter(is_active=True)
        .filter(Q(role__name__iexact="Voluntario") | Q(role__permissions__codename="participate_activities"))
        .filter(Q(profile__isnull=True) | Q(profile__is_available=True))
        .select_related("profile")
        .distinct()
    )
    best = None
    best_score = -1
    city_norm = normalize_text(city or "").strip()

    for v in vols:
        profile = getattr(v, "profile", None)
        score = 20
        dist_km = None
        if profile and profile.ciudad and city_norm and normalize_text(profile.ciudad).strip() == city_norm:
            score += 40
        if profile and profile.lat is not None and profile.lng is not None:
            dist_km = round(VolunteerMatchingEngine.haversine_km(profile.lat, profile.lng, *stop_coords), 1)
            score += max(0, 30 - int(dist_km))
        if profile and profile.experience_level:
            score += profile.experience_level * 2

        if score > best_score:
            best_score = score
            best = {
                "id": v.id,
                "username": v.username,
                "email": v.email,
                "city": profile.ciudad if profile else None,
                "distance_km": dist_km,
                "score": min(score, 100),
            }
    return best


# =============================================================================
# 4. AGENTE DETECTOR DE DÉFICIT Y STOCK ESTANCADO (Proactivo Nivel 5)
# =============================================================================
def detect_inventory_deficits_and_stagnation(stagnant_days: int = 7) -> dict:
    now = timezone.now()
    cutoff = now - timedelta(days=stagnant_days)

    # Stock disponible agrupado por clave normalizada
    stock_by_key = defaultdict(lambda: {"name": "", "available_qty": 0, "donation_ids": []})
    stagnant_donations = []

    inv_donations = (
        Donation.objects.filter(status__in=INVENTORY_STATUSES)
        .select_related("donor")
        .prefetch_related("items")
        .order_by("created_at")
    )
    for d in inv_donations:
        for item in d.items.all():
            key = _normalize_item_key(item.name)
            if not key:
                continue
            if not stock_by_key[key]["name"]:
                stock_by_key[key]["name"] = item.name
            stock_by_key[key]["available_qty"] += item.quantity
            if d.id not in stock_by_key[key]["donation_ids"]:
                stock_by_key[key]["donation_ids"].append(d.id)

        if d.created_at and d.created_at <= cutoff:
            age_days = int((now - d.created_at).total_seconds() // 86400)
            stagnant_donations.append({
                "donation_id": d.id,
                "donor_username": d.donor.username if d.donor else "Anónimo",
                "age_days": age_days,
                "money_amount": float(d.money_amount or 0),
                "items": [f"{i.name} (x{i.quantity})" for i in d.items.all()],
                "destination_type": d.destination_type,
            })

    # Demanda abierta agrupada por clave normalizada
    demand_by_key = defaultdict(lambda: {"name": "", "requested_qty": 0, "urgent_requests": 0, "request_ids": []})
    open_hrs = HelpRequest.objects.filter(status__in=OPEN_HELP_STATUSES).select_related("verification_report").prefetch_related("items")
    for hr in open_hrs:
        rep = getattr(hr, "verification_report", None)
        is_urgent = (rep and rep.urgency_level in ("critical", "high")) or hr.request_type == HelpRequest.RequestType.DISASTER_VICTIM
        for req_item in hr.items.all():
            key = _normalize_item_key(req_item.item_name)
            if not key:
                continue
            if not demand_by_key[key]["name"]:
                demand_by_key[key]["name"] = req_item.item_name
            demand_by_key[key]["requested_qty"] += req_item.quantity
            if is_urgent:
                demand_by_key[key]["urgent_requests"] += 1
            if hr.id not in demand_by_key[key]["request_ids"]:
                demand_by_key[key]["request_ids"].append(hr.id)

    deficits = []
    for key, dem in demand_by_key.items():
        # Buscar también coincidencia parcial en stock si no es exacta la clave
        avail = stock_by_key[key]["available_qty"] if key in stock_by_key else 0
        if avail == 0:
            for s_key, s_val in stock_by_key.items():
                if _items_similarity(s_val["name"], dem["name"]) >= 0.65:
                    avail += s_val["available_qty"]

        deficit_qty = max(dem["requested_qty"] - avail, 0)
        if deficit_qty > 0:
            deficits.append({
                "item_name": dem["name"],
                "requested_qty": dem["requested_qty"],
                "available_qty": avail,
                "deficit_qty": deficit_qty,
                "urgent_requests": dem["urgent_requests"],
                "request_ids": dem["request_ids"],
                "severity": "critical" if dem["urgent_requests"] > 0 or deficit_qty >= 10 else "high",
            })

    deficits.sort(key=lambda x: (x["urgent_requests"], x["deficit_qty"]), reverse=True)

    return {
        "deficits": deficits,
        "deficits_count": len(deficits),
        "stagnant_donations": stagnant_donations,
        "stagnant_count": len(stagnant_donations),
        "stagnant_days_threshold": stagnant_days,
    }


def run_inventory_agents_scan() -> dict:
    """Genera alertas proactivas en `AgentProactiveAlert` por déficits críticos y stock estancado."""
    report = detect_inventory_deficits_and_stagnation()
    created_alerts = []

    for d in report["deficits"][:5]:
        if d["severity"] != "critical":
            continue
        exists = AgentProactiveAlert.objects.filter(
            is_resolved=False,
            category=AgentProactiveAlert.Category.DONATION,
            metadata__kind="inventory_deficit",
            metadata__item_key=_normalize_item_key(d["item_name"]),
        ).exists()
        if exists:
            continue

        proposal = _create_unique_proposal(
            AgentActionProposal.ActionType.CREATE_TASK_DRAFT,
            f"Tarea de acopio urgente: {d['deficit_qty']}x {d['item_name']}",
            f"Faltan {d['deficit_qty']} unidades de '{d['item_name']}' para cubrir {len(d['request_ids'])} solicitud(es).",
            {
                "title": f"Acopio urgente de {d['item_name']} ({d['deficit_qty']} uds)",
                "description": (
                    f"El Agente Detector de Déficit identificó que se requieren {d['requested_qty']} "
                    f"unidades de {d['item_name']} y solo hay {d['available_qty']} en inventario."
                ),
                "required_volunteers": 3,
                "priority": "urgent",
            },
            None,
            "inventory_deficit_agent",
            ["title"],
        )
        alert = AgentProactiveAlert.objects.create(
            severity=AgentProactiveAlert.Severity.HIGH,
            category=AgentProactiveAlert.Category.DONATION,
            title=f"Déficit crítico en inventario: faltan {d['deficit_qty']} {d['item_name']}",
            summary=(
                f"Demanda abierta: {d['requested_qty']} uds | Stock actual: {d['available_qty']} uds. "
                f"Impacta {len(d['request_ids'])} solicitud(es) de ayuda."
            ),
            recommended_action_proposal=proposal,
            target_route="/inventario-donaciones",
            metadata={"kind": "inventory_deficit", "item_key": _normalize_item_key(d["item_name"]), **d},
        )
        created_alerts.append(alert.id)

    for st in report["stagnant_donations"][:3]:
        exists = AgentProactiveAlert.objects.filter(
            is_resolved=False,
            category=AgentProactiveAlert.Category.DONATION,
            metadata__kind="stagnant_stock",
            metadata__donation_id=st["donation_id"],
        ).exists()
        if exists:
            continue
        alert = AgentProactiveAlert.objects.create(
            severity=AgentProactiveAlert.Severity.MEDIUM,
            category=AgentProactiveAlert.Category.DONATION,
            title=f"Stock estancado ({st['age_days']} días): Donación #{st['donation_id']}",
            summary=(
                f"La donación #{st['donation_id']} lleva {st['age_days']} días en almacén sin distribuirse. "
                "Revisa el Árbitro IA en /inventario-donaciones."
            ),
            target_route="/inventario-donaciones",
            metadata={"kind": "stagnant_stock", "donation_id": st["donation_id"], "age_days": st["age_days"]},
        )
        created_alerts.append(alert.id)

    return {"new_alerts_created": len(created_alerts), "alert_ids": created_alerts}


# =============================================================================
# 5. ÁRBITRO MULTI-AGENTE DE DESTINO (Solicitante Directo vs. Campaña)
# =============================================================================
def arbitrate_all_inventory(limit: int = 15) -> dict:
    """
    Para cada donación disponible en inventario (`accepted` / `received`), enfrenta dos pujas:
    - Puja 1 (`aid_requests_agent`): entrega directa al mejor solicitante compatible.
    - Puja 2 (`campaigns_agent`): asignación a la campaña activa más necesitada/compatible.
    """
    triage = rank_help_requests(limit=25, status_filter="open")
    open_requests = triage["requests"]
    camp_coverage = suggest_donation_coverage(limit=30)
    camp_by_don = {s["donation_id"]: s for s in camp_coverage.get("suggestions", [])}

    donations = list(
        Donation.objects.filter(status__in=INVENTORY_STATUSES)
        .select_related("donor", "campaign")
        .prefetch_related("items")
        .order_by("-created_at")[:limit]
    )

    decisions = []
    for d in donations:
        # Puja Solicitantes (aid_requests_agent)
        best_hr = None
        for hr in open_requests:
            pair = _score_donation_vs_request(d, hr)
            if best_hr is None or pair["match_score"] > best_hr["match_score"]:
                best_hr = pair

        hr_score = best_hr["match_score"] if best_hr else 0

        # Puja Campaña (campaigns_agent)
        camp_bid = camp_by_don.get(d.id)
        if not camp_bid and d.campaign_id:
            camp = d.campaign
            pct = float(camp.progress_percentage()) if camp else 0.0
            camp_bid = {
                "campaign_id": d.campaign_id,
                "campaign_title": camp.title if camp else "Campaña asignada",
                "score": int(_clamp(round((100 - pct) * 0.65 + 25), 25, 95)),
                "reasons": [f"Donación pre-destinada a campaña '{camp.title}' ({pct:.1f}% de avance)."],
            }

        camp_score = camp_bid["score"] if camp_bid else 0

        # Decisión del Árbitro
        if hr_score == 0 and camp_score == 0:
            winner = "hold"
            winner_label = "Sin destino urgente claro"
            rationale = "No hay solicitantes compatibles ni campañas con brecha activa para esta donación."
        elif hr_score >= camp_score and best_hr and (best_hr["matched_items"] or best_hr["vulnerability_score"] >= 55 or not camp_bid):
            winner = "help_request"
            winner_label = f"Entregar a Solicitante #{best_hr['help_request_id']}"
            rationale = (
                f"aid_requests_agent ({hr_score} pts) supera a campaigns_agent ({camp_score} pts). "
                + " ".join(best_hr["reasons"])
            )
        else:
            winner = "campaign"
            winner_label = f"Asignar a Campaña '{camp_bid['campaign_title']}'"
            rationale = (
                f"campaigns_agent ({camp_score} pts) supera a aid_requests_agent ({hr_score} pts). "
                + " ".join(camp_bid.get("reasons", []))
            )

        decisions.append({
            "donation_id": d.id,
            "donor_username": d.donor.username if d.donor else "Anónimo",
            "items": [f"{i.name} (x{i.quantity})" for i in d.items.all()],
            "money_amount": float(d.money_amount or 0),
            "recommended_destination": winner,
            "recommended_label": winner_label,
            "rationale": rationale,
            "aid_request_bid": {
                "score": hr_score,
                "help_request_id": best_hr["help_request_id"],
                "title": best_hr["help_request_title"],
                "contact_name": best_hr["contact_name"],
                "ciudad": best_hr["ciudad"],
                "vulnerability_score": best_hr["vulnerability_score"],
                "matched_items": best_hr["matched_items"],
            } if best_hr else None,
            "campaign_bid": {
                "score": camp_score,
                "campaign_id": camp_bid["campaign_id"],
                "campaign_title": camp_bid["campaign_title"],
                "reasons": camp_bid.get("reasons", []),
            } if camp_bid else None,
        })

    return {"count": len(decisions), "decisions": decisions}


def propose_inventory_distribution(
    donation_id: int,
    help_request_id: int,
    user,
    reason: str = "",
    mark_completed: bool = True,
):
    donation = Donation.objects.get(id=donation_id)
    hr = HelpRequest.objects.get(id=help_request_id)
    final_reason = reason.strip() or (
        f"Entrega optimizada desde inventario hacia solicitud #{hr.id} ({hr.contact_name}, {hr.ciudad})."
    )
    p = _create_unique_proposal(
        AgentActionProposal.ActionType.DISTRIBUTE_DONATION_TO_HELP_REQUEST,
        f"Entregar Donación #{donation.id} a '{hr.title}' ({hr.contact_name})",
        final_reason,
        {
            "donation_id": donation.id,
            "help_request_id": hr.id,
            "mark_completed": bool(mark_completed),
            "reason": final_reason,
        },
        user,
        "inventory_matching_agent",
        ["donation_id", "help_request_id"],
    )
    return [serialize_proposal(p)] if p else []

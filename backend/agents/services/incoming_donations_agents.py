"""
Agente Auditor y Triage de Donaciones Entrantes (/Donation-Incoming).

Evalúa donaciones pendientes y aceptadas en tránsito para detectar:
1. Donaciones pendientes con demora (> 48h sin validación).
2. Donaciones con recojo a domicilio (`requires_pickup=True`) sin voluntario asignado.
3. Aportes monetarios significativos pendientes de verificación.
4. Donaciones aceptadas listas para marcarse como recibidas en inventario.
"""
import time
from datetime import timedelta

from django.utils import timezone

from agents.models import AgentExecutionTrace, AgentProactiveAlert
from donations.models import Donation
from volunteer.models import VolunteerAssignment


def _record_trace(agent_name, prompt, output, started_at):
    try:
        AgentExecutionTrace.objects.create(
            agent_name=agent_name,
            user_prompt=prompt[:500],
            final_output=output[:1000],
            latency_ms=int((time.time() - started_at) * 1000),
            success=True,
        )
    except Exception:
        pass


def audit_incoming_donations(stale_hours=48):
    started_at = time.time()
    now = timezone.now()
    stale_cutoff = now - timedelta(hours=stale_hours)

    all_donations = list(
        Donation.objects.select_related("donor", "campaign")
        .prefetch_related("items")
        .order_by("-created_at")
    )
    assigned_donation_ids = set(
        VolunteerAssignment.objects.exclude(
            status=VolunteerAssignment.AssignmentStatus.CANCELLED
        ).values_list("donation_id", flat=True)
    )

    pending = [d for d in all_donations if d.status == Donation.DonationStatus.PENDING]
    accepted = [d for d in all_donations if d.status == Donation.DonationStatus.ACCEPTED]

    aging_pending = []
    pickup_unassigned = []
    high_value_pending = []

    for d in pending:
        donor_name = d.donor.username if d.donor else "Anónimo"
        amount = float(d.money_amount or 0)
        if d.created_at and d.created_at <= stale_cutoff:
            age_h = int((now - d.created_at).total_seconds() // 3600)
            aging_pending.append({
                "id": d.id,
                "donor": donor_name,
                "amount": amount,
                "age_hours": age_h,
                "campaign": d.campaign.title if d.campaign else "Fundación",
            })
        if d.requires_pickup and d.id not in assigned_donation_ids:
            pickup_unassigned.append({
                "id": d.id,
                "donor": donor_name,
                "address": d.pickup_address or "Sin dirección",
                "items_count": d.items.count(),
            })
        if amount >= 500:
            high_value_pending.append({
                "id": d.id,
                "donor": donor_name,
                "amount": amount,
                "campaign": d.campaign.title if d.campaign else "Fundación",
            })

    ready_to_receive = []
    for d in accepted:
        if d.items.count() > 0 or d.requires_pickup:
            ready_to_receive.append({
                "id": d.id,
                "donor": d.donor.username if d.donor else "Anónimo",
                "items_count": d.items.count(),
                "requires_pickup": d.requires_pickup,
            })

    score = 100
    score -= min(30, len(aging_pending) * 8)
    score -= min(30, len(pickup_unassigned) * 10)
    score -= min(20, len(high_value_pending) * 6)
    score -= min(15, len(ready_to_receive) * 3)
    score = max(10, min(100, score))

    if score >= 80:
        level, label = "low", "Flujo Saludable"
    elif score >= 60:
        level, label = "medium", "Atención Moderada"
    elif score >= 40:
        level, label = "high", "Cuello de Botella"
    else:
        level, label = "critical", "Acumulación Crítica"

    recommendations = []
    if pickup_unassigned:
        recommendations.append(
            f"{len(pickup_unassigned)} donación(es) con recojo a domicilio aún no tienen voluntario asignado."
        )
    if high_value_pending:
        recommendations.append(
            f"{len(high_value_pending)} aporte(s) monetarios >= 500 Bs esperan verificación."
        )
    if aging_pending:
        recommendations.append(
            f"{len(aging_pending)} donación(es) llevan más de {stale_hours}h pendientes de revisión."
        )
    if ready_to_receive:
        recommendations.append(
            f"{len(ready_to_receive)} donación(es) aceptadas tienen ítems físicos listos para marcar como 'Recibida'."
        )
    if not recommendations:
        recommendations.append("Bandeja de donaciones entrantes al día sin retrasos ni recojos pendientes.")

    payload = {
        "total_donations": len(all_donations),
        "pending_count": len(pending),
        "accepted_count": len(accepted),
        "health_score": score,
        "health_level": level,
        "health_label": label,
        "aging_pending": aging_pending[:10],
        "pickup_unassigned": pickup_unassigned[:10],
        "high_value_pending": high_value_pending[:10],
        "ready_to_receive": ready_to_receive[:10],
        "recommendations": recommendations,
    }
    _record_trace(
        "incoming_donations_agent",
        f"Auditoría de donaciones entrantes (stale={stale_hours}h)",
        f"Score {score}/100 ({label}) · {len(pending)} pendientes, {len(pickup_unassigned)} recojos sin asignar",
        started_at,
    )
    return payload


def run_incoming_donations_scan(stale_hours=48):
    audit = audit_incoming_donations(stale_hours=stale_hours)
    alerts_created = 0

    for item in audit["pickup_unassigned"][:3]:
        _, created = AgentProactiveAlert.objects.get_or_create(
            alert_type="donation_pickup_unassigned",
            target_type="donation",
            target_id=item["id"],
            is_resolved=False,
            defaults={
                "severity": "high",
                "title": f"Donación #{item['id']} requiere asignar recojo",
                "message": f"Donante {item['donor']} espera recojo en {item['address']}.",
            },
        )
        if created:
            alerts_created += 1

    return {
        "audit": audit,
        "alerts_created": alerts_created,
    }

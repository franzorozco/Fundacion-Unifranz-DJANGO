from rest_framework.response import Response
from rest_framework.decorators import api_view, permission_classes
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.generics import RetrieveAPIView
from users.permissions import HasDonationsPermission

from .models import Donation, DonationItem, DonationImage
from campaigns.models import ActivityVolunteer
from task.models import Task
from .serializers import DonationSerializer

from .services import (
    get_donations_by_user,
    get_donations_by_campaign,
    update_donation_status,
    calculate_donation_value,
    get_campaign_donation_summary
)

import json


from rest_framework import permissions

class IsDonationOwnerOrAdmin(permissions.BasePermission):
    def has_object_permission(self, request, view, obj):
        return (
            request.user.is_superuser or
            request.user.has_perm("manage_donations") or
            obj.donor == request.user
        )

# =========================
# DETAIL DONATION
# =========================
class DonationDetailView(RetrieveAPIView):
    queryset = Donation.objects.all()
    serializer_class = DonationSerializer
    permission_classes = [IsAuthenticated, IsDonationOwnerOrAdmin]


# =========================
# CREATE DONATION
# =========================
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def api_create_donation(request):
    if not (request.user.is_superuser or request.user.has_perm("make_donations")):
        return Response({"error": "No tienes el permiso necesario para realizar donaciones."}, status=403)

    try:
        data = request.data
        items = data.get("items", [])
        files = request.FILES.getlist("images")

        if isinstance(items, str):
            items = json.loads(items)

        donation = Donation.objects.create(
            donor_id=data.get("donor_id"),
            destination_type=data.get("destination_type"),
            campaign_id=data.get("campaign_id"),
            money_amount=data.get("money_amount") or 0,
            notes=data.get("notes") or "",
            requires_pickup=data.get("requires_pickup") == "true",
            pickup_address=data.get("pickup_address") or "",
            pickup_lat=float(data.get("pickup_lat")) if data.get("pickup_lat") else None,
            pickup_lng=float(data.get("pickup_lng")) if data.get("pickup_lng") else None
        )

        for item in items:
            DonationItem.objects.create(
                donation=donation,
                name=item.get("name"),
                quantity=item.get("quantity", 1),
                condition=item.get("condition", "good")
            )

        for file in files:
            DonationImage.objects.create(
                donation=donation,
                image=file
            )
            
        if donation.requires_pickup:
            map_url = f"https://www.google.com/maps?q={donation.pickup_lat},{donation.pickup_lng}" if donation.pickup_lat and donation.pickup_lng else ""
            desc = f"Recoger donación en la siguiente dirección: {donation.pickup_address}\n\n"
            if map_url:
                desc += f"Ver en mapa: {map_url}\n\n"
            desc += f"Notas adicionales: {donation.notes}"

            Task.objects.create(
                title=f"Recoger donación de {donation.donor.username if donation.donor else 'Anónimo'}",
                description=desc,
                location=donation.pickup_address,
                city="Cochabamba", # Default for now
                required_volunteers=1,
                priority="high",
                donation=donation,
                campaign_id=data.get("campaign_id")
            )

        return Response(DonationSerializer(donation).data)

    except Exception as e:
        return Response({"error": str(e)}, status=500)


# =========================
# ALL DONATIONS
# =========================
@api_view(["GET"])
@permission_classes([IsAuthenticated, HasDonationsPermission])
def api_all_donations(request):

    donations = Donation.objects.all().order_by("-created_at")
    return Response(DonationSerializer(donations, many=True).data)


# =========================
# USER DONATIONS
# =========================
@api_view(["GET"])
@permission_classes([IsAuthenticated])
def api_user_donations(request, user_id):
    if str(request.user.id) != str(user_id) and not (request.user.is_superuser or request.user.has_perm("manage_donations")):
        return Response({"error": "No tienes permiso para ver las donaciones de este usuario."}, status=403)

    donations = Donation.objects.filter(donor_id=user_id).order_by("-created_at")
    return Response(DonationSerializer(donations, many=True).data)


# =========================
# CAMPAIGN DONATIONS
# =========================
@api_view(["GET"])
@permission_classes([IsAuthenticated])
def api_campaign_donations(request, campaign_id):
    from campaigns.models import Campaign
    campaign = get_object_or_404(Campaign, id=campaign_id)
    if not (
        request.user.is_superuser or
        request.user.has_perm("manage_donations") or
        request.user.has_perm("manage_campaigns") or
        campaign.manager == request.user or
        campaign.created_by == request.user
    ):
        return Response({"error": "No tienes permiso para ver las donaciones de esta campaña."}, status=403)

    donations = Donation.objects.filter(campaign_id=campaign_id)
    return Response(DonationSerializer(donations, many=True).data)


# =========================
# UPDATE STATUS
# =========================
@api_view(["PATCH"])
@permission_classes([IsAuthenticated, HasDonationsPermission])
def api_update_status(request, donation_id):

    donation = update_donation_status(
        donation_id,
        request.data["status"],
        request.data.get("description"),
        campaign_id=request.data.get("campaign_id")
    )

    return Response({
        "donation_id": donation_id,
        "status": donation.status
    })


# =========================
# DONATION VALUE
# =========================
@api_view(["GET"])
def api_donation_value(request, donation_id):

    value = calculate_donation_value(donation_id)
    return Response({"total_value": value})


# =========================
# CAMPAIGN SUMMARY
# =========================
@api_view(["GET"])
def api_campaign_summary(request, campaign_id):

    summary = get_campaign_donation_summary(campaign_id)
    return Response(summary)


# =========================
# MY ACTIVITY
# =========================
class MyActivityView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):

        user = request.user

        donations = Donation.objects.filter(donor=user)
        activities = ActivityVolunteer.objects.filter(user=user)

        return Response({
            "donations": DonationSerializer(donations, many=True).data,
            "activities": [
                {
                    "id": a.id,
                    "activity": a.activity.title,
                    "campaign": a.activity.campaign.title,
                    "status": a.status,
                    "applied_at": a.applied_at
                }
                for a in activities
            ]
        })

# =========================
# AGENTE: ANALIZAR DONACIÓN
# =========================
from django.shortcuts import get_object_or_404
from campaigns.models import Campaign
from .agents import DonationAnalysisAgent

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def analyze_donation(request, donation_id):
    if not (request.user.is_superuser or request.user.has_perm("manage_donations")):
        return Response({"error": "No tienes permiso para analizar donaciones."}, status=403)
        
    donation = get_object_or_404(Donation, id=donation_id)
    active_campaigns = Campaign.objects.filter(status=Campaign.CampaignStatus.ACTIVE)
    
    agent = DonationAnalysisAgent(donation=donation, active_campaigns=active_campaigns)
    result = agent.analyze()
    
    return Response(result)
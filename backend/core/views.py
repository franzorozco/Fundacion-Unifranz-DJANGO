from rest_framework import viewsets
from django.shortcuts import redirect

from .models import Donacion
from .serializers import DonacionSerializer

from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework.permissions import AllowAny

from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated, IsAdminUser

from campaigns.models import ActivityVolunteer
from donations.models import Donation, DonationItem, DonationTracking
from task.models import TaskVolunteer
from volunteer.models import VolunteerApplication, VolunteerVerification
from .chatbot_agent import AdminChatbotAgent


# 🔹 VIEWSET DONACIONES
class DonacionViewSet(viewsets.ModelViewSet):
    queryset = Donacion.objects.all()
    serializer_class = DonacionSerializer
    permission_classes = [AllowAny]


# 🔹 REDIRECCIÓN AL FRONT
import os

def redirect_to_frontend(request):
    frontend_url = os.environ.get("FRONTEND_URL", "http://localhost:3000")
    return redirect(f"{frontend_url}/social-success/")


# 🔹 LOGIN SOCIAL (JWT)
@api_view(['GET'])
def social_login_success(request):
    if request.user.is_authenticated:
        refresh = RefreshToken.for_user(request.user)

        return Response({
            "access": str(refresh.access_token),
        })

    return Response({"error": "No autenticado"}, status=401)

class MyActivityView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        donations = Donation.objects.filter(donor=user).select_related("campaign")

        activities = ActivityVolunteer.objects.filter(
            user=user
        ).select_related("activity", "activity__campaign")

        volunteer_apps = VolunteerApplication.objects.filter(user=user)
        
        task_apps = TaskVolunteer.objects.filter(volunteer=user).select_related("task")
        
        verifications = VolunteerVerification.objects.filter(volunteer__user=user)

        return Response({
            "donations": [
                {
                    "id": d.id,
                    "campaign": d.campaign.title if d.campaign else "Sin campaña",
                    "status": d.status,
                    "money_amount": d.money_amount,
                    "created_at": d.created_at,
                    "items": [
                        {
                            "name": i.name,
                            "quantity": i.quantity
                        } for i in d.items.all()
                    ]
                }
                for d in donations
            ],

            "activities": [
                {
                    "id": a.id,
                    "activity": a.activity.title,
                    "campaign": a.activity.campaign.title,
                    "status": a.status,
                    "applied_at": a.applied_at,
                    "arrived_at": a.arrived_at,
                    "completed_at": a.completed_at,
                    "hours_contributed": a.hours_contributed
                }
                for a in activities
            ],

            "volunteer_applications": [
                {
                    "id": va.id,
                    "status": va.status,
                    "applied_at": va.created_at,
                    "disponibilidad": va.disponibilidad
                } for va in volunteer_apps
            ],

            "task_applications": [
                {
                    "id": ta.id,
                    "task_title": ta.task.title,
                    "status": ta.status,
                    "applied_at": ta.applied_at
                } for ta in task_apps
            ],

            "verifications": [
                {
                    "id": v.id,
                    "status": v.status,
                    "verified_at": v.verified_at,
                    "notes": v.notes,
                    "application_id": v.volunteer.id
                } for v in verifications
            ]
        })


# 🤖 CHATBOT ADMINISTRATIVO
class ChatbotView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        message = request.data.get("message", "").strip()
        if not message:
            return Response({"error": "Mensaje vacío"}, status=400)

        agent = AdminChatbotAgent()
        result = agent.respond(message)
        return Response(result)
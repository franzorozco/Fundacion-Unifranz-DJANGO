from rest_framework import serializers
from .models import (
    Campaign,
    CampaignActivity,
    ActivityLocation,
    ActivitySkillRequirement,
    ActivityVolunteer,
    CampaignAnnouncement,
    CampaignExpense,
    CampaignResourceAllocation,
)
from users.models import Skill
from users.serializers import UserSerializer
from .agent import CampaignRecommendationAgent

# =========================
# VOLUNTEER (DEBE IR PRIMERO)
# =========================
class ActivityVolunteerSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)
    activity = serializers.SerializerMethodField()
    agent_evaluation = serializers.SerializerMethodField()

    class Meta:
        model = ActivityVolunteer
        fields = "__all__"

    def get_activity(self, obj):
        act = obj.activity
        loc = getattr(act, "location", None)
        return {
            "id": act.id,
            "title": act.title,
            "campaign_title": act.campaign.title if act.campaign_id else None,
            "city": (loc.city if loc and loc.city else (act.campaign.city if act.campaign_id else None)),
            "start_time": act.start_time.isoformat() if act.start_time else None,
            "end_time": act.end_time.isoformat() if act.end_time else None,
            "required_volunteers": act.required_volunteers,
            "assigned_volunteers": act.assigned_volunteers,
        }

    def get_agent_evaluation(self, obj):
        try:
            agent = CampaignRecommendationAgent(activity=obj.activity, volunteer=obj.user)
            return agent.evaluate()
        except Exception as e:
            return {
                "score": 0,
                "reasoning": "Error al evaluar con el agente.",
                "is_recommended": False
            }

# =========================
# SKILL REQUIREMENT
# =========================
class ActivitySkillRequirementSerializer(serializers.ModelSerializer):
    class Meta:
        model = ActivitySkillRequirement
        fields = "__all__"


# =========================
# LOCATION
# =========================
class ActivityLocationSerializer(serializers.ModelSerializer):
    class Meta:
        model = ActivityLocation
        fields = "__all__"


# =========================
# ACTIVITY
# =========================
class CampaignActivitySerializer(serializers.ModelSerializer):
    location = ActivityLocationSerializer(read_only=True)
    skill_requirements = ActivitySkillRequirementSerializer(many=True, read_only=True)
    volunteers = ActivityVolunteerSerializer(many=True, read_only=True)

    class Meta:
        model = CampaignActivity
        fields = "__all__"




# =========================
# CAMPAIGN
# =========================


class CampaignSerializer(serializers.ModelSerializer):
    total_volunteers = serializers.SerializerMethodField()
    manager_detail = UserSerializer(source='manager', read_only=True, allow_null=True)

    class Meta:
        model = Campaign
        fields = "__all__"
        read_only_fields = ['created_by']

    def get_total_volunteers(self, obj):
        return ActivityVolunteer.objects.filter(
            activity__campaign=obj,
            status="approved"
        ).count()


class CampaignAnnouncementSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="created_by.username", read_only=True)

    class Meta:
        model = CampaignAnnouncement
        fields = ["id", "campaign", "title", "content", "is_urgent", "author_name", "created_at"]


class CampaignExpenseSerializer(serializers.ModelSerializer):
    activity_title = serializers.CharField(source="activity.title", read_only=True, allow_null=True)
    created_by_name = serializers.CharField(source="created_by.username", read_only=True, allow_null=True)
    approved_by_name = serializers.CharField(source="approved_by.username", read_only=True, allow_null=True)
    category_display = serializers.CharField(source="get_category_display", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = CampaignExpense
        fields = "__all__"
        read_only_fields = ["created_by", "approved_by", "created_at", "updated_at"]

    def validate_amount(self, value):
        if value is None or value <= 0:
            raise serializers.ValidationError("El monto del egreso debe ser mayor a 0.")
        return value


class CampaignResourceAllocationSerializer(serializers.ModelSerializer):
    activity_title = serializers.CharField(source="activity.title", read_only=True, allow_null=True)
    task_title = serializers.CharField(source="task.title", read_only=True, allow_null=True)
    allocated_by_name = serializers.CharField(source="allocated_by.username", read_only=True, allow_null=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    donation_id = serializers.IntegerField(source="donation_item.donation_id", read_only=True, allow_null=True)

    class Meta:
        model = CampaignResourceAllocation
        fields = "__all__"
        read_only_fields = ["allocated_by", "allocated_at", "delivered_at"]

    def validate_quantity_allocated(self, value):
        if value is None or value < 1:
            raise serializers.ValidationError("La cantidad asignada debe ser al menos 1.")
        return value
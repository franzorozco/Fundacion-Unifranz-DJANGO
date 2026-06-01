from rest_framework import serializers
from .models import Campaign, CampaignActivity, ActivityLocation, ActivitySkillRequirement, ActivityVolunteer, CampaignAnnouncement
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
        return {
            "id": obj.activity.id,
            "title": obj.activity.title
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
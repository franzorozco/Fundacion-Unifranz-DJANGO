from rest_framework import serializers

from .models import (
    Task,
    TaskVolunteer,
    TaskEvidence,
    TaskComment,
    TaskHistory
)

from django.contrib.auth import get_user_model
User = get_user_model()
from users.models import Skill
from .agent import VolunteerRecommendationAgent
try:
    from donations.models import Donation
except Exception:
    Donation = None


# =========================================================
# SKILL
# =========================================================

class SkillSerializer(
    serializers.ModelSerializer
):

    class Meta:
        model = Skill
        fields = [
            "id",
            "name",
            "description"
        ]


# =========================================================
# MINIMAL USER INFO FOR VOLUNTEERS
# =========================================================

class MinimalUserSerializer(serializers.ModelSerializer):
    city = serializers.CharField(source='profile.ciudad', read_only=True, default="No especificada")
    experience_level = serializers.IntegerField(source='profile.experience_level', read_only=True, default=1)

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'telefono', 
            'bio', 'profile_image', 'city', 'experience_level'
        ]

# =========================================================
# TASK VOLUNTEER
# =========================================================

class TaskVolunteerSerializer(
    serializers.ModelSerializer
):

    volunteer_email = serializers.CharField(
        source="volunteer.email",
        read_only=True
    )

    volunteer_username = serializers.CharField(
        source="volunteer.username",
        read_only=True
    )

    volunteer_details = MinimalUserSerializer(
        source="volunteer",
        read_only=True
    )

    agent_evaluation = serializers.SerializerMethodField()

    class Meta:
        model = TaskVolunteer
        fields = "__all__"

    def get_agent_evaluation(self, obj):
        try:
            agent = VolunteerRecommendationAgent(task=obj.task, volunteer=obj.volunteer)
            return agent.evaluate()
        except Exception as e:
            return {
                "score": 0,
                "reasoning": "Error al evaluar con el agente.",
                "is_recommended": False
            }


# =========================================================
# DONATION (nested, for pickup info in task)
# =========================================================

class DonorContactSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "first_name", "last_name", "email", "telefono"]

class DonationPickupSerializer(serializers.ModelSerializer):
    donor = DonorContactSerializer(read_only=True)

    class Meta:
        if Donation:
            model = Donation
            fields = [
                "id", "donor", "requires_pickup", "pickup_address",
                "pickup_lat", "pickup_lng", "money_amount", "notes"
            ]
        else:
            model = None
            fields = []


# =========================================================
# TASK
# =========================================================

class TaskSerializer(
    serializers.ModelSerializer
):

    required_skills_data = (
        SkillSerializer(
            source="required_skills",
            many=True,
            read_only=True
        )
    )

    volunteers = (
        TaskVolunteerSerializer(
            many=True,
            read_only=True
        )
    )

    donation = DonationPickupSerializer(read_only=True)

    class Meta:
        model = Task

        fields = "__all__"

        read_only_fields = [
            "created_by",
            "updated_by",
            "current_volunteers",
            "created_at",
            "updated_at",
            "is_deleted"
        ]

    def validate(self, attrs):

        required_volunteers = attrs.get(
            "required_volunteers",
            1
        )

        if required_volunteers < 1:
            raise serializers.ValidationError(
                "Debe existir al menos 1 cupo"
            )

        return attrs


# =========================================================
# COMMENT
# =========================================================

class TaskCommentSerializer(
    serializers.ModelSerializer
):

    class Meta:
        model = TaskComment
        fields = "__all__"


# =========================================================
# EVIDENCE
# =========================================================

class TaskEvidenceSerializer(
    serializers.ModelSerializer
):

    class Meta:
        model = TaskEvidence
        fields = "__all__"


# =========================================================
# HISTORY
# =========================================================

class TaskHistorySerializer(
    serializers.ModelSerializer
):

    class Meta:
        model = TaskHistory
        fields = "__all__"
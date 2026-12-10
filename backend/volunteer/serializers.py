from rest_framework import serializers

from .models import (
    VolunteerApplication,
    VolunteerInterview
)

# =========================================================
# USER SERIALIZER
# =========================================================

class VolunteerApplicationSerializer(
    serializers.ModelSerializer
):

    class Meta:

        model = VolunteerApplication

        fields = "__all__"

        read_only_fields = [
            "user",
            "status",
            "reviewed_by",
            "reviewed_at",
            "created_at",
            "updated_at",
        ]


# =========================================================
# ADMIN SERIALIZER
# =========================================================

class VolunteerApplicationAdminSerializer(
    serializers.ModelSerializer
):

    user_email = serializers.CharField(
        source="user.email",
        read_only=True
    )

    username = serializers.CharField(
        source="user.username",
        read_only=True
    )

    user_id = serializers.IntegerField(
        source="user.id",
        read_only=True
    )

    interview_info = serializers.SerializerMethodField()

    class Meta:
        model = VolunteerApplication
        fields = "__all__"

    def get_interview_info(self, obj):
        interview = getattr(obj, "interview", None)
        if not interview:
            return None
        return {
            "id": interview.id,
            "interview_date": str(interview.interview_date),
            "interview_time": str(interview.interview_time),
            "location": interview.location,
            "notes": interview.notes,
            "status": interview.status,
        }


# =========================================================
# INTERVIEW SERIALIZER
# =========================================================

class VolunteerInterviewSerializer(
    serializers.ModelSerializer
):

    volunteer_name = (
        serializers.SerializerMethodField()
    )

    volunteer_email = serializers.CharField(
        source=
        "volunteer_application.user.email",
        read_only=True
    )

    volunteer_application_id = (
        serializers.IntegerField(
            source="volunteer_application.id",
            read_only=True
        )
    )

    volunteer_application = (
        VolunteerApplicationAdminSerializer(
            read_only=True
        )
    )

    class Meta:

        model = VolunteerInterview

        fields = [
            "id",
            "volunteer_name",
            "volunteer_email",
            "volunteer_application_id",
            "volunteer_application",
            "interview_date",
            "interview_time",
            "location",
            "notes",
            "status",
        ]

    def get_volunteer_name(
        self,
        obj
    ):

        return (
            f"{obj.volunteer_application.nombre} "
            f"{obj.volunteer_application.apellido}"
        )
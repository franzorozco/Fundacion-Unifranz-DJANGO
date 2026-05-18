from rest_framework import serializers
from .models import VolunteerApplication



class VolunteerApplicationSerializer(serializers.ModelSerializer):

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
# USER SERIALIZER
# =========================================================

class VolunteerApplicationSerializer(serializers.ModelSerializer):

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

    class Meta:
        model = VolunteerApplication

        fields = "__all__"
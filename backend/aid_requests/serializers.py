from rest_framework import serializers
from django.contrib.auth import get_user_model
from .models import (
    HelpRequest,
    HelpRequestItem,
    HelpRequestVerificationAssignment,
    HelpRequestVerificationReport,
    HelpRequestVerificationPhoto
)

User = get_user_model()

class UserMinimalSerializer(serializers.ModelSerializer):
    role_name = serializers.CharField(source="role.name", read_only=True)

    class Meta:
        model = User
        fields = ["id", "username", "email", "role_name", "first_name", "last_name"]


class HelpRequestItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = HelpRequestItem
        fields = ["id", "item_name", "quantity", "unit"]


class HelpRequestVerificationPhotoSerializer(serializers.ModelSerializer):
    class Meta:
        model = HelpRequestVerificationPhoto
        fields = ["id", "image", "uploaded_at"]


class HelpRequestVerificationReportSerializer(serializers.ModelSerializer):
    verifier_details = UserMinimalSerializer(source="verifier", read_only=True)
    photos = HelpRequestVerificationPhotoSerializer(many=True, read_only=True)
    urgency_level_display = serializers.CharField(source="get_urgency_level_display", read_only=True)

    class Meta:
        model = HelpRequestVerificationReport
        fields = [
            "id",
            "help_request",
            "verifier",
            "verifier_details",
            "who_receives",
            "where_is_it",
            "why_donate",
            "is_verified_genuine",
            "recommendation",
            "notes",
            # New fields
            "urgency_level",
            "urgency_level_display",
            "household_size",
            "vulnerable_groups",
            "living_conditions",
            "available_resources",
            "estimated_donation_value",
            "visit_date",
            "visit_time",
            "geo_location",
            "photos",
            "created_at"
        ]
        read_only_fields = ["verifier"]



class HelpRequestVerificationAssignmentSerializer(serializers.ModelSerializer):
    verifier_details = UserMinimalSerializer(source="verifier", read_only=True)
    assigned_by_details = UserMinimalSerializer(source="assigned_by", read_only=True)

    class Meta:
        model = HelpRequestVerificationAssignment
        fields = [
            "id",
            "help_request",
            "verifier",
            "verifier_details",
            "assigned_by",
            "assigned_by_details",
            "status",
            "assigned_at"
        ]
        read_only_fields = ["assigned_by"]


class HelpRequestSerializer(serializers.ModelSerializer):
    user_details = UserMinimalSerializer(source="user", read_only=True)
    items = HelpRequestItemSerializer(many=True, required=False)
    verification_assignments = HelpRequestVerificationAssignmentSerializer(many=True, read_only=True)
    verification_report = HelpRequestVerificationReportSerializer(read_only=True)
    
    # Human-readable displays
    request_type_display = serializers.CharField(source="get_request_type_display", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = HelpRequest
        fields = [
            "id",
            "user",
            "user_details",
            "title",
            "description",
            "request_type",
            "request_type_display",
            "contact_name",
            "contact_phone",
            "ciudad",
            "direccion",
            "lat",
            "lng",
            "status",
            "status_display",
            "items",
            "verification_assignments",
            "verification_report",
            "created_at",
            "updated_at"
        ]
        read_only_fields = ["user", "status"]

    def create(self, validated_data):
        items_data = validated_data.pop("items", [])
        help_request = HelpRequest.objects.create(**validated_data)
        for item_data in items_data:
            HelpRequestItem.objects.create(help_request=help_request, **item_data)
        return help_request

    def update(self, instance, validated_data):
        items_data = validated_data.pop("items", None)
        
        # Update HelpRequest fields
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        # If items are provided, replace them
        if items_data is not None:
            instance.items.all().delete()
            for item_data in items_data:
                HelpRequestItem.objects.create(help_request=instance, **item_data)
        
        return instance

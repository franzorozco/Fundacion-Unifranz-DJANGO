from rest_framework import serializers
from .models import User, Role, Permission, Skill, UserSkill, VolunteerProfile, Notification


class PermissionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Permission
        fields = '__all__'


class RoleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Role
        fields = '__all__'


class SkillSerializer(serializers.ModelSerializer):
    class Meta:
        model = Skill
        fields = "__all__"


class UserSkillSerializer(
    serializers.ModelSerializer
):

    skill_name = serializers.CharField(
        source="skill.name",
        read_only=True
      )

    class Meta:
        model = UserSkill
        exclude = ["user"]


class VolunteerProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = VolunteerProfile
        fields = "__all__"
        extra_kwargs = {
            "user": {"read_only": True},
            "ciudad": {"required": False, "allow_blank": True},
            "pais": {"required": False, "allow_blank": True},
        }


class UserSerializer(serializers.ModelSerializer):

    role = serializers.PrimaryKeyRelatedField(
        queryset=Role.objects.all(),
        required=False,
        allow_null=True
    )

    role_detail = RoleSerializer(source='role', read_only=True)

    profile_image = serializers.ImageField(required=False)
    profile = VolunteerProfileSerializer(required=False)

    skills = UserSkillSerializer(many=True, required=False)

    class Meta:
        model = User
        fields = '__all__'
        extra_kwargs = {
            'password': {'write_only': True, 'required': False}
        }

    def validate_username(self, value):
        if " " in value:
            raise serializers.ValidationError("No se permiten espacios")
        return value

    def create(self, validated_data):
        password = validated_data.pop('password', None)
        role = validated_data.pop('role', None)
        profile_data = validated_data.pop('profile', None)
        skills_data = validated_data.pop('skills', [])

        if not role:
            role = Role.objects.filter(name="Invitado").first()

        user = User(**validated_data)
        user.role = role

        if password:
            user.set_password(password)

        user.save()

        if profile_data:
            VolunteerProfile.objects.create(user=user, **profile_data)

        for skill_data in skills_data:
            UserSkill.objects.create(user=user, **skill_data)

        return user

    def update(self, instance, validated_data):
        password = validated_data.pop('password', None)
        role = validated_data.pop('role', None)
        profile_data = validated_data.pop('profile', None)
        skills_data = validated_data.pop('skills', None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)

        if role is not None:
            instance.role = role

        if password:
            instance.set_password(password)

        instance.save()

        if profile_data:
            profile, created = VolunteerProfile.objects.get_or_create(user=instance)
            for attr, value in profile_data.items():
                setattr(profile, attr, value)
            profile.save()

        if skills_data is not None:
            UserSkill.objects.filter(user=instance).delete()

            for skill_data in skills_data:
                UserSkill.objects.create(user=instance, **skill_data)

        return instance

    def to_representation(self, instance):
        data = super().to_representation(instance)

        data['role'] = RoleSerializer(instance.role).data if instance.role else None
        if instance.is_superuser:
            from .models import Permission
            data['permissions'] = list(Permission.objects.values_list('codename', flat=True))
        else:
            data['permissions'] = list(instance.role.permissions.values_list('codename', flat=True)) if (instance.role and hasattr(instance.role, 'permissions')) else []

        profile = getattr(instance, 'profile', None)
        data['profile'] = (
            VolunteerProfileSerializer(profile).data if profile else None
        )

        skills = instance.skills.all()
        data['skills'] = UserSkillSerializer(skills, many=True).data

        data['donations_count'] = instance.donations.count() if hasattr(instance, 'donations') else 0
        if hasattr(instance, 'availability'):
            data['availability'] = [
                {
                    "id": av.id,
                    "day": av.day,
                    "day_label": av.get_day_display(),
                    "start_time": av.start_time.strftime("%H:%M") if av.start_time else None,
                    "end_time": av.end_time.strftime("%H:%M") if av.end_time else None,
                }
                for av in instance.availability.all()
            ]
        else:
            data['availability'] = []

        return data


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = "__all__"
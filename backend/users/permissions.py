from rest_framework.permissions import BasePermission

class HasUsersPermission(BasePermission):
    def has_permission(self, request, view):
        return request.user and request.user.is_authenticated and (
            request.user.is_superuser or 
            request.user.has_perm("manage_users") or
            request.user.has_perm("manage_collaborators")
        )


class HasRolesPermission(BasePermission):
    def has_permission(self, request, view):
        return request.user and request.user.is_authenticated and (
            request.user.is_superuser or request.user.has_perm("manage_roles")
        )


class HasSkillsPermission(BasePermission):
    def has_permission(self, request, view):
        return request.user and request.user.is_authenticated and (
            request.user.is_superuser or request.user.has_perm("manage_skills")
        )


class HasCampaignsPermission(BasePermission):
    def has_permission(self, request, view):
        if request.method in ["GET", "HEAD", "OPTIONS"]:
            return request.user and request.user.is_authenticated
        return request.user and request.user.is_authenticated and (
            request.user.is_superuser or request.user.has_perm("manage_campaigns")
        )


class HasDonationsPermission(BasePermission):
    def has_permission(self, request, view):
        if request.method == "POST":
            return True  # Anyone can submit a donation
        return request.user and request.user.is_authenticated and (
            request.user.is_superuser or request.user.has_perm("manage_donations")
        )


class HasTasksPermission(BasePermission):
    def has_permission(self, request, view):
        return request.user and request.user.is_authenticated and (
            request.user.is_superuser or request.user.has_perm("manage_tasks")
        )


class HasHelpRequestsPermission(BasePermission):
    def has_permission(self, request, view):
        return request.user and request.user.is_authenticated and (
            request.user.is_superuser or request.user.has_perm("manage_help_requests")
        )


class HasActivitiesPermission(BasePermission):
    def has_permission(self, request, view):
        return request.user and request.user.is_authenticated and (
            request.user.is_superuser or request.user.has_perm("manage_activities")
        )

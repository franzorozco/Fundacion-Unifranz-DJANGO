from rest_framework.permissions import BasePermission


class IsAdminOrCoordinator(
    BasePermission
):

    def has_permission(
        self,
        request,
        view
    ):

        if not request.user.is_authenticated:
            return False

        if request.user.is_superuser:
            return True

        if not request.user.role:
            return False

        return request.user.role.name in [
            "Admin",
            "Coordinador"
        ]
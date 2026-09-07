from django.test import TestCase
from django.contrib.auth import get_user_model
from users.models import Role, Permission
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework import status

User = get_user_model()

class UserPermissionsTestCase(TestCase):
    def setUp(self):
        # Get or create permissions
        self.perm_part, _ = Permission.objects.get_or_create(
            codename="participate_activities",
            defaults={"name": "Participar en Actividades"}
        )
        self.perm_users, _ = Permission.objects.get_or_create(
            codename="manage_users",
            defaults={"name": "Administrar Usuarios"}
        )

        # Create clean test-specific roles to avoid collision with seeded data
        self.role_vol = Role.objects.create(name="Test_Voluntario")
        self.role_vol.permissions.add(self.perm_part)

        self.role_admin = Role.objects.create(name="Test_Administrador")
        self.role_admin.permissions.add(self.perm_users)

        # Create users
        self.volunteer = User.objects.create_user(
            username="test_volunteer",
            email="volunteer@example.com",
            password="password123",
            role=self.role_vol
        )

        self.admin = User.objects.create_user(
            username="test_admin",
            email="admin@example.com",
            password="password123",
            role=self.role_admin
        )

        # Clients
        self.client_vol = APIClient()
        self.client_vol.force_authenticate(user=self.volunteer)

        self.client_admin = APIClient()
        self.client_admin.force_authenticate(user=self.admin)

    def test_user_has_perm_method(self):
        """Test User.has_perm returns correct permissions based on role"""
        # Volunteer should have participate_activities, but not manage_users
        self.assertTrue(self.volunteer.has_perm("participate_activities"))
        self.assertFalse(self.volunteer.has_perm("manage_users"))

        # Admin should have manage_users, but not participate_activities
        self.assertTrue(self.admin.has_perm("manage_users"))
        self.assertFalse(self.admin.has_perm("participate_activities"))

    def test_superuser_always_has_perms(self):
        """Test superuser bypasses role checks and has all permissions"""
        super_user = User.objects.create_superuser(
            username="test_super",
            email="super@example.com",
            password="password123"
        )
        self.assertTrue(super_user.has_perm("participate_activities"))
        self.assertTrue(super_user.has_perm("manage_users"))
        self.assertTrue(super_user.has_perm("any_other_permission_name"))

    def test_user_list_visibility_restriction(self):
        """Test standard users can only see themselves and volunteers, while admin sees all"""
        # Volunteer requests users list
        response = self.client_vol.get("/api/users/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        users = response.data
        if isinstance(users, dict) and "results" in users:
            users = users["results"]

        # Volunteer should see test_volunteer, but NOT test_admin
        usernames = [u["username"] for u in users]
        self.assertIn("test_volunteer", usernames)
        self.assertNotIn("test_admin", usernames)

        # Admin requests users list
        response = self.client_admin.get("/api/users/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        users_admin = response.data
        if isinstance(users_admin, dict) and "results" in users_admin:
            users_admin = users_admin["results"]

        # Admin should see both
        usernames_admin = [u["username"] for u in users_admin]
        self.assertIn("test_volunteer", usernames_admin)
        self.assertIn("test_admin", usernames_admin)

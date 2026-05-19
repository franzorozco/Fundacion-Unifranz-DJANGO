from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework import status
from users.models import User, Role
from volunteer.models import VolunteerApplication

class VolunteerApplicationApprovalTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        
        # Create roles
        self.voluntario_role, _ = Role.objects.get_or_create(name="Voluntario")
        self.admin_role, _ = Role.objects.get_or_create(name="Admin")
        self.invitado_role, _ = Role.objects.get_or_create(name="Invitado")
        
        # Create users
        self.admin_user = User.objects.create_superuser(
            username="admin_test",
            email="admin_test@gmail.com",
            password="password123",
            role=self.admin_role
        )
        self.applicant = User.objects.create_user(
            username="applicant",
            email="applicant@gmail.com",
            password="password123",
            role=self.invitado_role
        )
        
        # Create volunteer application
        self.application = VolunteerApplication.objects.create(
            user=self.applicant,
            nombre="Juan",
            apellido="Perez",
            ci="12345678",
            telefono="77777777",
            fecha_nacimiento="1995-05-15",
            genero="Masculino",
            ciudad="La Paz",
            ocupacion="Estudiante",
            direccion="Av. Siempre Viva 123",
            disponibilidad="Mañana",
            experiencia="Ninguna",
            motivacion="Quiero ayudar",
            contacto_emergencia="Maria Perez",
            telefono_emergencia="66666666"
        )
        
    def test_approve_application_changes_user_role(self):
        # Authenticate as admin
        self.client.force_authenticate(user=self.admin_user)
        
        # Verify initial role is "Invitado"
        self.assertEqual(self.applicant.role.name, "Invitado")
        
        # Call approve endpoint
        url = reverse('volunteer-applications-approve', kwargs={'pk': self.application.pk})
        response = self.client.patch(url, data={})
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        
        # Refresh from db and assert role is now "Voluntario" and application is approved
        self.applicant.refresh_from_db()
        self.application.refresh_from_db()
        
        self.assertEqual(self.application.status, "approved")
        self.assertEqual(self.applicant.role.name, "Voluntario")

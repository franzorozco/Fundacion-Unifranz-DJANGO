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

    def test_coordinator_can_schedule_interview_approve_and_notify(self):
        from users.models import Permission, Notification, VolunteerProfile

        perm_vol, _ = Permission.objects.get_or_create(
            codename="manage_volunteers", defaults={"name": "Gestionar Voluntarios"}
        )
        coord_role, _ = Role.objects.get_or_create(name="Coordinador Voluntarios")
        coord_role.permissions.add(perm_vol)
        coord_user = User.objects.create_user(
            username="coord_vol_test",
            email="coord_vol@gmail.com",
            password="password123",
            role=coord_role,
        )

        self.client.force_authenticate(user=coord_user)
        # Coordinador puede listar postulaciones de otros usuarios y agendar entrevista
        list_res = self.client.get("/api/volunteer-applications/")
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(list_res.data), 1)

        sched_res = self.client.post(
            f"/api/volunteer-applications/{self.application.pk}/schedule_interview/",
            {
                "interview_date": "2026-12-20",
                "interview_time": "10:30",
                "location": "Sede Central",
                "notes": "Traer CI original",
            },
            format="json",
        )
        self.assertEqual(sched_res.status_code, status.HTTP_200_OK)

        # Coordinador aprueba -> asigna rol Voluntario, crea VolunteerProfile y notifica
        app_res = self.client.patch(
            f"/api/volunteer-applications/{self.application.pk}/approve/",
            {"admin_comment": "Perfil aprobado por coordinación"},
            format="json",
        )
        self.assertEqual(app_res.status_code, status.HTTP_200_OK)
        self.applicant.refresh_from_db()
        self.assertEqual(self.applicant.role.name, "Voluntario")
        self.assertTrue(VolunteerProfile.objects.filter(user=self.applicant, ciudad="La Paz").exists())
        self.assertTrue(
            Notification.objects.filter(user=self.applicant, title__icontains="Aprobada").exists()
        )

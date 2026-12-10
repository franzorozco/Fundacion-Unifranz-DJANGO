from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from users.models import Role, Permission, Notification
from aid_requests.models import HelpRequest, HelpRequestItem

User = get_user_model()


class HelpRequestsWorkflowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.perm_manage, _ = Permission.objects.get_or_create(
            codename="manage_help_requests", defaults={"name": "Gestionar Solicitudes"}
        )
        self.perm_verify, _ = Permission.objects.get_or_create(
            codename="verify_help_request", defaults={"name": "Verificar Solicitudes"}
        )

        self.coord_role, _ = Role.objects.get_or_create(name="Coordinador")
        self.coord_role.permissions.add(self.perm_manage)

        self.sup_role, _ = Role.objects.get_or_create(name="Supervisor")
        self.sup_role.permissions.add(self.perm_verify)

        self.beneficiary_role, _ = Role.objects.get_or_create(name="Solicitante")

        self.coord_user = User.objects.create_user(
            username="coord_hr",
            email="coord_hr@fundacion.org",
            password="pass1234",
            role=self.coord_role,
        )
        self.sup_user = User.objects.create_user(
            username="sup_hr",
            email="sup_hr@fundacion.org",
            password="pass1234",
            role=self.sup_role,
        )
        self.beneficiary = User.objects.create_user(
            username="ben_hr",
            email="ben_hr@fundacion.org",
            password="pass1234",
            role=self.beneficiary_role,
        )

        self.hr = HelpRequest.objects.create(
            user=self.beneficiary,
            title="Víveres urgentes familia Morales",
            description="Necesitan alimentos no perecederos",
            request_type=HelpRequest.RequestType.SUPPLIES,
            contact_name="Rosa Morales",
            contact_phone="71234567",
            ciudad="Cochabamba",
            direccion="Av. América #100",
        )
        HelpRequestItem.objects.create(help_request=self.hr, item_name="Arroz", quantity=5)

    def test_assign_verifiers_and_set_status_notify_users(self):
        self.client.force_authenticate(user=self.coord_user)

        assign_res = self.client.post(
            f"/api/help-requests/{self.hr.id}/assign/",
            {"verifier_ids": [self.sup_user.id]},
            format="json",
        )
        self.assertEqual(assign_res.status_code, 200)
        self.hr.refresh_from_db()
        self.assertEqual(self.hr.status, HelpRequest.Status.ASSIGNED)
        self.assertTrue(
            Notification.objects.filter(user=self.sup_user, title__icontains="Verificación asignada").exists()
        )

        status_res = self.client.post(
            f"/api/help-requests/{self.hr.id}/set-status/",
            {"status": "completed", "reason": "Entrega completada en campo."},
            format="json",
        )
        self.assertEqual(status_res.status_code, 200)
        self.hr.refresh_from_db()
        self.assertEqual(self.hr.status, HelpRequest.Status.COMPLETED)
        self.assertTrue(
            Notification.objects.filter(user=self.beneficiary, title__icontains="Actualización").exists()
        )

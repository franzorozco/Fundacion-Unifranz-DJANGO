from datetime import date, timedelta
from decimal import Decimal
from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from users.models import Role, Permission
from donations.models import Donation, DonationItem
from campaigns.models import (
    Campaign,
    CampaignActivity,
    CampaignExpense,
    CampaignResourceAllocation,
)

User = get_user_model()


class CampaignResourcesEnterpriseTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.perm_camp, _ = Permission.objects.get_or_create(
            codename="manage_campaigns", defaults={"name": "Gestionar Campañas"}
        )
        self.perm_don, _ = Permission.objects.get_or_create(
            codename="manage_donations", defaults={"name": "Gestionar Donaciones"}
        )
        self.coord_role, _ = Role.objects.get_or_create(name="Coordinador")
        self.coord_role.permissions.add(self.perm_camp, self.perm_don)

        self.vol_role, _ = Role.objects.get_or_create(name="Voluntario")

        self.coord_user = User.objects.create_user(
            username="coord_erp",
            email="coord_erp@fundacion.org",
            password="pass1234",
            role=self.coord_role,
        )
        self.volunteer_user = User.objects.create_user(
            username="vol_erp",
            email="vol_erp@fundacion.org",
            password="pass1234",
            role=self.vol_role,
        )

        self.campaign = Campaign.objects.create(
            title="Campaña Escuelas Rurales",
            description="Equipamiento escolar y mochilas",
            created_by=self.coord_user,
            status=Campaign.CampaignStatus.ACTIVE,
            start_date=date.today() - timedelta(days=5),
            end_date=date.today() + timedelta(days=25),
            goal_amount=Decimal("5000.00"),
            collected_amount=Decimal("1000.00"),
            city="Cochabamba",
        )
        self.activity = CampaignActivity.objects.create(
            campaign=self.campaign,
            title="Entrega Escuela Sacaba",
            required_volunteers=4,
        )

        # Donación monetaria y física ya recibida en sede de campaña
        self.money_don = Donation.objects.create(
            donor=self.volunteer_user,
            destination_type=Donation.DestinationType.CAMPAIGN,
            campaign=self.campaign,
            status=Donation.DonationStatus.ACCEPTED,
            money_amount=Decimal("2500.00"),
        )
        self.physical_don_ready = Donation.objects.create(
            donor=self.volunteer_user,
            destination_type=Donation.DestinationType.CAMPAIGN,
            campaign=self.campaign,
            status=Donation.DonationStatus.DISTRIBUTED,
            notes="Mochilas recibidas en depósito",
        )
        self.mochilas_item = DonationItem.objects.create(
            donation=self.physical_don_ready,
            name="Mochilas escolares",
            quantity=30,
            condition=DonationItem.Condition.NEW,
            estimated_value=Decimal("600.00"),
        )

        # Donación física aceptada aún pendiente de recepción en sede
        self.physical_don_pending = Donation.objects.create(
            donor=self.volunteer_user,
            destination_type=Donation.DestinationType.CAMPAIGN,
            campaign=self.campaign,
            status=Donation.DonationStatus.ACCEPTED,
            notes="Cuadernos en almacén central",
        )
        self.cuadernos_item = DonationItem.objects.create(
            donation=self.physical_don_pending,
            name="Cuadernos 100 hojas",
            quantity=50,
            condition=DonationItem.Condition.NEW,
        )

    def test_expenses_budget_ledger_and_rbac(self):
        # 1. Voluntario sin permisos no puede registrar egresos
        self.client.force_authenticate(user=self.volunteer_user)
        forbidden = self.client.post(
            "/api/expenses/",
            {
                "campaign": self.campaign.id,
                "title": "Gasto no autorizado",
                "category": "supplies",
                "amount": "150.00",
            },
            format="json",
        )
        self.assertEqual(forbidden.status_code, 403)

        # 2. Coordinador registra un egreso aprobado + cambia a pagado
        self.client.force_authenticate(user=self.coord_user)
        exp_res = self.client.post(
            "/api/expenses/",
            {
                "campaign": self.campaign.id,
                "activity": self.activity.id,
                "title": "Compra de botiquines escolares",
                "category": "medical",
                "amount": "450.00",
                "supplier": "Farmacia Central",
                "receipt_number": "FAC-00921",
                "status": "approved",
            },
            format="json",
        )
        self.assertEqual(exp_res.status_code, 201)
        exp_id = exp_res.data["id"]

        pay_res = self.client.post(
            f"/api/expenses/{exp_id}/set_status/",
            {"status": "paid"},
            format="json",
        )
        self.assertEqual(pay_res.status_code, 200)
        self.assertEqual(pay_res.data["status"], CampaignExpense.Status.PAID)

        # 3. Resumen financiero refleja ingresos (2500), egresos (450) y saldo real (2050)
        summary = self.client.get(f"/api/campaigns/{self.campaign.id}/resources-summary/")
        self.assertEqual(summary.status_code, 200)
        fin = summary.data["finance"]
        self.assertEqual(fin["total_funds_raised"], 2500.0)
        self.assertEqual(fin["expenses_committed"], 450.0)
        self.assertEqual(fin["available_balance"], 2050.0)
        self.assertEqual(len(fin["by_category"]), 1)

    def test_kardex_allocations_prevent_oversell_and_track_deliveries(self):
        self.client.force_authenticate(user=self.coord_user)

        # 1. No se puede entregar artículo aún pendiente de recepción física (status=accepted)
        unreceived = self.client.post(
            "/api/allocations/",
            {
                "campaign": self.campaign.id,
                "donation_item": self.cuadernos_item.id,
                "item_name": "Cuadernos 100 hojas",
                "quantity_allocated": 10,
                "recipient_name": "Escuela Norte",
            },
            format="json",
        )
        self.assertEqual(unreceived.status_code, 400)

        # 2. Asignar 18 de 30 mochilas a actividad en curso
        alloc_res = self.client.post(
            "/api/allocations/",
            {
                "campaign": self.campaign.id,
                "donation_item": self.mochilas_item.id,
                "item_name": "Mochilas escolares",
                "quantity_allocated": 18,
                "activity": self.activity.id,
                "recipient_name": "Escuela Sacaba",
                "status": "dispatched",
            },
            format="json",
        )
        self.assertEqual(alloc_res.status_code, 201)
        alloc_id = alloc_res.data["id"]

        # 3. Intentar asignar 15 más (quedan solo 12) -> rechazo 400
        oversell = self.client.post(
            "/api/allocations/",
            {
                "campaign": self.campaign.id,
                "donation_item": self.mochilas_item.id,
                "item_name": "Mochilas escolares",
                "quantity_allocated": 15,
                "recipient_name": "Comunidad Oeste",
            },
            format="json",
        )
        self.assertEqual(oversell.status_code, 400)

        # 4. Marcar entrega como completada ('delivered') y verificar kardex actualizado
        deliv = self.client.patch(
            f"/api/allocations/{alloc_id}/set_status/",
            {"status": "delivered"},
            format="json",
        )
        self.assertEqual(deliv.status_code, 200)
        self.assertEqual(deliv.data["status"], CampaignResourceAllocation.AllocationStatus.DELIVERED)
        self.assertIsNotNone(deliv.data["delivered_at"])

        summary = self.client.get(f"/api/campaigns/{self.campaign.id}/resources-summary/")
        self.assertEqual(summary.status_code, 200)
        kardex = summary.data["kardex"]
        self.assertEqual(kardex["total_received_units"], 30)
        self.assertEqual(kardex["total_available_units"], 12)
        self.assertEqual(kardex["total_delivered_units"], 18)
        self.assertEqual(kardex["total_in_transit_units"], 50)

    def test_activity_volunteer_rbac_capacity_sync_and_bulk_decide(self):
        from users.models import Permission, Role, Notification
        from campaigns.models import ActivityVolunteer

        perm_sol, _ = Permission.objects.get_or_create(
            codename="manage_solicitudes", defaults={"name": "Gestionar Solicitudes"}
        )
        sol_role, _ = Role.objects.get_or_create(name="Gestor Solicitudes")
        sol_role.permissions.add(perm_sol)

        sol_user = User.objects.create_user(
            username="sol_mgr", email="sol_mgr@fundacion.org", password="pass1234", role=sol_role
        )
        vol2 = User.objects.create_user(
            username="vol2_erp", email="vol2_erp@fundacion.org", password="pass1234", role=self.vol_role
        )

        # Actividad con cupo 1
        tight_act = CampaignActivity.objects.create(
            campaign=self.campaign,
            title="Brigada Cupo 1",
            required_volunteers=1,
        )
        av1 = ActivityVolunteer.objects.create(
            activity=tight_act, user=self.volunteer_user, status=ActivityVolunteer.Status.APPLIED
        )
        av2 = ActivityVolunteer.objects.create(
            activity=tight_act, user=vol2, status=ActivityVolunteer.Status.APPLIED
        )

        # Gestor con manage_solicitudes puede listar, aprobar 1 y verificar bloqueo de cupo para el 2do
        self.client.force_authenticate(user=sol_user)
        list_res = self.client.get("/api/activity-volunteers/")
        self.assertEqual(list_res.status_code, 200)
        self.assertGreaterEqual(len(list_res.data), 2)
        self.assertIn("required_volunteers", list_res.data[0]["activity"])

        p1 = self.client.patch(
            f"/api/activity-volunteers/{av1.id}/",
            {"status": "approved", "admin_comment": "Aprobado por perfil"},
            format="json",
        )
        self.assertEqual(p1.status_code, 200)
        tight_act.refresh_from_db()
        self.assertEqual(tight_act.assigned_volunteers, 1)
        self.assertTrue(
            Notification.objects.filter(user=self.volunteer_user, title__icontains="Postulación aprobada").exists()
        )

        # El 2do no cabe en cupo=1 -> 400
        overflow = self.client.patch(
            f"/api/activity-volunteers/{av2.id}/",
            {"status": "approved", "admin_comment": "Intento extra"},
            format="json",
        )
        self.assertEqual(overflow.status_code, 400)

        # bulk_decide omite cupo lleno al intentar aprobar av2
        bulk = self.client.post(
            "/api/activity-volunteers/bulk_decide/",
            {"ids": [av2.id], "status": "approved", "admin_comment": "Batch test"},
            format="json",
        )
        self.assertEqual(bulk.status_code, 200)
        self.assertEqual(len(bulk.data["skipped"]), 1)

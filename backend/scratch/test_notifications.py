import os
import django
import sys

# Setup django environment
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "backend.settings")
django.setup()

from users.models import User, Role, Permission, Notification
from campaigns.models import Campaign, CampaignActivity, ActivityVolunteer, CampaignAnnouncement
from aid_requests.models import HelpRequest, HelpRequestVerificationAssignment
from donations.models import Donation
from django.utils import timezone
from decimal import Decimal

def run_tests():
    print("=================== STARTING VERIFICATION TESTS ===================")
    
    # 1. Check Permissions and Roles Seeding
    try:
        ann_perm = Permission.objects.get(codename="publish_announcements")
        print(f"[OK] Permission 'publish_announcements' exists: {ann_perm.name}")
    except Permission.DoesNotExist:
        print("[ERROR] Permission 'publish_announcements' DOES NOT exist!")
        return False
        
    try:
        coord_role = Role.objects.get(name="Coordinador")
        has_perm = coord_role.permissions.filter(codename="publish_announcements").exists()
        print(f"[OK] Role 'Coordinador' contains 'publish_announcements': {has_perm}")
        if not has_perm:
            print("[ERROR] 'Coordinador' does not have 'publish_announcements'!")
            return False
    except Role.DoesNotExist:
        print("[ERROR] Role 'Coordinador' DOES NOT exist!")
        return False

    # 2. Check Notification Creation
    # Get or create a test volunteer user
    admin_user = User.objects.filter(is_superuser=True).first()
    if not admin_user:
        print("[ERROR] No admin user found to run test")
        return False

    volunteer_user, _ = User.objects.get_or_create(
        email="test_volunteer@gmail.com",
        defaults={
            "username": "test_volunteer",
            "first_name": "Test",
            "last_name": "Volunteer",
            "role": Role.objects.get(name="Voluntario")
        }
    )
    
    # Clear any old notifications for clean test
    Notification.objects.filter(user=volunteer_user).delete()
    print("[OK] Cleaned old notifications for test volunteer")

    # 3. Test Activity Approval Signal
    try:
        campaign, _ = Campaign.objects.get_or_create(
            title="Campana Test Notif",
            defaults={
                "description": "Campana para probar notificaciones",
                "created_by": admin_user,
                "start_date": timezone.now().date(),
                "status": Campaign.CampaignStatus.ACTIVE
            }
        )
        
        activity, _ = CampaignActivity.objects.get_or_create(
            title="Actividad Test Notif",
            defaults={
                "description": "Actividad para probar",
                "campaign": campaign,
                "required_volunteers": 5,
            }
        )
        
        volunteer, created = ActivityVolunteer.objects.get_or_create(
            activity=activity,
            user=volunteer_user,
            defaults={"status": ActivityVolunteer.Status.APPLIED}
        )
        
        # Reset status if it was already approved
        volunteer.status = ActivityVolunteer.Status.APPLIED
        volunteer.save()
        Notification.objects.filter(user=volunteer_user).delete()
        
        # Trigger approval
        volunteer.status = ActivityVolunteer.Status.APPROVED
        volunteer.save()
        
        # Check notification
        notif = Notification.objects.filter(
            user=volunteer_user, 
            notification_type=Notification.NotificationType.ACTIVITY
        ).first()
        
        if notif:
            print(f"[OK] Activity approval signal triggered notification: '{notif.title}' - '{notif.message}'")
        else:
            print("[ERROR] Activity approval signal DID NOT trigger notification!")
            return False
            
    except Exception as e:
        print(f"[ERROR] Error testing ActivityVolunteer signal: {e}")
        return False

    # 4. Test Verification Assignment Signal
    try:
        help_request, _ = HelpRequest.objects.get_or_create(
            user=volunteer_user,
            defaults={
                "title": "Ayuda Test Notif",
                "description": "Necesitamos comida",
                "ciudad": "La Paz",
                "direccion": "Calle Falsa 123",
                "status": HelpRequest.Status.PENDING
            }
        )
        
        assignment = HelpRequestVerificationAssignment.objects.create(
            help_request=help_request,
            verifier=volunteer_user,
            assigned_by=admin_user,
            status=HelpRequestVerificationAssignment.AssignmentStatus.PENDING
        )
        
        notif = Notification.objects.filter(
            user=volunteer_user,
            notification_type=Notification.NotificationType.TASK
        ).first()
        
        if notif:
            print(f"[OK] Verification assignment signal triggered notification: '{notif.title}' - '{notif.message}'")
        else:
            print("[ERROR] Verification assignment signal DID NOT trigger notification!")
            return False
            
    except Exception as e:
        print(f"[ERROR] Error testing HelpRequestVerificationAssignment signal: {e}")
        return False

    # 5. Test Donation Received Signal
    try:
        donation = Donation.objects.create(
            donor=volunteer_user,
            destination_type=Donation.DestinationType.FOUNDATION,
            money_amount=Decimal("150.00"),
            status=Donation.DonationStatus.PENDING
        )
        
        donation.status = Donation.DonationStatus.RECEIVED
        donation.save()
        
        notif = Notification.objects.filter(
            user=volunteer_user,
            notification_type=Notification.NotificationType.DONATION
        ).first()
        
        if notif:
            print(f"[OK] Donation received signal triggered notification: '{notif.title}' - '{notif.message}'")
        else:
            print("[ERROR] Donation received signal DID NOT trigger notification!")
            return False
            
    except Exception as e:
        print(f"[ERROR] Error testing Donation status signal: {e}")
        return False

    # 6. Test Campaign Announcements Signal
    try:
        # User is already signed up to activity in campaign, so they should get a notification when announcement is created
        announcement = CampaignAnnouncement.objects.create(
            campaign=campaign,
            title="Aviso Urgente de Campana",
            content="Por favor traer palas y botas para la actividad de mañana.",
            is_urgent=True,
            created_by=admin_user
        )
        
        notif = Notification.objects.filter(
            user=volunteer_user,
            notification_type=Notification.NotificationType.ANNOUNCEMENT
        ).first()
        
        if notif:
            print(f"[OK] CampaignAnnouncement signal triggered notification: '{notif.title}' - '{notif.message}'")
        else:
            print("[ERROR] CampaignAnnouncement signal DID NOT trigger notification!")
            return False
            
    except Exception as e:
        print(f"[ERROR] Error testing CampaignAnnouncement signal: {e}")
        return False

    print("=================== ALL VERIFICATION TESTS PASSED ===================")
    return True

if __name__ == "__main__":
    success = run_tests()
    sys.exit(0 if success else 1)

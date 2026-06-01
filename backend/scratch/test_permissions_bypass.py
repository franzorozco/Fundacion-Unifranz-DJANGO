import os
import django
import sys

# Setup django environment
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "backend.settings")
django.setup()

from django.contrib.auth import get_user_model
from users.models import Role, Permission
from campaigns.models import Campaign, CampaignActivity, ActivityVolunteer
from donations.models import Donation
from rest_framework.test import APIClient
from django.utils import timezone
from decimal import Decimal

User = get_user_model()

def run_tests():
    print("=================== STARTING BYPASS PERMISSION TESTS ===================")
    
    # 1. Setup roles and permissions
    vol_role, _ = Role.objects.get_or_create(name="Voluntario")
    
    # Admin user
    admin_user = User.objects.filter(is_superuser=True).first()
    if not admin_user:
        admin_user = User.objects.create_superuser(
            username="temp_admin_test",
            email="temp_admin_test@example.com",
            password="adminpassword123"
        )
    
    # Normal user (Volunteer)
    normal_user, _ = User.objects.get_or_create(
        email="test_regular_vol@example.com",
        defaults={
            "username": "regular_vol_test",
            "role": vol_role
        }
    )
    if normal_user.is_superuser:
        normal_user.is_superuser = False
        normal_user.save()
        
    # Another normal user
    other_user, _ = User.objects.get_or_create(
        email="other_regular_vol@example.com",
        defaults={
            "username": "other_vol_test",
            "role": vol_role
        }
    )
    if other_user.is_superuser:
        other_user.is_superuser = False
        other_user.save()

    client_unauth = APIClient() # Anonymous
    
    client_vol = APIClient()
    client_vol.force_authenticate(user=normal_user) # Standard volunteer
    
    client_other = APIClient()
    client_other.force_authenticate(user=other_user) # Other volunteer

    client_admin = APIClient()
    client_admin.force_authenticate(user=admin_user) # Admin/Superuser

    # Setup a campaign and activity
    campaign = Campaign.objects.create(
        title="Test Campaign Permissions",
        description="A campaign for testing permissions",
        created_by=admin_user,
        start_date=timezone.now().date(),
        status=Campaign.CampaignStatus.ACTIVE
    )
    
    activity = CampaignActivity.objects.create(
        campaign=campaign,
        title="Test Activity Permissions",
        description="An activity for testing permissions",
        required_volunteers=5,
        responsable=admin_user
    )

    print("[OK] Test environment initialized.")

    # Test 1: Modify activity location (activity_location view)
    print("\n--- Test 1: activity_location permissions ---")
    url_loc = f"/api/activities/{activity.id}/location/"
    
    response = client_vol.post(url_loc, {"address": "Calle 123", "city": "Cochabamba", "country": "Bolivia"})
    print(f"Volunteer POST to {url_loc}: Status Code = {response.status_code}")
    if response.status_code != 403:
        print("[ERROR] Volunteer could bypass location update!")
        return False
    print("[OK] Volunteer was correctly blocked with 403.")

    response = client_admin.post(url_loc, {"address": "Calle Admin", "city": "Cochabamba", "country": "Bolivia"})
    print(f"Admin POST to {url_loc}: Status Code = {response.status_code}")
    if response.status_code not in [200, 201]:
        print("[ERROR] Admin could not update location!")
        return False
    print("[OK] Admin successfully updated location.")

    # Test 2: Modify activity skills (activity_skills view)
    print("\n--- Test 2: activity_skills permissions ---")
    url_skills = f"/api/activities/{activity.id}/skills/"
    response = client_vol.post(url_skills, {"skills": []})
    print(f"Volunteer POST to {url_skills}: Status Code = {response.status_code}")
    if response.status_code != 403:
        print("[ERROR] Volunteer could bypass skills update!")
        return False
    print("[OK] Volunteer was correctly blocked with 403.")

    # Test 3: List other users (UserViewSet get_queryset restriction)
    print("\n--- Test 3: user list permissions restriction ---")
    response = client_vol.get("/api/users/")
    print(f"Volunteer GET /api/users/: Status Code = {response.status_code}")
    users_list = response.data
    if isinstance(users_list, dict) and "results" in users_list:
        users_list = users_list["results"]
    
    admin_present = any(u["id"] == admin_user.id for u in users_list)
    print(f"Is Admin user present in results for volunteer? = {admin_present}")
    if admin_present:
        print("[ERROR] Volunteer can see non-volunteer user (Admin)!")
        return False
    print("[OK] Volunteer only sees volunteers and themselves. Admin is hidden.")

    # Test 4: Detail of another user's donation (DonationDetailView protection)
    print("\n--- Test 4: donation detail privacy ---")
    donation = Donation.objects.create(
        donor=normal_user,
        destination_type=Donation.DestinationType.FOUNDATION,
        money_amount=Decimal("100.00"),
        status=Donation.DonationStatus.PENDING
    )
    url_don = f"/api/donations/{donation.id}/"
    
    response = client_other.get(url_don)
    print(f"Other volunteer GET {url_don}: Status Code = {response.status_code}")
    if response.status_code != 403:
        print("[ERROR] Other volunteer could access private donation details!")
        return False
    print("[OK] Other volunteer was correctly blocked with 403.")

    response = client_vol.get(url_don)
    print(f"Owner GET {url_don}: Status Code = {response.status_code}")
    if response.status_code != 200:
        print("[ERROR] Owner could not view their own donation details!")
        return False
    print("[OK] Owner successfully viewed their donation details.")

    # Test 5: Knowledge Management (KnowledgeManagementView RAG protection)
    print("\n--- Test 5: KnowledgeManagementView protection ---")
    response = client_vol.get("/api/agents/knowledge/")
    print(f"Volunteer GET /api/agents/knowledge/: Status Code = {response.status_code}")
    if response.status_code != 403:
        print("[ERROR] Volunteer could access knowledge base!")
        return False
    print("[OK] Volunteer was correctly blocked from accessing RAG knowledge base.")
    
    response = client_admin.get("/api/agents/knowledge/")
    print(f"Admin GET /api/agents/knowledge/: Status Code = {response.status_code}")
    if response.status_code != 200:
        print("[ERROR] Admin could not access RAG knowledge base!")
        return False
    print("[OK] Admin successfully accessed knowledge base.")

    # Test 6: Recommender view protection
    print("\n--- Test 6: RecommenderView protection ---")
    response = client_vol.post("/api/agents/recommend/", {"recommendation_type": "tasks"})
    print(f"Volunteer POST /api/agents/recommend/: Status Code = {response.status_code}")
    if response.status_code != 403:
        print("[ERROR] Volunteer could access recommendations!")
        return False
    print("[OK] Volunteer was correctly blocked from accessing recommendations.")

    # Clean up test database entries
    donation.delete()
    activity.delete()
    campaign.delete()
    print("\n[OK] Cleaned up test database entries.")

    print("\n=================== ALL BYPASS PERMISSION TESTS PASSED ===================")
    return True

if __name__ == "__main__":
    success = run_tests()
    sys.exit(0 if success else 1)

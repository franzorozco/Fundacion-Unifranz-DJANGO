import os
import django
import sys

# Setup Django environment
sys.path.append(r"e:\django\Fundacion_con_Django\backend")
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "backend.settings")
django.setup()

from campaigns.serializers import CampaignSerializer
from users.models import User

# Create a dummy user
user, _ = User.objects.get_or_create(email="test@test.com", defaults={"username": "testuser"})

data = {
    "title": "Test Campaign",
    "description": "Test description long enough",
    "start_date": "2026-06-01",
    "status": "draft",
    "country": "Bolivia",
    "priority": 1,
    "is_public": "true",
}

serializer = CampaignSerializer(data=data)
if serializer.is_valid():
    print("Serializer is valid!")
else:
    print("Serializer errors:", serializer.errors)

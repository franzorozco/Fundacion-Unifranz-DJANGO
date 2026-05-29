import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'backend.settings')
django.setup()

from django.test import Client
from django.contrib.auth import get_user_model

User = get_user_model()
user = User.objects.first()

if not user:
    print("No users found.")
else:
    from rest_framework.test import APIClient
    client = APIClient(SERVER_NAME='127.0.0.1')
    client.force_authenticate(user=user)
    
    res = client.post('/api/activities/attend/533b8162-08ed-4b43-ab1e-8b9126524e88/', HTTP_ACCEPT='application/json')
    print("STATUS:", res.status_code)
    try:
        print("JSON:", res.json())
    except:
        text = res.content.decode('utf-8')
        if "Exception Value:" in text:
            import re
            m = re.search(r'Exception Value:(.*?)</pre>', text, re.DOTALL)
            if m:
                print("EXCEPTION:", m.group(1).strip())
        elif "Traceback" in text:
            print("FOUND TRACEBACK")
        else:
            print("TEXT:", text[:500])

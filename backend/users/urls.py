from django.urls import path
from .views import me, pending_invitations

urlpatterns = [
    path('', me),
    path('me/', me),
    path('invitations/', pending_invitations),
]
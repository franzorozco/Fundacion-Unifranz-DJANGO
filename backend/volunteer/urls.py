from django.urls import path, include
from rest_framework.routers import DefaultRouter

from .views import VolunteerApplicationViewSet

router = DefaultRouter()
router.register(
    r'volunteer-applications',
    VolunteerApplicationViewSet,
    basename='volunteer-applications'
)

urlpatterns = [
    path('', include(router.urls)),
]
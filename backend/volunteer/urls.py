from django.urls import path, include
from rest_framework.routers import DefaultRouter

from .views import VolunteerApplicationViewSet, VolunteerInterviewViewSet

router = DefaultRouter()
router.register(
    r'volunteer-applications',
    VolunteerApplicationViewSet,
    basename='volunteer-applications'
)

router.register(
    r'volunteer-interviews',
    VolunteerInterviewViewSet,
    basename='volunteer-interviews'
)

urlpatterns = [
    path('', include(router.urls)),
]
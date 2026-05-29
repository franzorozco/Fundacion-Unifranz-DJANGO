from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import HelpRequestViewSet, VerificationAssignmentViewSet

router = DefaultRouter()
router.register(r'help-requests', HelpRequestViewSet, basename='help-request')
router.register(r'verification-assignments', VerificationAssignmentViewSet, basename='verification-assignment')

urlpatterns = [
    path('', include(router.urls)),
]

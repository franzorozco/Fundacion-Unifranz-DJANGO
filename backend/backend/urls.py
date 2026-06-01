from django.contrib import admin
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from django.http import HttpResponse


from core.views import DonacionViewSet, social_login_success
from core.views import MyActivityView

from django.conf import settings
from django.conf.urls.static import static

from users.views import (
    UserViewSet,
    RoleViewSet,
    PermissionViewSet,
    SkillViewSet,
    UserSkillViewSet,
    VolunteerProfileViewSet,
    NotificationViewSet
)

# Router
router = DefaultRouter()

router.register(r'donaciones', DonacionViewSet)
router.register(r'users', UserViewSet)
router.register(r'roles', RoleViewSet)
router.register(r'permissions', PermissionViewSet)
router.register(r'skills', SkillViewSet)
router.register(r'user-skills', UserSkillViewSet)
router.register(r'profiles', VolunteerProfileViewSet)
router.register(r'notifications', NotificationViewSet, basename='notification')

urlpatterns = [

    path('admin/', admin.site.urls),

    # JWT
    path(
        'api/token/',
        TokenObtainPairView.as_view()
    ),

    path(
        'api/token/refresh/',
        TokenRefreshView.as_view()
    ),

    # Social login
    path(
        'social-login-success/',
        social_login_success
    ),

    # Users
    path(
        'api/users/me/',
        include('users.urls')
    ),

    # Apps
    path('api/', include(router.urls)),
    path('api/', include('campaigns.urls')),
    path('api/', include('donations.urls')),
    path('api/', include('volunteer.urls')),
    path('api/', include('task.urls')),
    path('api/', include('aid_requests.urls')),
    path('api/agents/', include('agents.urls')),

    # Dashboard
    path(
        'dashboard/',
        lambda request:
        HttpResponse("OK")
    ),

    path(
        "api/my-activity/",
        MyActivityView.as_view()
    ),
]
 
# MEDIA FILES
if settings.DEBUG:
    urlpatterns += static(
        settings.MEDIA_URL,
        document_root=settings.MEDIA_ROOT
    )
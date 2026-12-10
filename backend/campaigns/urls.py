from rest_framework.routers import DefaultRouter
from django.urls import path
from . import views
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from .views import (
    CampaignViewSet,
    ActivityViewSet,
    ActivityLocationViewSet,
    apply_to_activity,
    activities_map,
    CampaignActivityViewSet,
    activity_location, 
    activity_skills,
    record_attendance,
    record_completion,
    coordinator_activities,
    coordinator_mark_attendance,
    coordinator_activity_status,
    coordinator_broadcast,
    suggest_volunteers_for_activity,
    invite_volunteer_to_activity,
    respond_activity_invitation
)
from .views import (
    ActivityVolunteerViewSet,
    CampaignAnnouncementViewSet,
    CampaignExpenseViewSet,
    CampaignResourceAllocationViewSet,
    campaign_resources_summary,
)
router = DefaultRouter()
router.register(r"campaigns", CampaignViewSet)
router.register(r"activities", ActivityViewSet)
router.register(r"locations", ActivityLocationViewSet)
router.register(r"activity-volunteers", ActivityVolunteerViewSet)
router.register(r"announcements", CampaignAnnouncementViewSet)
router.register(r"expenses", CampaignExpenseViewSet)
router.register(r"allocations", CampaignResourceAllocationViewSet)


urlpatterns = [
    path("campaigns/<int:pk>/resources-summary/", campaign_resources_summary),
    path("activities/<int:pk>/suggest-volunteers/", suggest_volunteers_for_activity),
    path("activities/<int:pk>/invite-volunteer/", invite_volunteer_to_activity),
    path("activities/<int:pk>/respond-invitation/", respond_activity_invitation),

    path("", include(router.urls)),

    path("activities/<int:pk>/apply/", apply_to_activity),
    path("activities-map/", activities_map),
    path("activities/<int:pk>/location/", activity_location),
    path("activities/<int:pk>/skills/", activity_skills),
    path("activities/attend/<str:token>/", record_attendance),
    path("activities/complete/<str:token>/", record_completion),
    path("coordinator/activities/", coordinator_activities),
    path("coordinator/activities/<int:pk>/status/", coordinator_activity_status),
    path("coordinator/activities/<int:pk>/broadcast/", coordinator_broadcast),
    path("coordinator/attendance/<int:pk>/", coordinator_mark_attendance),
    path("activity-volunteers/<int:pk>/", views.api_cancel_application),
]

urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

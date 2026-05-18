from django.contrib import admin

from .models import (
    VolunteerApplication,
    VolunteerDocument,
    VolunteerVerification,
    VolunteerAssignment,
    VolunteerActivityLog,
    VolunteerEmergencyContact
)

admin.site.register(VolunteerApplication)
admin.site.register(VolunteerDocument)
admin.site.register(VolunteerVerification)
admin.site.register(VolunteerAssignment)
admin.site.register(VolunteerActivityLog)
admin.site.register(VolunteerEmergencyContact)
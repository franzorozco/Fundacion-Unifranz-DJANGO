from django.contrib import admin

from .models import (
    Task,
    TaskVolunteer,
    TaskEvidence,
    TaskComment,
    TaskHistory
)


admin.site.register(Task)
admin.site.register(TaskVolunteer)
admin.site.register(TaskEvidence)
admin.site.register(TaskComment)
admin.site.register(TaskHistory)
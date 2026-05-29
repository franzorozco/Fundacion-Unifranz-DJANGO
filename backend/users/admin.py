from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import User, Role, Permission, Skill, UserSkill, VolunteerProfile

# Register your models here.
admin.site.register(Permission)

@admin.register(Role)
class RoleAdmin(admin.ModelAdmin):
    filter_horizontal = ('permissions',)  # Nice side-by-side UI widget for ManyToMany

@admin.register(User)
class CustomUserAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (
        ('Información de Fundación', {'fields': ('role', 'telefono', 'fecha_nacimiento', 'direccion', 'profile_image', 'is_verified', 'is_active_volunteer', 'bio')}),
    )

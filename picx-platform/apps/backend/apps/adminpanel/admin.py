from django.contrib import admin

from .models import AdminActivityLog, AdminPermission, AdminProfile, AdminRole


@admin.register(AdminPermission)
class AdminPermissionAdmin(admin.ModelAdmin):
    list_display = ("codename", "module", "label")
    list_filter = ("module",)


@admin.register(AdminRole)
class AdminRoleAdmin(admin.ModelAdmin):
    list_display = ("name", "label")
    filter_horizontal = ("permissions", "users")


@admin.register(AdminProfile)
class AdminProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "mfa_enabled", "updated_at")
    list_filter = ("mfa_enabled",)


@admin.register(AdminActivityLog)
class AdminActivityLogAdmin(admin.ModelAdmin):
    list_display = ("actor_username", "action", "target_type", "created_at")
    list_filter = ("action",)
    search_fields = ("actor_username", "target_id")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

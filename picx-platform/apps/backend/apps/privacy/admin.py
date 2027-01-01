from django.contrib import admin

from .models import BlockedUser, PrivacySetting


@admin.register(PrivacySetting)
class PrivacySettingAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "last_seen_visibility",
        "avatar_visibility",
        "read_receipts_enabled",
    )
    list_filter = ("last_seen_visibility", "avatar_visibility")


@admin.register(BlockedUser)
class BlockedUserAdmin(admin.ModelAdmin):
    list_display = ("blocker", "blocked", "created_at")

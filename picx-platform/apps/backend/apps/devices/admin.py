from django.contrib import admin

from .models import Device


@admin.register(Device)
class DeviceAdmin(admin.ModelAdmin):
    list_display = ("user", "platform", "device_id", "last_seen_at")
    list_filter = ("platform",)
    search_fields = ("device_id", "push_token")

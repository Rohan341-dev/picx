from django.contrib import admin

from .models import Device, OneTimePreKey, SignedPreKey


@admin.register(Device)
class DeviceAdmin(admin.ModelAdmin):
    list_display = ("user", "platform", "device_id", "last_seen_at")
    list_filter = ("platform",)
    search_fields = ("device_id", "push_token")


@admin.register(SignedPreKey)
class SignedPreKeyAdmin(admin.ModelAdmin):
    list_display = ("device", "key_id", "created_at")
    search_fields = ("public_key",)


@admin.register(OneTimePreKey)
class OneTimePreKeyAdmin(admin.ModelAdmin):
    list_display = ("device", "key_id", "consumed_at", "created_at")
    list_filter = ("consumed_at",)

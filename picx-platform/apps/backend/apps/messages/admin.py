from django.contrib import admin

from .models import Message


@admin.register(Message)
class MessageAdmin(admin.ModelAdmin):
    list_display = ("id", "conversation", "sender", "kind", "created_at")
    list_filter = ("kind",)
    search_fields = ("id", "client_message_id")
    readonly_fields = ("created_at", "edited_at", "deleted_at")

from django.contrib import admin

from .models import Attachment


@admin.register(Attachment)
class AttachmentAdmin(admin.ModelAdmin):
    list_display = ("id", "content_type", "size_bytes", "created_at")
    search_fields = ("storage_key", "checksum_sha256")

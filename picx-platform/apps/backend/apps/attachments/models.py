import uuid

from django.db import models


class Attachment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    message = models.ForeignKey(
        "picx_messages.Message",
        on_delete=models.CASCADE,
        related_name="attachments",
    )
    storage_key = models.CharField(max_length=512)
    original_name = models.CharField(max_length=255, blank=True, default="")
    content_type = models.CharField(max_length=128)
    size_bytes = models.BigIntegerField()
    checksum_sha256 = models.CharField(max_length=64, blank=True, default="")
    width = models.PositiveIntegerField(null=True, blank=True)
    height = models.PositiveIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "attachments_attachment"
        ordering = ["created_at"]
        indexes = [
            models.Index(fields=["message"], name="att_message_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.content_type} ({self.size_bytes} B)"

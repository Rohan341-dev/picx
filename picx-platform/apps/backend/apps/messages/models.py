import uuid

from django.conf import settings
from django.db import models


class Message(models.Model):

    class Kind(models.TextChoices):
        TEXT = "text", "Text"
        MEDIA = "media", "Media"
        SYSTEM = "system", "System"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    conversation = models.ForeignKey(
        "conversations.Conversation",
        on_delete=models.CASCADE,
        related_name="messages",
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="messages_sent",
        null=True,
        blank=True,
    )
    client_message_id = models.CharField(max_length=64)
    kind = models.CharField(max_length=16, choices=Kind.choices, default=Kind.TEXT)
    body = models.TextField(blank=True, default="")
    # E2EE: for private chats `body` carries opaque ciphertext and
    # `content_type` is `application/vnd.picx.ciphertext`. The server never
    # receives plaintext for encrypted conversations (docs/ENCRYPTION.md).
    content_type = models.CharField(max_length=100, default="text/plain")
    sender_device = models.ForeignKey(
        "devices.Device",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="messages_sent",
    )
    ratchet_metadata = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    edited_at = models.DateTimeField(null=True, blank=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "messages_message"
        ordering = ["created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["sender", "client_message_id"],
                name="unique_sender_client_message_id",
            ),
        ]
        indexes = [
            models.Index(
                fields=["conversation", "created_at"], name="msg_conv_created_idx"
            ),
        ]

    def __str__(self) -> str:
        return f"message {self.id} in {self.conversation_id}"

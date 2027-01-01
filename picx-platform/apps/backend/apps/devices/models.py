import uuid

from django.conf import settings
from django.db import models


class Device(models.Model):

    class Platform(models.TextChoices):
        ANDROID = "android", "Android"
        IOS = "ios", "iOS"
        WEB = "web", "Web"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="devices",
    )
    platform = models.CharField(max_length=16, choices=Platform.choices)
    device_id = models.CharField(max_length=128)
    push_token = models.CharField(max_length=512, blank=True, default="")
    app_version = models.CharField(max_length=32, blank=True, default="")
    last_seen_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "devices_device"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "device_id"], name="unique_user_device_id"
            ),
        ]
        indexes = [
            models.Index(fields=["push_token"], name="device_push_token_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.platform}:{self.device_id}"

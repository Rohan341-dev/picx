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
    identity_key = models.CharField(
        max_length=512,
        blank=True,
        default="",
        help_text="Public identity key (base64). Server relays only; never private material.",
    )
    registration_id = models.PositiveIntegerField(null=True, blank=True)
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


class SignedPreKey(models.Model):
    """Server-held public signed prekey for a device (X3DH foundation)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    device = models.ForeignKey(
        Device,
        on_delete=models.CASCADE,
        related_name="signed_prekeys",
    )
    key_id = models.PositiveIntegerField()
    public_key = models.CharField(max_length=512)
    signature = models.CharField(max_length=512)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "devices_signed_prekey"
        constraints = [
            models.UniqueConstraint(
                fields=["device", "key_id"], name="unique_device_signed_prekey_id"
            ),
        ]

    def __str__(self) -> str:
        return f"signed-prekey {self.key_id} for {self.device_id}"


class OneTimePreKey(models.Model):
    """Server-held public one-time prekey; consumed when a session starts."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    device = models.ForeignKey(
        Device,
        on_delete=models.CASCADE,
        related_name="one_time_prekeys",
    )
    key_id = models.PositiveIntegerField()
    public_key = models.CharField(max_length=512)
    consumed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "devices_one_time_prekey"
        constraints = [
            models.UniqueConstraint(
                fields=["device", "key_id"], name="unique_device_one_time_prekey_id"
            ),
        ]
        indexes = [
            models.Index(
                fields=["device", "consumed_at"], name="otpk_device_consumed_idx"
            ),
        ]

    def __str__(self) -> str:
        return f"one-time-prekey {self.key_id} for {self.device_id}"

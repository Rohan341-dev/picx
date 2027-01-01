import uuid

from django.conf import settings
from django.db import models


class AdminPermission(models.Model):
    """A single capability inside an admin module."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    codename = models.CharField(max_length=64, unique=True)
    module = models.CharField(max_length=64, help_text="e.g. accounts, reports")
    label = models.CharField(max_length=128)

    class Meta:
        db_table = "admin_permission"
        ordering = ["module", "codename"]

    def __str__(self) -> str:
        return self.codename


class AdminRole(models.Model):
    """Role-based access: super administrators, moderators, support staff."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=64, unique=True)
    label = models.CharField(max_length=128)
    description = models.CharField(max_length=255, blank=True, default="")
    users = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        related_name="admin_roles",
        blank=True,
    )
    permissions = models.ManyToManyField(
        AdminPermission,
        related_name="roles",
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "admin_role"
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name

    @property
    def is_super_admin(self) -> bool:
        return self.name == "super_admin"


class AdminProfile(models.Model):
    """MFA state for an administrator."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="admin_profile",
    )
    totp_secret = models.CharField(max_length=64, blank=True, default="")
    mfa_enabled = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "admin_profile"

    def __str__(self) -> str:
        return f"admin profile {self.user_id}"


class AdminActivityLog(models.Model):
    """Append-only audit trail of privileged actions."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="admin_actions",
    )
    actor_username = models.CharField(
        max_length=150, blank=True, default="", help_text="Snapshot if actor removed"
    )
    action = models.CharField(max_length=64)  # e.g. account.suspend
    target_type = models.CharField(max_length=64, blank=True, default="")
    target_id = models.CharField(max_length=64, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "admin_activity_log"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["action", "created_at"], name="aalog_action_idx"),
            models.Index(fields=["actor", "created_at"], name="aalog_actor_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.actor_username}: {self.action}"

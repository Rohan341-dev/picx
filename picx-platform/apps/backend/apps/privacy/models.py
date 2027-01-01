from django.conf import settings
from django.db import models


class PrivacySetting(models.Model):

    class Visibility(models.TextChoices):
        EVERYONE = "everyone", "Everyone"
        CONTACTS = "contacts", "Contacts"
        NOBODY = "nobody", "Nobody"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="privacy_settings",
    )
    last_seen_visibility = models.CharField(
        max_length=16,
        choices=Visibility.choices,
        default=Visibility.CONTACTS,
    )
    avatar_visibility = models.CharField(
        max_length=16,
        choices=Visibility.choices,
        default=Visibility.EVERYONE,
    )
    who_can_message = models.CharField(
        max_length=16,
        choices=Visibility.choices,
        default=Visibility.CONTACTS,
        help_text="Who may open a direct conversation with this user.",
    )
    read_receipts_enabled = models.BooleanField(default=True)
    typing_indicators_enabled = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "privacy_setting"

    def __str__(self) -> str:
        return f"privacy for {self.user_id}"


class BlockedUser(models.Model):
    blocker = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="blocks_created",
    )
    blocked = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="blocks_received",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "privacy_blocked_user"
        constraints = [
            models.UniqueConstraint(
                fields=["blocker", "blocked"], name="unique_blocker_blocked"
            ),
            models.CheckConstraint(
                condition=~models.Q(blocker=models.F("blocked")),
                name="cannot_block_self",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.blocker_id} blocked {self.blocked_id}"

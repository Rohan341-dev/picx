import uuid

from django.conf import settings
from django.db import models


class FriendRequest(models.Model):

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        REJECTED = "rejected", "Rejected"
        CANCELLED = "cancelled", "Cancelled"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="friend_requests_sent",
    )
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="friend_requests_received",
    )
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.PENDING
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "friends_request"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=~models.Q(sender=models.F("recipient")),
                name="friend_request_not_self",
            ),
            models.UniqueConstraint(
                fields=["sender", "recipient"],
                condition=models.Q(status="pending"),
                name="unique_pending_friend_request",
            ),
        ]
        indexes = [
            models.Index(
                fields=["recipient", "status"], name="freq_recipient_status_idx"
            ),
            models.Index(fields=["sender", "status"], name="freq_sender_status_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.sender_id} -> {self.recipient_id}: {self.status}"


class Friendship(models.Model):
    """Symmetric friendship stored with a canonical (low, high) id order."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_a = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="friendships_as_a",
    )
    user_b = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="friendships_as_b",
    )
    request = models.ForeignKey(
        FriendRequest,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="friendships",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "friends_friendship"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user_a", "user_b"], name="unique_friendship_pair"
            ),
            models.CheckConstraint(
                condition=models.Q(user_a__lt=models.F("user_b")),
                name="friendship_canonical_order",
            ),
        ]
        indexes = [
            models.Index(fields=["user_a", "user_b"], name="friend_pair_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.user_a_id} <-> {self.user_b_id}"

    @staticmethod
    def canonical_pair(user_x, user_y) -> tuple:
        """Return (low, high) user ids regardless of argument order."""
        a, b = str(user_x), str(user_y)
        return (a, b) if a < b else (b, a)


class UserReport(models.Model):

    class Status(models.TextChoices):
        OPEN = "open", "Open"
        REVIEWING = "reviewing", "Reviewing"
        RESOLVED = "resolved", "Resolved"
        DISMISSED = "dismissed", "Dismissed"

    class Reason(models.TextChoices):
        SPAM = "spam", "Spam"
        HARASSMENT = "harassment", "Harassment"
        IMPERSONATION = "impersonation", "Impersonation"
        SCAM = "scam", "Scam"
        OTHER = "other", "Other"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    reporter = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="reports_filed",
    )
    reported = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="reports_received",
    )
    reason = models.CharField(max_length=16, choices=Reason.choices)
    details = models.CharField(max_length=1000, blank=True, default="")
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.OPEN
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "friends_user_report"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=~models.Q(reporter=models.F("reported")),
                name="report_not_self",
            ),
        ]
        indexes = [
            models.Index(fields=["status", "created_at"], name="report_status_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.reporter_id} reported {self.reported_id} ({self.reason})"

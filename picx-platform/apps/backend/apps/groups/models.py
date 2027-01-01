from django.conf import settings
from django.db import models


class GroupProfile(models.Model):
    conversation = models.OneToOneField(
        "conversations.Conversation",
        on_delete=models.CASCADE,
        related_name="group_profile",
    )
    name = models.CharField(max_length=120)
    description = models.CharField(max_length=500, blank=True, default="")
    avatar_url = models.URLField(max_length=500, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "groups_group_profile"

    def __str__(self) -> str:
        return self.name


class GroupMembership(models.Model):

    class Role(models.TextChoices):
        OWNER = "owner", "Owner"
        ADMIN = "admin", "Admin"
        MEMBER = "member", "Member"

    conversation = models.ForeignKey(
        "conversations.Conversation",
        on_delete=models.CASCADE,
        related_name="group_memberships",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="group_memberships",
    )
    role = models.CharField(max_length=16, choices=Role.choices, default=Role.MEMBER)
    joined_at = models.DateTimeField(auto_now_add=True)
    muted_until = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "groups_membership"
        constraints = [
            models.UniqueConstraint(
                fields=["conversation", "user"], name="unique_group_membership"
            ),
        ]
        indexes = [
            models.Index(fields=["user"], name="group_member_user_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.user_id} ({self.role}) in {self.conversation_id}"

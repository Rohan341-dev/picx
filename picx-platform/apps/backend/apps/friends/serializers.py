from django.contrib.auth import get_user_model

from rest_framework import serializers

from apps.profiles.models import Profile
from apps.privacy.models import PrivacySetting

from .models import FriendRequest, Friendship, UserReport

User = get_user_model()


def avatar_for(viewer, user) -> str:
    """Respect the target's avatar_visibility setting."""
    if viewer.pk == user.pk:
        return user.profile.avatar_url
    try:
        visibility = user.privacy_settings.avatar_visibility
    except PrivacySetting.DoesNotExist:
        return user.profile.avatar_url
    if visibility == PrivacySetting.Visibility.EVERYONE:
        return user.profile.avatar_url
    if visibility == PrivacySetting.Visibility.CONTACTS:
        from .services import are_friends

        return user.profile.avatar_url if are_friends(viewer, user) else ""
    return ""


def public_user_payload(viewer, user) -> dict:
    """User info safe for discovery/search — never includes email."""
    from .services import friendship_status

    return {
        "id": str(user.pk),
        "username": user.username,
        "display_name": user.profile.display_name or user.username,
        "avatar_url": avatar_for(viewer, user),
        "friendship_status": friendship_status(viewer, user),
    }


class PublicUserSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    username = serializers.CharField()
    display_name = serializers.CharField()
    avatar_url = serializers.CharField(allow_blank=True)
    friendship_status = serializers.CharField()


class FriendRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = FriendRequest
        fields = ["id", "sender", "recipient", "status", "created_at", "updated_at"]
        read_only_fields = fields

    def to_representation(self, instance) -> dict:
        viewer = self.context["request"].user
        return {
            "id": str(instance.pk),
            "sender": public_user_payload(viewer, instance.sender),
            "recipient": public_user_payload(viewer, instance.recipient),
            "status": instance.status,
            "created_at": instance.created_at.isoformat(),
            "updated_at": instance.updated_at.isoformat(),
        }


class SendFriendRequestSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)


class BlockSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)


class CreateReportSerializer(serializers.ModelSerializer):
    username = serializers.CharField(max_length=150)

    class Meta:
        model = UserReport
        fields = ["username", "reason", "details"]

    def validate_username(self, value: str) -> str:
        if value == self.context["request"].user.username:
            raise serializers.ValidationError("You cannot report yourself.")
        if not User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError("No user with that username exists.")
        return value


class UserReportSerializer(serializers.ModelSerializer):
    reporter_username = serializers.CharField(
        source="reporter.username", read_only=True
    )
    reported_username = serializers.CharField(
        source="reported.username", read_only=True
    )

    class Meta:
        model = UserReport
        fields = [
            "id",
            "reporter_username",
            "reported_username",
            "reason",
            "details",
            "status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class FriendshipSerializer(serializers.Serializer):
    """A friend entry in the friends list."""

    user = serializers.SerializerMethodField()
    since = serializers.DateTimeField(source="created_at", read_only=True)

    def get_user(self, obj: Friendship) -> dict:
        viewer = self.context["request"].user
        other_id = (
            obj.user_b_id if obj.user_a_id == viewer.pk else obj.user_a_id
        )
        other = User.objects.select_related("profile").get(pk=other_id)
        payload = public_user_payload(viewer, other)
        payload.pop("friendship_status", None)
        return payload

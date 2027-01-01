from django.contrib.auth import authenticate, get_user_model

from rest_framework import serializers

from .models import AdminProfile, AdminRole

User = get_user_model()


class AdminLoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(write_only=True, max_length=128)
    totp_code = serializers.CharField(
        max_length=8, required=False, allow_blank=True, default=""
    )


class TotpVerifySerializer(serializers.Serializer):
    code = serializers.CharField(max_length=8)


def role_payload(user) -> list[dict]:
    return [
        {"name": r.name, "label": r.label}
        for r in user.admin_roles.all().order_by("name")
    ]


def permission_codenames(user) -> list[str]:
    from .permissions import admin_permission_codenames

    return sorted(admin_permission_codenames(user))


def admin_payload(user) -> dict:
    profile, _ = AdminProfile.objects.get_or_create(user=user)
    return {
        "id": str(user.pk),
        "username": user.username,
        "roles": role_payload(user),
        "permissions": permission_codenames(user),
        "mfa_enabled": profile.mfa_enabled,
    }


class AdminUserSerializer(serializers.ModelSerializer):
    """Account record for admin lists (email gated by permission)."""

    display_name = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "display_name",
            "avatar_url",
            "status",
            "is_email_verified",
            "created_at",
            "last_active_at",
        ]

    def get_display_name(self, obj) -> str:
        return obj.profile.display_name or obj.username

    def get_avatar_url(self, obj) -> str:
        return obj.profile.avatar_url

    def to_representation(self, instance) -> dict:
        data = super().to_representation(instance)
        request = self.context.get("request")
        from .permissions import user_has_permission

        if request and user_has_permission(request.user, "accounts.view_email"):
            data["email"] = instance.email
        else:
            data["email"] = None
        return data


class AdminAccountDetailSerializer(AdminUserSerializer):
    devices = serializers.SerializerMethodField()
    open_reports = serializers.IntegerField(source="reports_received.count", read_only=True)

    class Meta(AdminUserSerializer.Meta):
        fields = AdminUserSerializer.Meta.fields + [
            "email",
            "phone_number",
            "is_staff",
            "devices",
            "open_reports",
        ]

    def get_devices(self, obj) -> list[dict]:
        return [
            {
                "id": str(d.pk),
                "platform": d.platform,
                "device_id": d.device_id,
                "app_version": d.app_version,
                "last_seen_at": d.last_seen_at.isoformat()
                if d.last_seen_at
                else None,
                "created_at": d.created_at.isoformat(),
            }
            for d in obj.devices.all().order_by("-created_at")
        ]


class ReportStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=["reviewing", "resolved", "dismissed"]
    )


class RoleSerializer(serializers.ModelSerializer):
    permissions = serializers.SlugRelatedField(
        slug_field="codename", many=True, read_only=True
    )

    class Meta:
        model = AdminRole
        fields = ["id", "name", "label", "description", "permissions"]

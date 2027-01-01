import pyotp
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.db import connection
from django.utils import timezone

from rest_framework import status
from rest_framework.exceptions import (
    AuthenticationFailed,
    PermissionDenied,
    ValidationError,
)
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.authtoken.models import Token

from picx_backend.presence import online_count, remove as presence_remove

from apps.friends.models import UserReport

from .models import AdminActivityLog, AdminProfile
from .permissions import (
    HasAdminPermission,
    is_admin_user,
    log_admin_action,
    user_has_permission,
)
from .serializers import (
    AdminAccountDetailSerializer,
    AdminLoginSerializer,
    AdminUserSerializer,
    ReportStatusSerializer,
    TotpVerifySerializer,
    admin_payload,
)

User = get_user_model()


class AdminPagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = "page_size"
    max_page_size = 100


# ---------------------------------------------------------------------------
# Dedicated admin authentication + MFA
# ---------------------------------------------------------------------------


class AdminLoginView(APIView):
    """Dedicated admin login: role check + optional TOTP second factor."""

    authentication_classes = []
    permission_classes = []

    @staticmethod
    def _denied(code: str, details: str) -> Response:
        # authentication_classes=[] means DRF cannot emit WWW-Authenticate,
        # which would downgrade 401 → 403; return the envelope explicitly.
        return Response(
            {"error": {"code": code, "details": details}},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    def post(self, request, version=None):
        serializer = AdminLoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = authenticate(
            request,
            username=serializer.validated_data["username"],
            password=serializer.validated_data["password"],
        )
        if user is None:
            return self._denied("invalid_credentials", "Invalid credentials.")
        if user.status == User.Status.SUSPENDED:
            return self._denied(
                "account_suspended", "This account has been suspended."
            )
        if not is_admin_user(user):
            # Do not reveal which accounts are admins.
            return self._denied("invalid_credentials", "Invalid credentials.")

        profile, _ = AdminProfile.objects.get_or_create(user=user)
        if profile.mfa_enabled:
            code = serializer.validated_data.get("totp_code", "")
            if not code:
                return self._denied("mfa_required", "TOTP code required.")
            if not profile.totp_secret or not pyotp.TOTP(
                profile.totp_secret
            ).verify(code, valid_window=1):
                return self._denied("invalid_credentials", "Invalid MFA code.")

        token, _ = Token.objects.get_or_create(user=user)
        log_admin_action(
            request, "admin.login", target_type="user", target_id=user.pk
        )
        return Response({"token": token.key, "admin": admin_payload(user)})


class MfaSetupView(APIView):
    """Start MFA: returns a fresh TOTP secret + otpauth:// URI."""

    def post(self, request, version=None):
        if not is_admin_user(request.user):
            raise PermissionDenied("Admins only.")
        profile, _ = AdminProfile.objects.get_or_create(user=request.user)
        secret = pyotp.random_base32()
        profile.totp_secret = secret
        profile.mfa_enabled = False
        profile.save(update_fields=["totp_secret", "mfa_enabled", "updated_at"])
        totp = pyotp.TOTP(secret)
        return Response(
            {
                "secret": secret,
                "otpauth_url": totp.provisioning_uri(
                    name=request.user.username, issuer_name="picX"
                ),
            }
        )


class MfaVerifyView(APIView):
    """Confirm a code to enable MFA."""

    def post(self, request, version=None):
        if not is_admin_user(request.user):
            raise PermissionDenied("Admins only.")
        serializer = TotpVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        profile, _ = AdminProfile.objects.get_or_create(user=request.user)
        if not profile.totp_secret:
            raise ValidationError({"detail": "Run MFA setup first."})
        if not pyotp.TOTP(profile.totp_secret).verify(
            serializer.validated_data["code"], valid_window=1
        ):
            raise ValidationError({"code": ["Invalid code."]})
        profile.mfa_enabled = True
        profile.save(update_fields=["mfa_enabled", "updated_at"])
        log_admin_action(request, "admin.mfa_enabled")
        return Response({"mfa_enabled": True})


class AdminMeView(APIView):
    def get(self, request, version=None):
        if not is_admin_user(request.user):
            raise PermissionDenied("Admins only.")
        return Response(admin_payload(request.user))


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------


class DashboardView(APIView):
    permission_classes = [HasAdminPermission("dashboard.view")]

    def get(self, request, version=None):
        now = timezone.now()
        week_ago = now - timedelta(days=7)

        db_ok = True
        try:
            connection.ensure_connection()
        except Exception:
            db_ok = False

        redis_ok = True
        try:
            import redis as redis_lib

            redis_lib.Redis.from_url(settings.REDIS_URL).ping()
        except Exception:
            redis_ok = False

        from apps.conversations.models import Conversation
        from apps.groups.models import GroupProfile

        return Response(
            {
                "total_accounts": User.objects.count(),
                "active_accounts": User.objects.filter(
                    status=User.Status.ACTIVE
                ).count(),
                "new_registrations": User.objects.filter(
                    created_at__gte=week_ago
                ).count(),
                "online_users": online_count(),
                "total_conversations": Conversation.objects.count(),
                "total_groups": GroupProfile.objects.count(),
                "pending_reports": UserReport.objects.filter(
                    status=UserReport.Status.OPEN
                ).count(),
                "suspended_accounts": User.objects.filter(
                    status=User.Status.SUSPENDED
                ).count(),
                "restricted_accounts": User.objects.filter(
                    status=User.Status.RESTRICTED
                ).count(),
                "service_health": {
                    "database": "ok" if db_ok else "error",
                    "redis": "ok" if redis_ok else "error",
                },
                "server_time": now.isoformat(),
            }
        )


# ---------------------------------------------------------------------------
# Account management
# ---------------------------------------------------------------------------


class AccountListView(APIView):
    permission_classes = [HasAdminPermission("accounts.view")]
    pagination_class = AdminPagination

    def get(self, request, version=None):
        q = (request.query_params.get("q") or "").strip()
        status_filter = request.query_params.get("status")
        queryset = User.objects.select_related("profile").order_by("-created_at")
        if status_filter in set(User.Status.values):
            queryset = queryset.filter(status=status_filter)
        if q:
            from django.db.models import Q

            conditions = Q(username__icontains=q) | Q(
                profile__display_name__icontains=q
            )
            if user_has_permission(request.user, "accounts.view_email"):
                conditions |= Q(email__icontains=q)
            queryset = queryset.filter(conditions).distinct()

        paginator = self.pagination_class()
        page = paginator.paginate_queryset(queryset, request, view=self)
        serializer = AdminUserSerializer(
            page, many=True, context={"request": request}
        )
        return paginator.get_paginated_response(serializer.data)


class AccountDetailView(APIView):
    permission_classes = [HasAdminPermission("accounts.view")]

    def get(self, request, version=None, account_id=None):
        user = self._get_user(account_id)
        serializer = AdminAccountDetailSerializer(
            user, context={"request": request}
        )
        return Response(serializer.data)

    @staticmethod
    def _get_user(account_id):
        try:
            return User.objects.select_related("profile").get(pk=account_id)
        except (User.DoesNotExist, ValueError):
            raise ValidationError({"detail": "Account not found."})


def _guard_target(request, target, action: str) -> None:
    """Prevent self-targeting and unprotected super-admin accounts."""
    if target.pk == request.user.pk:
        raise PermissionDenied("You cannot modify your own account.")
    if (
        target.admin_roles.filter(name="super_admin").exists()
        and not request.user.admin_roles.filter(name="super_admin").exists()
    ):
        raise PermissionDenied("Only super administrators can modify this account.")


class AccountStatusView(APIView):
    """suspend / activate / restrict."""

    permission_classes = [HasAdminPermission("accounts.manage")]
    action = None  # set via as_view(action=...)

    def post(self, request, version=None, account_id=None):
        action = self.action
        mapping = {
            "suspend": User.Status.SUSPENDED,
            "activate": User.Status.ACTIVE,
            "restrict": User.Status.RESTRICTED,
        }
        if action not in mapping:
            raise ValidationError({"detail": "Unknown action."})
        try:
            target = User.objects.get(pk=account_id)
        except (User.DoesNotExist, ValueError):
            raise ValidationError({"detail": "Account not found."})

        _guard_target(request, target, action)
        previous = target.status
        target.status = mapping[action]
        target.save(update_fields=["status", "updated_at"])

        if action == "suspend":
            # Force logout: drop every token and presence marker.
            Token.objects.filter(user=target).delete()
            presence_remove(target.pk)

        log_admin_action(
            request,
            f"account.{action}",
            target_type="user",
            target_id=target.pk,
            metadata={"from": previous, "to": target.status},
        )
        return Response(
            AdminUserSerializer(target, context={"request": request}).data
        )


class AccountVerifyView(APIView):
    permission_classes = [HasAdminPermission("accounts.verify")]

    def post(self, request, version=None, account_id=None):
        verified = request.data.get("verified")
        if not isinstance(verified, bool):
            raise ValidationError({"verified": ["Boolean required."]})
        try:
            target = User.objects.get(pk=account_id)
        except (User.DoesNotExist, ValueError):
            raise ValidationError({"detail": "Account not found."})
        target.is_email_verified = verified
        target.save(update_fields=["is_email_verified", "updated_at"])
        log_admin_action(
            request,
            "account.verify" if verified else "account.unverify",
            target_type="user",
            target_id=target.pk,
        )
        return Response(
            AdminUserSerializer(target, context={"request": request}).data
        )


# ---------------------------------------------------------------------------
# Reports + audit
# ---------------------------------------------------------------------------


class ReportListView(APIView):
    permission_classes = [HasAdminPermission("reports.view")]
    pagination_class = AdminPagination

    def get(self, request, version=None):
        queryset = UserReport.objects.select_related(
            "reporter", "reported"
        ).order_by("-created_at")
        status_filter = request.query_params.get("status")
        if status_filter in set(UserReport.Status.values):
            queryset = queryset.filter(status=status_filter)
        paginator = self.pagination_class()
        page = paginator.paginate_queryset(queryset, request, view=self)
        data = [
            {
                "id": str(r.pk),
                "reporter": {
                    "id": str(r.reporter_id),
                    "username": r.reporter.username,
                },
                "reported": {
                    "id": str(r.reported_id),
                    "username": r.reported.username,
                },
                "reason": r.reason,
                "details": r.details,
                "status": r.status,
                "created_at": r.created_at.isoformat(),
                "updated_at": r.updated_at.isoformat(),
            }
            for r in page
        ]
        return paginator.get_paginated_response(data)


class ReportActionView(APIView):
    permission_classes = [HasAdminPermission("reports.manage")]

    def post(self, request, version=None, report_id=None):
        serializer = ReportStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            report = UserReport.objects.get(pk=report_id)
        except (UserReport.DoesNotExist, ValueError):
            raise ValidationError({"detail": "Report not found."})
        report.status = serializer.validated_data["status"]
        report.save(update_fields=["status", "updated_at"])
        log_admin_action(
            request,
            "report.review",
            target_type="report",
            target_id=report.pk,
            metadata={"status": report.status},
        )
        return Response({"id": str(report.pk), "status": report.status})


class AuditLogListView(APIView):
    permission_classes = [HasAdminPermission("audit.view")]
    pagination_class = AdminPagination

    def get(self, request, version=None):
        queryset = AdminActivityLog.objects.all()
        action_filter = request.query_params.get("action")
        if action_filter:
            queryset = queryset.filter(action__icontains=action_filter)
        actor_filter = request.query_params.get("actor")
        if actor_filter:
            queryset = queryset.filter(actor_username__icontains=actor_filter)
        paginator = self.pagination_class()
        page = paginator.paginate_queryset(queryset, request, view=self)
        data = [
            {
                "id": str(log.pk),
                "actor": log.actor_username,
                "action": log.action,
                "target_type": log.target_type,
                "target_id": log.target_id,
                "metadata": log.metadata,
                "ip_address": log.ip_address,
                "created_at": log.created_at.isoformat(),
            }
            for log in page
        ]
        return paginator.get_paginated_response(data)

"""Admin authorization: permission classes + audit logging helpers."""

from django.contrib.auth import get_user_model

from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission

from .models import AdminActivityLog, AdminPermission, AdminRole

User = get_user_model()


def admin_roles_for(user):
    if not user.is_authenticated:
        return AdminRole.objects.none()
    return user.admin_roles.all()


def admin_permission_codenames(user) -> set[str]:
    if user.is_superuser:
        # Django superusers implicitly hold every admin permission.
        return set(
            AdminPermission.objects.values_list("codename", flat=True)
        ) | {"*"}
    return set(
        AdminRole.objects.filter(users=user)
        .values_list("permissions__codename", flat=True)
        .distinct()
    )


def user_has_permission(user, codename: str) -> bool:
    if not user.is_authenticated:
        return False
    if user.status != User.Status.ACTIVE:
        return False
    codes = admin_permission_codenames(user)
    return codename in codes or "*" in codes


class HasAdminPermission(BasePermission):
    """Require a specific admin permission codename.

    Used as `permission_classes = [HasAdminPermission("accounts.view")]`;
    DRF calls the entry (`permission()`), so instances are callable and
    return themselves.
    """

    message = "You do not have permission to perform this action."

    def __init__(self, codename: str):
        self.codename = codename

    def __call__(self) -> "HasAdminPermission":
        return self

    def has_permission(self, request, view) -> bool:
        return user_has_permission(request.user, self.codename)


def is_admin_user(user) -> bool:
    """Any role or superuser — used by the dedicated admin login."""
    if not user.is_authenticated:
        return False
    if user.is_superuser:
        return True
    return user.admin_roles.exists()


def log_admin_action(
    request,
    action: str,
    *,
    target_type: str = "",
    target_id: str = "",
    metadata: dict | None = None,
) -> AdminActivityLog:
    """Append an auditable record of a privileged action."""
    ip = request.META.get("REMOTE_ADDR") if request else None
    xff = request.META.get("HTTP_X_FORWARDED_FOR") if request else None
    if xff:
        ip = xff.split(",")[0].strip()
    actor = getattr(request, "user", None)
    return AdminActivityLog.objects.create(
        actor=actor if actor and actor.is_authenticated else None,
        actor_username=getattr(actor, "username", "") or "",
        action=action,
        target_type=target_type,
        target_id=str(target_id),
        metadata=metadata or {},
        ip_address=ip,
    )

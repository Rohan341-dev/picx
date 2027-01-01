from django.urls import path

from .views import (
    AccountDetailView,
    AccountListView,
    AccountStatusView,
    AccountVerifyView,
    AdminLoginView,
    AdminMeView,
    AuditLogListView,
    DashboardView,
    MfaSetupView,
    MfaVerifyView,
    ReportActionView,
    ReportListView,
)

app_name = "adminpanel"

urlpatterns = [
    path("auth/login/", AdminLoginView.as_view(), name="admin-login"),
    path("auth/mfa/setup/", MfaSetupView.as_view(), name="admin-mfa-setup"),
    path("auth/mfa/verify/", MfaVerifyView.as_view(), name="admin-mfa-verify"),
    path("auth/me/", AdminMeView.as_view(), name="admin-me"),
    path("dashboard/", DashboardView.as_view(), name="admin-dashboard"),
    path("accounts/", AccountListView.as_view(), name="admin-accounts"),
    path(
        "accounts/<uuid:account_id>/",
        AccountDetailView.as_view(),
        name="admin-account-detail",
    ),
    path(
        "accounts/<uuid:account_id>/suspend/",
        AccountStatusView.as_view(action="suspend"),
        name="admin-account-suspend",
    ),
    path(
        "accounts/<uuid:account_id>/activate/",
        AccountStatusView.as_view(action="activate"),
        name="admin-account-activate",
    ),
    path(
        "accounts/<uuid:account_id>/restrict/",
        AccountStatusView.as_view(action="restrict"),
        name="admin-account-restrict",
    ),
    path(
        "accounts/<uuid:account_id>/verify/",
        AccountVerifyView.as_view(),
        name="admin-account-verify",
    ),
    path("reports/", ReportListView.as_view(), name="admin-reports"),
    path(
        "reports/<uuid:report_id>/",
        ReportActionView.as_view(),
        name="admin-report-action",
    ),
    path("audit-logs/", AuditLogListView.as_view(), name="admin-audit-logs"),
]

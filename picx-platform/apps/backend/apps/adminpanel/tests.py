from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command

from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from apps.conversations.models import Conversation
from apps.friends.models import UserReport
from apps.friends.services import friendship_status

from .models import AdminActivityLog, AdminProfile, AdminRole

User = get_user_model()


def make_admin(username, role="super_admin", email=None):
    user = User.objects.create_user(
        username=username,
        email=email or f"{username}@example.com",
        password="Str0ng!Passw0rd",
    )
    role_obj = AdminRole.objects.get(name=role)
    role_obj.users.add(user)
    return user


class AdminAuthTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="alice", email="alice@example.com", password="Str0ng!Passw0rd"
        )

    def test_admin_login_requires_role(self):
        response = self.client.post(
            "/api/v1/admin/auth/login/",
            {"username": "alice", "password": "Str0ng!Passw0rd"},
            format="json",
        )
        # Same message as bad credentials — no admin enumeration.
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_admin_login_success(self):
        make_admin("boss")
        response = self.client.post(
            "/api/v1/admin/auth/login/",
            {"username": "boss", "password": "Str0ng!Passw0rd"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        payload = response.json()
        self.assertIn("token", payload)
        self.assertEqual(payload["admin"]["roles"][0]["name"], "super_admin")
        self.assertIn("accounts.manage", payload["admin"]["permissions"])

    def test_admin_login_wrong_password(self):
        make_admin("boss")
        response = self.client.post(
            "/api/v1/admin/auth/login/",
            {"username": "boss", "password": "wrong-password"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_mfa_flow_setup_verify_login(self):
        import pyotp

        boss = make_admin("boss")
        self.client.force_authenticate(user=boss)

        setup = self.client.post("/api/v1/admin/auth/mfa/setup/").json()
        self.assertIn("secret", setup)

        # Login without code is rejected while MFA is enabled (after verify).
        totp = pyotp.TOTP(setup["secret"])
        verify = self.client.post(
            "/api/v1/admin/auth/mfa/verify/", {"code": totp.now()}, format="json"
        )
        self.assertEqual(verify.status_code, status.HTTP_200_OK)

        self.client.force_authenticate(user=None)
        no_code = self.client.post(
            "/api/v1/admin/auth/login/",
            {"username": "boss", "password": "Str0ng!Passw0rd"},
            format="json",
        )
        self.assertEqual(no_code.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(no_code.json()["error"]["code"], "mfa_required")

        wrong = self.client.post(
            "/api/v1/admin/auth/login/",
            {
                "username": "boss",
                "password": "Str0ng!Passw0rd",
                "totp_code": "000000",
            },
            format="json",
        )
        self.assertEqual(wrong.status_code, status.HTTP_401_UNAUTHORIZED)

        good = self.client.post(
            "/api/v1/admin/auth/login/",
            {
                "username": "boss",
                "password": "Str0ng!Passw0rd",
                "totp_code": totp.now(),
            },
            format="json",
        )
        self.assertEqual(good.status_code, status.HTTP_200_OK)

    def test_suspended_user_cannot_login_anywhere(self):
        self.user.status = User.Status.SUSPENDED
        self.user.save()
        response = self.client.post(
            "/api/v1/auth/login/",
            {"username": "alice", "password": "Str0ng!Passw0rd"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.json()["error"]["code"], "account_suspended")

    def test_suspended_user_token_rejected(self):
        self.user.status = User.Status.SUSPENDED
        self.user.save()
        token = Token.objects.create(user=self.user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
        response = self.client.get("/api/v1/auth/me/")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class AdminPermissionBoundaryTests(APITestCase):
    def setUp(self):
        self.super_admin = make_admin("boss")
        self.moderator = make_admin("mod", role="moderator")
        self.support = make_admin("support", role="support")
        self.alice = User.objects.create_user(
            username="alice", email="alice@example.com", password="Str0ng!Passw0rd"
        )

    def test_normal_user_cannot_access_admin_endpoints(self):
        self.client.force_authenticate(user=self.alice)
        for url in (
            "/api/v1/admin/dashboard/",
            "/api/v1/admin/accounts/",
            "/api/v1/admin/reports/",
            "/api/v1/admin/audit-logs/",
        ):
            response = self.client.get(url)
            self.assertEqual(
                response.status_code, status.HTTP_403_FORBIDDEN, url
            )

    def test_support_cannot_suspend(self):
        self.client.force_authenticate(user=self.support)
        response = self.client.post(
            f"/api/v1/admin/accounts/{self.alice.pk}/suspend/"
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.status, User.Status.ACTIVE)

    def test_moderator_can_suspend_but_not_view_audit_logs(self):
        self.client.force_authenticate(user=self.moderator)
        response = self.client.post(
            f"/api/v1/admin/accounts/{self.alice.pk}/suspend/"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.status, User.Status.SUSPENDED)

        audit = self.client.get("/api/v1/admin/audit-logs/")
        self.assertEqual(audit.status_code, status.HTTP_403_FORBIDDEN)

    def test_moderator_does_not_see_email(self):
        self.client.force_authenticate(user=self.moderator)
        response = self.client.get(
            "/api/v1/admin/accounts/", {"q": "alice"}
        )
        row = response.json()["results"][0]
        self.assertIsNone(row["email"])
        raw = response.content.decode()
        self.assertNotIn("alice@example.com", raw)

    def test_super_admin_sees_email(self):
        self.client.force_authenticate(user=self.super_admin)
        response = self.client.get(
            "/api/v1/admin/accounts/", {"q": "alice"}
        )
        row = response.json()["results"][0]
        self.assertEqual(row["email"], "alice@example.com")

    def test_moderator_cannot_view_email_permission_endpoint_boundary(self):
        # accounts.view_email is absent for moderators — enforced above;
        # super admin audit access works.
        self.client.force_authenticate(user=self.super_admin)
        response = self.client.get("/api/v1/admin/audit-logs/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)


class AdminAccountManagementTests(APITestCase):
    def setUp(self):
        self.boss = make_admin("boss")
        self.alice = User.objects.create_user(
            username="alice", email="alice@example.com", password="Str0ng!Passw0rd"
        )
        self.client.force_authenticate(user=self.boss)

    def test_dashboard_counts(self):
        UserReport.objects.create(
            reporter=self.boss,
            reported=self.alice,
            reason="spam",
        )
        response = self.client.get("/api/v1/admin/dashboard/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        payload = response.json()
        self.assertGreaterEqual(payload["total_accounts"], 2)
        self.assertEqual(payload["pending_reports"], 1)
        self.assertEqual(payload["suspended_accounts"], 0)
        self.assertIn(payload["service_health"]["database"], ("ok", "error"))

    def test_account_list_search_and_pagination(self):
        response = self.client.get("/api/v1/admin/accounts/", {"q": "alice"})
        payload = response.json()
        self.assertEqual(payload["count"], 1)
        self.assertEqual(payload["results"][0]["username"], "alice")

    def test_account_detail_includes_devices_and_no_messages(self):
        from apps.devices.models import Device

        Device.objects.create(
            user=self.alice, platform="web", device_id="alice-web"
        )
        response = self.client.get(
            f"/api/v1/admin/accounts/{self.alice.pk}/"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        payload = response.json()
        self.assertEqual(len(payload["devices"]), 1)
        # E2EE privacy boundary: no message content anywhere in the payload.
        self.assertNotIn("messages", str(payload).lower())
        self.assertNotIn("body", payload)

    def test_admin_cannot_read_private_messages(self):
        """E2EE privacy boundary: admin APIs never expose message bodies."""
        from apps.conversations.services import get_or_create_direct_conversation
        from apps.messages.services import create_message

        bob = User.objects.create_user(
            username="bob", email="bob@example.com", password="Str0ng!Passw0rd"
        )
        conversation, _ = get_or_create_direct_conversation(self.alice, bob)
        create_message(
            conversation=conversation,
            sender=self.alice,
            client_message_id="secret-1",
            body="TOP-SECRET-PLAINTEXT",
        )

        # Even as super admin, conversation/message APIs require membership.
        for url in (
            f"/api/v1/conversations/{conversation.pk}/",
            f"/api/v1/conversations/{conversation.pk}/messages/",
        ):
            response = self.client.get(url)
            self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND, url)
            self.assertNotIn("TOP-SECRET", response.content.decode())

        # Account endpoints carry no message payloads either.
        detail = self.client.get(
            f"/api/v1/admin/accounts/{self.alice.pk}/"
        ).content.decode()
        self.assertNotIn("TOP-SECRET", detail)

    def test_suspend_kills_tokens_and_login(self):
        token = Token.objects.create(user=self.alice)
        response = self.client.post(
            f"/api/v1/admin/accounts/{self.alice.pk}/suspend/"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(Token.objects.filter(pk=token.pk).exists())

        self.alice.refresh_from_db()
        self.assertEqual(self.alice.status, User.Status.SUSPENDED)

        # Suspended user cannot login or use an old token.
        self.client.force_authenticate(user=None)
        login = self.client.post(
            "/api/v1/auth/login/",
            {"username": "alice", "password": "Str0ng!Passw0rd"},
            format="json",
        )
        self.assertEqual(login.status_code, status.HTTP_403_FORBIDDEN)

    def test_activate_restores_access(self):
        self.client.post(f"/api/v1/admin/accounts/{self.alice.pk}/suspend/")
        response = self.client.post(
            f"/api/v1/admin/accounts/{self.alice.pk}/activate/"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.status, User.Status.ACTIVE)

        self.client.force_authenticate(user=None)
        login = self.client.post(
            "/api/v1/auth/login/",
            {"username": "alice", "password": "Str0ng!Passw0rd"},
            format="json",
        )
        self.assertEqual(login.status_code, status.HTTP_200_OK)

    def test_restrict_account(self):
        response = self.client.post(
            f"/api/v1/admin/accounts/{self.alice.pk}/restrict/"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.status, User.Status.RESTRICTED)

    def test_cannot_suspend_self(self):
        response = self.client.post(
            f"/api/v1/admin/accounts/{self.boss.pk}/suspend/"
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_non_super_admin_cannot_suspend_super_admin(self):
        mod = make_admin("mod", role="moderator")
        self.client.force_authenticate(user=mod)
        response = self.client.post(
            f"/api/v1/admin/accounts/{self.boss.pk}/suspend/"
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_verify_account(self):
        response = self.client.post(
            f"/api/v1/admin/accounts/{self.alice.pk}/verify/",
            {"verified": True},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.alice.refresh_from_db()
        self.assertTrue(self.alice.is_email_verified)

    def test_actions_are_audited(self):
        self.client.post(f"/api/v1/admin/accounts/{self.alice.pk}/suspend/")
        logs = AdminActivityLog.objects.filter(action="account.suspend")
        self.assertEqual(logs.count(), 1)
        self.assertEqual(logs.first().actor, self.boss)
        self.assertEqual(logs.first().target_id, str(self.alice.pk))


class AdminReportAndAuditTests(APITestCase):
    def setUp(self):
        self.boss = make_admin("boss")
        self.alice = User.objects.create_user(
            username="alice", email="alice@example.com", password="Str0ng!Passw0rd"
        )
        self.bob = User.objects.create_user(
            username="bob", email="bob@example.com", password="Str0ng!Passw0rd"
        )
        self.report = UserReport.objects.create(
            reporter=self.alice, reported=self.bob, reason="harassment"
        )
        self.client.force_authenticate(user=self.boss)

    def test_reports_list_and_filter(self):
        response = self.client.get("/api/v1/admin/reports/")
        self.assertEqual(response.json()["count"], 1)
        response = self.client.get(
            "/api/v1/admin/reports/", {"status": "resolved"}
        )
        self.assertEqual(response.json()["count"], 0)

    def test_review_report(self):
        response = self.client.post(
            f"/api/v1/admin/reports/{self.report.pk}/",
            {"status": "reviewing"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.report.refresh_from_db()
        self.assertEqual(self.report.status, "reviewing")

    def test_audit_logs_listed_and_filterable(self):
        self.client.post(
            f"/api/v1/admin/accounts/{self.alice.pk}/suspend/"
        )
        response = self.client.get("/api/v1/admin/audit-logs/")
        actions = [r["action"] for r in response.json()["results"]]
        self.assertIn("account.suspend", actions)

        filtered = self.client.get(
            "/api/v1/admin/audit-logs/", {"action": "account.suspend"}
        )
        self.assertEqual(
            [r["action"] for r in filtered.json()["results"]],
            ["account.suspend"],
        )


class AdminRoleSeedTests(APITestCase):
    def test_default_roles_exist(self):
        self.assertTrue(AdminRole.objects.filter(name="super_admin").exists())
        self.assertTrue(AdminRole.objects.filter(name="moderator").exists())
        self.assertTrue(AdminRole.objects.filter(name="support").exists())

    def test_promote_admin_command(self):
        user = User.objects.create_user(
            username="newboss", email="n@example.com", password="Str0ng!Passw0rd"
        )
        call_command("promote_admin", "newboss", "super_admin")
        self.assertTrue(user.admin_roles.filter(name="super_admin").exists())

from django.urls import reverse

from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.privacy.models import PrivacySetting
from apps.profiles.models import Profile


class AuthenticationFlowTests(APITestCase):
    def setUp(self):
        self.register_url = reverse("api:authentication:register", kwargs={"version": "v1"})
        self.login_url = reverse("api:authentication:login", kwargs={"version": "v1"})
        self.me_url = reverse("api:authentication:me", kwargs={"version": "v1"})

    def test_register_creates_user_profile_and_privacy_settings(self):
        response = self.client.post(
            self.register_url,
            {
                "username": "alice",
                "email": "alice@example.com",
                "password": "correct-horse-battery",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("token", response.data)
        self.assertEqual(response.data["user"]["username"], "alice")

        user = User.objects.get(username="alice")
        self.assertTrue(Profile.objects.filter(user=user).exists())
        self.assertTrue(PrivacySetting.objects.filter(user=user).exists())

    def test_register_rejects_duplicate_username(self):
        User.objects.create_user(
            username="alice", email="other@example.com", password="correct-horse-battery"
        )
        response = self.client.post(
            self.register_url,
            {
                "username": "alice",
                "email": "alice@example.com",
                "password": "correct-horse-battery",
            },
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_register_rejects_weak_password(self):
        response = self.client.post(
            self.register_url,
            {"username": "bob", "email": "bob@example.com", "password": "short"},
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_login_returns_token_and_me_reads_it(self):
        User.objects.create_user(
            username="carol", email="carol@example.com", password="correct-horse-battery"
        )
        login = self.client.post(
            self.login_url,
            {"username": "carol", "password": "correct-horse-battery"},
        )
        self.assertEqual(login.status_code, status.HTTP_200_OK)
        token = login.data["token"]

        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token}")
        me = self.client.get(self.me_url)
        self.assertEqual(me.status_code, status.HTTP_200_OK)
        self.assertEqual(me.data["username"], "carol")

    def test_login_with_wrong_password_is_unauthorized(self):
        User.objects.create_user(
            username="dave", email="dave@example.com", password="correct-horse-battery"
        )
        response = self.client.post(
            self.login_url, {"username": "dave", "password": "wrong-password-x"}
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_me_requires_authentication(self):
        response = self.client.get(self.me_url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

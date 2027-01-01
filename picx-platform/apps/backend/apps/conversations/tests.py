from django.contrib.auth import get_user_model

from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from .models import Conversation, ConversationParticipant
from .services import get_or_create_direct_conversation

User = get_user_model()


class DirectConversationTests(APITestCase):
    def setUp(self):
        self.alice = User.objects.create_user(
            username="alice", email="alice@example.com", password="Str0ng!Passw0rd"
        )
        self.bob = User.objects.create_user(
            username="bob", email="bob@example.com", password="Str0ng!Passw0rd"
        )
        self.carol = User.objects.create_user(
            username="carol", email="carol@example.com", password="Str0ng!Passw0rd"
        )
        self.client.force_authenticate(user=self.alice)

    def test_create_direct_conversation(self):
        response = self.client.post(
            "/api/v1/conversations/",
            {"conversation_type": "direct", "username": "bob"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        payload = response.json()
        self.assertEqual(payload["conversation_type"], "direct")
        usernames = {p["username"] for p in payload["participants"]}
        self.assertEqual(usernames, {"alice", "bob"})
        self.assertTrue(
            Conversation.objects.filter(pk=payload["id"]).exists()
        )

    def test_create_same_direct_twice_returns_same_conversation(self):
        first = self.client.post(
            "/api/v1/conversations/",
            {"username": "bob"},
            format="json",
        )
        second = self.client.post(
            "/api/v1/conversations/",
            {"username": "bob"},
            format="json",
        )
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(first.json()["id"], second.json()["id"])
        self.assertEqual(
            Conversation.objects.filter(conversation_type="direct").count(), 1
        )

    def test_concurrent_get_or_create_does_not_duplicate(self):
        c1, created1 = get_or_create_direct_conversation(self.alice, self.bob)
        c2, created2 = get_or_create_direct_conversation(self.bob, self.alice)
        self.assertTrue(created1)
        self.assertFalse(created2)
        self.assertEqual(c1.pk, c2.pk)

    def test_cannot_start_direct_with_self(self):
        response = self.client.post(
            "/api/v1/conversations/", {"username": "alice"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_unknown_username_rejected(self):
        response = self.client.post(
            "/api/v1/conversations/", {"username": "ghost"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_group_conversation_rejected_for_now(self):
        response = self.client.post(
            "/api/v1/conversations/",
            {"conversation_type": "group", "username": "bob"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_list_only_shows_own_conversations(self):
        self.client.post(
            "/api/v1/conversations/", {"username": "bob"}, format="json"
        )
        get_or_create_direct_conversation(self.bob, self.carol)

        response = self.client.get("/api/v1/conversations/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        results = response.json() if isinstance(response.json(), list) else response.json().get("results", [])
        self.assertEqual(len(results), 1)
        usernames = {p["username"] for p in results[0]["participants"]}
        self.assertEqual(usernames, {"alice", "bob"})

    def test_detail_non_member_is_404(self):
        _, _ = get_or_create_direct_conversation(self.alice, self.bob)
        conversation = Conversation.objects.get()
        self.client.force_authenticate(user=self.carol)
        response = self.client.get(f"/api/v1/conversations/{conversation.pk}/")
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_participant_membership_rows_created(self):
        self.client.post(
            "/api/v1/conversations/", {"username": "bob"}, format="json"
        )
        conversation = Conversation.objects.get()
        self.assertEqual(
            ConversationParticipant.objects.filter(
                conversation=conversation
            ).count(),
            2,
        )

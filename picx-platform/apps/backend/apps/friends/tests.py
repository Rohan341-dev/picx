import uuid

from django.contrib.auth import get_user_model

from rest_framework import status
from rest_framework.test import APITestCase

from apps.privacy.models import BlockedUser

from .models import FriendRequest, Friendship, UserReport
from .services import are_friends, friendship_status

User = get_user_model()


class UserDiscoveryTests(APITestCase):
    def setUp(self):
        self.alice = User.objects.create_user(
            username="alice", email="alice@example.com", password="Str0ng!Passw0rd"
        )
        self.bob = User.objects.create_user(
            username="bobby", email="bobby@example.com", password="Str0ng!Passw0rd"
        )
        self.carol = User.objects.create_user(
            username="carol", email="carol@example.com", password="Str0ng!Passw0rd"
        )
        self.carol.profile.display_name = "Carol Smith"
        self.carol.profile.save()
        self.client.force_authenticate(user=self.alice)

    def test_exact_username_match(self):
        response = self.client.get("/api/v1/users/search/", {"q": "bobby"})
        results = response.json()["results"]
        self.assertEqual([r["username"] for r in results], ["bobby"])

    def test_display_name_match(self):
        response = self.client.get("/api/v1/users/search/", {"q": "Carol Smith"})
        results = response.json()["results"]
        self.assertIn("carol", [r["username"] for r in results])

    def test_username_suggestions(self):
        response = self.client.get("/api/v1/users/search/", {"q": "bob"})
        results = response.json()["results"]
        self.assertIn("bobby", [r["username"] for r in results])

    def test_search_strips_at_prefix(self):
        response = self.client.get("/api/v1/users/search/", {"q": "@bob"})
        results = response.json()["results"]
        self.assertIn("bobby", [r["username"] for r in results])
        response = self.client.get("/api/v1/users/search/", {"q": " @bob "})
        self.assertIn("bobby", [r["username"] for r in response.json()["results"]])

    def test_search_never_exposes_email(self):
        response = self.client.get("/api/v1/users/search/", {"q": "bob"})
        for row in response.json()["results"]:
            self.assertNotIn("email", row)
        raw = response.content.decode()
        self.assertNotIn("bobby@example.com", raw)

    def test_search_excludes_self(self):
        response = self.client.get("/api/v1/users/search/", {"q": "alice"})
        self.assertEqual(response.json()["results"], [])

    def test_search_excludes_blocked_either_direction(self):
        BlockedUser.objects.create(blocker=self.bob, blocked=self.alice)
        response = self.client.get("/api/v1/users/search/", {"q": "bob"})
        self.assertEqual(response.json()["results"], [])

        BlockedUser.objects.all().delete()
        BlockedUser.objects.create(blocker=self.alice, blocked=self.carol)
        response = self.client.get("/api/v1/users/search/", {"q": "carol"})
        self.assertEqual(response.json()["results"], [])

    def test_search_excludes_suspended(self):
        self.carol.status = User.Status.SUSPENDED
        self.carol.save()
        response = self.client.get("/api/v1/users/search/", {"q": "carol"})
        self.assertEqual(response.json()["results"], [])

    def test_search_empty_query(self):
        response = self.client.get("/api/v1/users/search/", {"q": ""})
        self.assertEqual(response.json()["results"], [])


class FriendRequestTests(APITestCase):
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

    def test_request_creation(self):
        response = self.client.post(
            "/api/v1/friends/requests/", {"username": "bob"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.json()["status"], "pending")
        self.assertEqual(
            FriendRequest.objects.filter(
                sender=self.alice, recipient=self.bob, status="pending"
            ).count(),
            1,
        )

    def test_duplicate_request_prevented(self):
        self.client.post(
            "/api/v1/friends/requests/", {"username": "bob"}, format="json"
        )
        response = self.client.post(
            "/api/v1/friends/requests/", {"username": "bob"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(FriendRequest.objects.count(), 1)

    def test_reverse_pending_request_prevented(self):
        self.client.post(
            "/api/v1/friends/requests/", {"username": "bob"}, format="json"
        )
        self.client.force_authenticate(user=self.bob)
        response = self.client.post(
            "/api/v1/friends/requests/", {"username": "alice"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_self_request_prevented(self):
        response = self.client.post(
            "/api/v1/friends/requests/", {"username": "alice"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_blocked_cannot_send_request(self):
        BlockedUser.objects.create(blocker=self.bob, blocked=self.alice)
        response = self.client.post(
            "/api/v1/friends/requests/", {"username": "bob"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_restricted_account_cannot_send_request(self):
        self.alice.status = User.Status.RESTRICTED
        self.alice.save()
        response = self.client.post(
            "/api/v1/friends/requests/", {"username": "bob"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_accept_creates_symmetric_friendship(self):
        created = self.client.post(
            "/api/v1/friends/requests/", {"username": "bob"}, format="json"
        )
        request_id = created.json()["id"]

        self.client.force_authenticate(user=self.bob)
        response = self.client.post(
            f"/api/v1/friends/requests/{request_id}/accept/"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["status"], "accepted")
        self.assertTrue(are_friends(self.alice, self.bob))
        # Canonical order regardless of who accepted.
        low, high = Friendship.canonical_pair(self.alice.pk, self.bob.pk)
        self.assertTrue(
            Friendship.objects.filter(user_a_id=low, user_b_id=high).exists()
        )

    def test_only_recipient_can_accept(self):
        created = self.client.post(
            "/api/v1/friends/requests/", {"username": "bob"}, format="json"
        )
        request_id = created.json()["id"]
        # alice (sender) tries to accept her own request
        response = self.client.post(
            f"/api/v1/friends/requests/{request_id}/accept/"
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(are_friends(self.alice, self.bob))

    def test_reject_leaves_no_friendship(self):
        created = self.client.post(
            "/api/v1/friends/requests/", {"username": "bob"}, format="json"
        )
        request_id = created.json()["id"]
        self.client.force_authenticate(user=self.bob)
        response = self.client.post(
            f"/api/v1/friends/requests/{request_id}/reject/"
        )
        self.assertEqual(response.json()["status"], "rejected")
        self.assertFalse(are_friends(self.alice, self.bob))

    def test_cancel_by_sender(self):
        created = self.client.post(
            "/api/v1/friends/requests/", {"username": "bob"}, format="json"
        )
        request_id = created.json()["id"]
        response = self.client.delete(f"/api/v1/friends/requests/{request_id}/")
        self.assertEqual(response.json()["status"], "cancelled")

        # Recipient can no longer accept a cancelled request.
        self.client.force_authenticate(user=self.bob)
        response = self.client.post(
            f"/api/v1/friends/requests/{request_id}/accept/"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_received_and_sent_lists(self):
        self.client.post(
            "/api/v1/friends/requests/", {"username": "bob"}, format="json"
        )
        self.client.force_authenticate(user=self.bob)
        received = self.client.get("/api/v1/friends/requests/received/").json()
        sent = self.client.get("/api/v1/friends/requests/sent/").json()
        self.assertEqual(len(received["results"]), 1)
        self.assertEqual(received["results"][0]["sender"]["username"], "alice")
        self.assertEqual(len(sent["results"]), 0)

    def test_double_accept_is_safe(self):
        created = self.client.post(
            "/api/v1/friends/requests/", {"username": "bob"}, format="json"
        )
        request_id = created.json()["id"]
        self.client.force_authenticate(user=self.bob)
        self.client.post(f"/api/v1/friends/requests/{request_id}/accept/")
        response = self.client.post(
            f"/api/v1/friends/requests/{request_id}/accept/"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Friendship.objects.count(), 1)


class FriendsListAndRemovalTests(APITestCase):
    def setUp(self):
        self.alice = User.objects.create_user(
            username="alice", email="alice@example.com", password="Str0ng!Passw0rd"
        )
        self.bob = User.objects.create_user(
            username="bob", email="bob@example.com", password="Str0ng!Passw0rd"
        )
        low, high = Friendship.canonical_pair(self.alice.pk, self.bob.pk)
        Friendship.objects.create(user_a_id=low, user_b_id=high)
        self.client.force_authenticate(user=self.alice)

    def test_friends_list(self):
        response = self.client.get("/api/v1/friends/")
        results = response.json()["results"]
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["user"]["username"], "bob")

    def test_remove_friend_either_side(self):
        response = self.client.delete(f"/api/v1/friends/{self.bob.pk}/")
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(are_friends(self.alice, self.bob))
        # Bob's view is gone too (symmetric).
        self.assertFalse(are_friends(self.bob, self.alice))


class BlockingTests(APITestCase):
    def setUp(self):
        self.alice = User.objects.create_user(
            username="alice", email="alice@example.com", password="Str0ng!Passw0rd"
        )
        self.bob = User.objects.create_user(
            username="bob", email="bob@example.com", password="Str0ng!Passw0rd"
        )
        self.client.force_authenticate(user=self.alice)

    def test_block_user(self):
        response = self.client.post(
            "/api/v1/blocks/", {"username": "bob"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(
            BlockedUser.objects.filter(blocker=self.alice, blocked=self.bob).exists()
        )

    def test_block_dissolves_friendship_and_requests(self):
        # Friends + a pending request between alice and bob.
        low, high = Friendship.canonical_pair(self.alice.pk, self.bob.pk)
        Friendship.objects.create(user_a_id=low, user_b_id=high)
        pending = FriendRequest.objects.create(
            sender=self.bob, recipient=self.alice
        )

        self.client.post("/api/v1/blocks/", {"username": "bob"}, format="json")
        self.assertFalse(are_friends(self.alice, self.bob))
        pending.refresh_from_db()
        self.assertEqual(pending.status, FriendRequest.Status.CANCELLED)

    def test_double_block_prevented(self):
        self.client.post("/api/v1/blocks/", {"username": "bob"}, format="json")
        response = self.client.post(
            "/api/v1/blocks/", {"username": "bob"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_unblock(self):
        self.client.post("/api/v1/blocks/", {"username": "bob"}, format="json")
        response = self.client.delete(f"/api/v1/blocks/{self.bob.pk}/")
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(
            BlockedUser.objects.filter(blocker=self.alice).exists()
        )

    def test_block_list(self):
        self.client.post("/api/v1/blocks/", {"username": "bob"}, format="json")
        results = self.client.get("/api/v1/blocks/").json()["results"]
        self.assertEqual([r["username"] for r in results], ["bob"])


class AddChatFlowTests(APITestCase):
    """§18: chat becomes available only after friendship; reuse, no dupes."""

    def setUp(self):
        self.alice = User.objects.create_user(
            username="alice", email="alice@example.com", password="Str0ng!Passw0rd"
        )
        self.bob = User.objects.create_user(
            username="bob", email="bob@example.com", password="Str0ng!Passw0rd"
        )
        self.client.force_authenticate(user=self.alice)

    def _make_friends(self):
        low, high = Friendship.canonical_pair(self.alice.pk, self.bob.pk)
        Friendship.objects.create(user_a_id=low, user_b_id=high)

    def test_chat_blocked_before_friendship(self):
        response = self.client.post(
            "/api/v1/conversations/", {"username": "bob"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_add_chat_after_friendship(self):
        self._make_friends()
        response = self.client.post(
            "/api/v1/conversations/", {"username": "bob"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_existing_conversation_reused_not_duplicated(self):
        self._make_friends()
        first = self.client.post(
            "/api/v1/conversations/", {"username": "bob"}, format="json"
        )
        second = self.client.post(
            "/api/v1/conversations/", {"username": "bob"}, format="json"
        )
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(first.json()["id"], second.json()["id"])
        self.assertEqual(Conversation_count(), 1)

    def test_blocked_user_cannot_open_chat(self):
        self._make_friends()
        self.client.post(
            "/api/v1/conversations/", {"username": "bob"}, format="json"
        )
        # bob blocks alice — alice can no longer (re)open the chat.
        self.client.force_authenticate(user=self.bob)
        self.client.post("/api/v1/blocks/", {"username": "alice"}, format="json")
        self.client.force_authenticate(user=self.alice)
        response = self.client.post(
            "/api/v1/conversations/", {"username": "bob"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


def Conversation_count() -> int:
    from apps.conversations.models import Conversation

    return Conversation.objects.count()


class ReportTests(APITestCase):
    def setUp(self):
        self.alice = User.objects.create_user(
            username="alice", email="alice@example.com", password="Str0ng!Passw0rd"
        )
        self.bob = User.objects.create_user(
            username="bob", email="bob@example.com", password="Str0ng!Passw0rd"
        )
        self.client.force_authenticate(user=self.alice)

    def test_file_report(self):
        response = self.client.post(
            "/api/v1/reports/",
            {"username": "bob", "reason": "spam", "details": "bot links"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.json()["status"], "open")
        self.assertEqual(UserReport.objects.count(), 1)

    def test_cannot_report_self(self):
        response = self.client.post(
            "/api/v1/reports/", {"username": "alice", "reason": "spam"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

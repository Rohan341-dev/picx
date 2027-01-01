import uuid
from unittest.mock import AsyncMock, patch

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from channels.testing import WebsocketCommunicator
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.conversations.models import Conversation
from apps.conversations.services import get_or_create_direct_conversation

from .models import Message

User = get_user_model()


class MessageRestTests(APITestCase):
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
        self.conversation, _ = get_or_create_direct_conversation(
            self.alice, self.bob
        )
        self.url = f"/api/v1/conversations/{self.conversation.pk}/messages/"
        self.client.force_authenticate(user=self.alice)

    def _post(self, body="hello", client_message_id=None, **extra):
        payload = {
            "client_message_id": client_message_id or str(uuid.uuid4()),
            "body": body,
            **extra,
        }
        return self.client.post(self.url, payload, format="json")

    def test_post_message_persists_and_broadcasts_after_save(self):
        with patch("apps.messages.views.get_channel_layer") as layer_factory:
            layer = layer_factory.return_value
            layer.group_send = AsyncMock()

            # Persist-before-broadcast: assert the row exists at broadcast time.
            def _assert_persisted_then_broadcast(*args, **kwargs):
                self.assertTrue(Message.objects.filter(pk=message_id).exists())
                return async_to_sync(_async_noop)()

            async def _async_noop():
                return None

            response = self._post("persist before broadcast")
            message_id = response.json()["id"]
            layer.group_send = AsyncMock(side_effect=_assert_persisted_then_broadcast)

            # Re-run broadcast path with the assertion wired in:
            from .services import create_message, message_event

            with patch("apps.messages.views.get_channel_layer") as second_factory:
                second_layer = second_factory.return_value
                second_layer.group_send = AsyncMock(
                    side_effect=_assert_persisted_then_broadcast
                )
                create_message(
                    conversation=self.conversation,
                    sender=self.alice,
                    client_message_id=str(uuid.uuid4()),
                    body="again",
                )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(Message.objects.filter(pk=message_id).exists())
        layer.group_send.assert_awaited_once()
        group_name, event = layer.group_send.await_args.args
        self.assertEqual(group_name, f"conversation.{self.conversation.pk}")
        self.assertEqual(event["type"], "chat.message")
        self.assertEqual(event["message"]["id"], message_id)
        second_layer.group_send.assert_awaited_once()

    def test_duplicate_client_message_id_is_idempotent(self):
        first = self._post("only once", client_message_id="dup-1")
        second = self._post("only once", client_message_id="dup-1")
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(first.json()["id"], second.json()["id"])
        self.assertEqual(
            Message.objects.filter(client_message_id="dup-1").count(), 1
        )

    def test_duplicate_id_in_other_conversation_rejected(self):
        other, _ = get_or_create_direct_conversation(self.alice, self.carol)
        self._post("first", client_message_id="shared-id")
        response = self.client.post(
            f"/api/v1/conversations/{other.pk}/messages/",
            {"client_message_id": "shared-id", "body": "second"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_non_member_cannot_post(self):
        self.client.force_authenticate(user=self.carol)
        response = self._post("intruder")
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(Message.objects.count(), 0)

    def test_non_member_cannot_read_history(self):
        self.client.force_authenticate(user=self.carol)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_empty_body_rejected(self):
        response = self._post("")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_sender_device_must_belong_to_sender(self):
        from apps.devices.models import Device

        foreign = Device.objects.create(
            user=self.bob, platform="web", device_id="bob-web"
        )
        response = self._post("hi", sender_device=str(foreign.id))
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_history_before_cursor(self):
        older = self._post("older", client_message_id="h-1")
        newer = self._post("newer", client_message_id="h-2")

        response = self.client.get(self.url, {"before": newer.json()["id"]})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        ids = [m["id"] for m in response.json()["results"]]
        self.assertEqual(ids, [older.json()["id"]])

    def test_history_returns_oldest_first(self):
        a = self._post("a", client_message_id="o-1")
        b = self._post("b", client_message_id="o-2")
        response = self.client.get(self.url)
        ids = [m["id"] for m in response.json()["results"]]
        self.assertEqual(ids, [a.json()["id"], b.json()["id"]])


@override_settings(
    CHANNEL_LAYERS={"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}
)
class ConversationWebSocketTests(TestCase):
    """End-to-end socket tests: auth, membership, persist-then-broadcast."""

    def setUp(self):
        from asgiref.sync import sync_to_async

        self.alice = User.objects.create_user(
            username="alice", email="alice@example.com", password="Str0ng!Passw0rd"
        )
        self.bob = User.objects.create_user(
            username="bob", email="bob@example.com", password="Str0ng!Passw0rd"
        )
        self.carol = User.objects.create_user(
            username="carol", email="carol@example.com", password="Str0ng!Passw0rd"
        )
        self.conversation, _ = get_or_create_direct_conversation(
            self.alice, self.bob
        )
        self.client = APIClient()
        self.client.force_authenticate(user=self.alice)
        from rest_framework.authtoken.models import Token

        self.alice_token = Token.objects.create(user=self.alice).key
        self.bob_token = Token.objects.create(user=self.bob).key
        self.carol_token = Token.objects.create(user=self.carol).key

    def _communicator(self, token, conversation_id=None):
        from picx_backend.asgi import application

        cid = conversation_id or self.conversation.pk
        return WebsocketCommunicator(
            application,
            f"/ws/v1/conversations/{cid}/?token={token}",
            headers=[(b"origin", b"http://localhost:3000")],
        )

    def test_member_receives_welcome(self):
        communicator = self._communicator(self.alice_token)

        async def run():
            connected, _ = await communicator.connect()
            self.assertTrue(connected)
            welcome = await communicator.receive_json_from()
            self.assertEqual(welcome["type"], "chat.welcome")
            self.assertEqual(welcome["conversation_id"], str(self.conversation.pk))
            await communicator.disconnect()

        async_to_sync(run)()

    def test_missing_or_bad_token_rejected(self):
        for token in ("", "not-a-real-token"):
            communicator = self._communicator(token)

            async def run(c=communicator):
                connected, close_code = await c.connect()
                self.assertFalse(connected)
                self.assertEqual(close_code, 4401)
                await c.disconnect()

            async_to_sync(run)()

    def test_non_member_rejected(self):
        communicator = self._communicator(self.carol_token)

        async def run():
            connected, close_code = await communicator.connect()
            self.assertFalse(connected)
            self.assertEqual(close_code, 4403)
            await communicator.disconnect()

        async_to_sync(run)()

    def test_send_message_persists_and_reaches_other_member(self):
        alice_ws = self._communicator(self.alice_token)
        bob_ws = self._communicator(self.bob_token)
        client_message_id = str(uuid.uuid4())

        async def run():
            connected_a, _ = await alice_ws.connect()
            connected_b, _ = await bob_ws.connect()
            self.assertTrue(connected_a and connected_b)
            await alice_ws.receive_json_from()  # alice welcome
            await bob_ws.receive_json_from()  # bob welcome

            await alice_ws.send_json_to(
                {
                    "type": "message.new",
                    "client_message_id": client_message_id,
                    "body": "secret ciphertext blob",
                    "content_type": "application/vnd.picx.ciphertext",
                }
            )

            alice_event = await alice_ws.receive_json_from()
            bob_event = await bob_ws.receive_json_from()
            for event in (alice_event, bob_event):
                self.assertEqual(event["type"], "chat.message")
                self.assertEqual(
                    event["message"]["body"], "secret ciphertext blob"
                )
                self.assertEqual(
                    event["message"]["content_type"],
                    "application/vnd.picx.ciphertext",
                )
                self.assertEqual(
                    event["message"]["sender"], str(self.alice.id)
                )

            await alice_ws.disconnect()
            await bob_ws.disconnect()

        async_to_sync(run)()

        message = Message.objects.get(client_message_id=client_message_id)
        self.assertEqual(message.conversation_id, self.conversation.pk)
        self.assertEqual(message.sender_id, self.alice.id)

    def test_duplicate_over_socket_does_not_rebroadcast(self):
        alice_ws = self._communicator(self.alice_token)
        bob_ws = self._communicator(self.bob_token)
        client_message_id = str(uuid.uuid4())

        async def run():
            await alice_ws.connect()
            await bob_ws.connect()
            await alice_ws.receive_json_from()
            await bob_ws.receive_json_from()

            frame = {
                "type": "message.new",
                "client_message_id": client_message_id,
                "body": "once",
            }
            await alice_ws.send_json_to(frame)
            await alice_ws.receive_json_from()  # broadcast of first
            await bob_ws.receive_json_from()  # bob receives first

            await alice_ws.send_json_to(frame)
            dup = await alice_ws.receive_json_from()
            self.assertEqual(dup["type"], "chat.message.duplicate")
            # bob must NOT get a second chat.message
            import asyncio

            try:
                unexpected = await asyncio.wait_for(
                    bob_ws.receive_json_from(), timeout=0.5
                )
                self.fail(f"bob received unexpected frame: {unexpected}")
            except asyncio.TimeoutError:
                pass

            await alice_ws.disconnect()
            await bob_ws.disconnect()

        async_to_sync(run)()
        self.assertEqual(
            Message.objects.filter(client_message_id=client_message_id).count(), 1
        )

    def test_typing_reaches_other_participant_only(self):
        alice_ws = self._communicator(self.alice_token)
        bob_ws = self._communicator(self.bob_token)

        async def run():
            await alice_ws.connect()
            await bob_ws.connect()
            await alice_ws.receive_json_from()
            await bob_ws.receive_json_from()

            await alice_ws.send_json_to({"type": "typing.start"})
            typing = await bob_ws.receive_json_from()
            self.assertEqual(typing["type"], "chat.typing")
            self.assertEqual(typing["state"], "start")
            self.assertEqual(typing["user_id"], str(self.alice.id))

            await alice_ws.disconnect()
            await bob_ws.disconnect()

        async_to_sync(run)()

    def test_read_receipt_updates_participant_and_broadcasts(self):
        from apps.conversations.models import ConversationParticipant

        alice_ws = self._communicator(self.alice_token)
        bob_ws = self._communicator(self.bob_token)
        read_at = "2027-01-01T12:00:00+00:00"

        async def run():
            await alice_ws.connect()
            await bob_ws.connect()
            await alice_ws.receive_json_from()
            await bob_ws.receive_json_from()

            await alice_ws.send_json_to(
                {"type": "receipt.update", "last_read_at": read_at}
            )
            event = await bob_ws.receive_json_from()
            self.assertEqual(event["type"], "chat.receipt")
            self.assertEqual(event["user_id"], str(self.alice.id))

            await alice_ws.disconnect()
            await bob_ws.disconnect()

        async_to_sync(run)()

        participant = ConversationParticipant.objects.get(
            conversation=self.conversation, user=self.alice
        )
        self.assertIsNotNone(participant.last_read_at)

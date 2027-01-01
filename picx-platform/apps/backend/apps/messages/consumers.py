"""Real-time conversation WebSocket: messages, typing, read receipts.

Auth: `?token=<auth-token>` query parameter (same DRF tokens as REST).
Membership: only active conversation participants may connect.

Persist-before-broadcast: incoming `message.new` frames are written to the
database first (shared services.create_message); the group broadcast only
fires after a successful save. `message.new` never trusts client-supplied
sender fields.
"""

import uuid
from datetime import datetime, timezone as dt_timezone

from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.db import database_sync_to_async
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.exceptions import ValidationError as DrfValidationError

from apps.conversations.models import ConversationParticipant

from picx_backend.presence import remove as presence_remove
from picx_backend.presence import touch as presence_touch

from .services import create_message, message_event
from .views import conversation_group_name


class ConversationConsumer(AsyncJsonWebsocketConsumer):

    async def connect(self):
        self.conversation_id = str(self.scope["url_route"]["kwargs"]["conversation_id"])
        try:
            uuid.UUID(self.conversation_id)
        except ValueError:
            await self.close(code=4400)
            return

        user = await self._authenticate()
        if user is None:
            await self.close(code=4401)
            return

        is_member = await database_sync_to_async(
            ConversationParticipant.objects.filter(
                conversation_id=self.conversation_id,
                user=user,
                left_at__isnull=True,
            ).exists
        )()
        if not is_member:
            await self.close(code=4403)
            return

        self.user = user
        self.group_name = conversation_group_name(self.conversation_id)
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await database_sync_to_async(presence_touch)(user.pk)
        await self.accept()
        await self.send_json(
            {
                "type": "chat.welcome",
                "conversation_id": self.conversation_id,
                "user_id": str(user.id),
            }
        )

    async def _authenticate(self):
        from urllib.parse import parse_qs

        query = parse_qs(self.scope.get("query_string", b"").decode())
        token_keys = query.get("token") or []
        if not token_keys:
            return None
        try:
            token = await Token.objects.select_related("user").aget(
                key=token_keys[0]
            )
        except Token.DoesNotExist:
            return None
        if token.user.status != "active":
            return None
        return token.user

    async def receive_json(self, content, **kwargs):
        await database_sync_to_async(presence_touch)(self.user.pk)
        message_type = content.get("type")

        if message_type == "message.new":
            await self._handle_new_message(content)
        elif message_type in ("typing.start", "typing.stop"):
            await self.channel_layer.group_send(
                self.group_name,
                {
                    "type": "chat.typing",
                    "conversation_id": self.conversation_id,
                    "user_id": str(self.user.id),
                    "username": self.user.username,
                    "state": message_type.split(".")[1],
                },
            )
        elif message_type == "receipt.update":
            await self._handle_receipt(content)
        elif message_type == "ping":
            await self.send_json({"type": "pong", "server_time": timezone.now().isoformat()})
        else:
            await self.send_json(
                {
                    "type": "error",
                    "code": "unknown_message_type",
                    "details": f"Unsupported message type: {message_type!r}",
                }
            )

    async def _handle_new_message(self, content: dict):
        client_message_id = content.get("client_message_id")
        body = content.get("body", "")
        if not isinstance(client_message_id, str) or not client_message_id.strip():
            await self._send_error("validation_error", "client_message_id is required.")
            return
        if not isinstance(body, str) or not body:
            await self._send_error("validation_error", "Message body cannot be empty.")
            return
        if self.user.status != "active":
            await self._send_error("permission_denied", "Your account cannot send messages.")
            return

        try:
            message, created = await database_sync_to_async(create_message)(
                conversation_id=self.conversation_id,
                sender=self.user,
                client_message_id=client_message_id[:64],
                kind=content.get("kind", "text"),
                body=body,
                content_type=str(content.get("content_type", "text/plain"))[:100],
                sender_device=content.get("sender_device"),
                ratchet_metadata=content.get("ratchet_metadata"),
            )
        except DrfValidationError as exc:
            detail = exc.detail
            if isinstance(detail, dict):
                detail = next(
                    (v[0] for v in detail.values() if v), "Message rejected."
                )
            elif isinstance(detail, list) and detail:
                detail = str(detail[0])
            else:
                detail = "Message rejected."
            await self._send_error("validation_error", str(detail))
            return

        if created:
            # Persist succeeded — now broadcast to every participant socket.
            await self.channel_layer.group_send(
                self.group_name, message_event(message)
            )
        else:
            # Duplicate delivery attempt: echo the stored row, no re-broadcast.
            from .serializers import MessageSerializer

            await self.send_json(
                {
                    "type": "chat.message.duplicate",
                    "message": MessageSerializer(message).data,
                }
            )

    async def _handle_receipt(self, content: dict):
        last_read_at = content.get("last_read_at")
        updated = await database_sync_to_async(self._mark_read)(last_read_at)
        if not updated:
            await self._send_error("validation_error", "Invalid receipt.")
            return
        await self.channel_layer.group_send(
            self.group_name,
            {
                "type": "chat.receipt",
                "conversation_id": self.conversation_id,
                "user_id": str(self.user.id),
                "username": self.user.username,
                "last_read_at": last_read_at,
            },
        )

    def _mark_read(self, last_read_at) -> bool:
        try:
            parsed = (
                datetime.fromisoformat(last_read_at)
                if isinstance(last_read_at, str)
                else None
            )
        except ValueError:
            return False
        if parsed is None:
            return False
        if timezone.is_naive(parsed):
            parsed = timezone.make_aware(parsed, dt_timezone.utc)
        ConversationParticipant.objects.filter(
            conversation_id=self.conversation_id, user=self.user
        ).update(last_read_at=parsed)
        return True

    async def _send_error(self, code: str, details: str):
        await self.send_json({"type": "error", "code": code, "details": details})

    # --- channel-layer event handlers (group_send targets) ----------------

    async def chat_message(self, event):
        await self.send_json(
            {"type": "chat.message", "message": event["message"]}
        )

    async def chat_typing(self, event):
        if event["user_id"] == str(self.user.id):
            return
        await self.send_json(
            {
                "type": "chat.typing",
                "conversation_id": event["conversation_id"],
                "user_id": event["user_id"],
                "username": event["username"],
                "state": event["state"],
            }
        )

    async def chat_receipt(self, event):
        await self.send_json(
            {
                "type": "chat.receipt",
                "conversation_id": event["conversation_id"],
                "user_id": event["user_id"],
                "username": event["username"],
                "last_read_at": event["last_read_at"],
            }
        )

    async def disconnect(self, code):
        if hasattr(self, "group_name"):
            await self.channel_layer.group_discard(
                self.group_name, self.channel_name
            )
        if hasattr(self, "user"):
            await database_sync_to_async(presence_remove)(self.user.pk)

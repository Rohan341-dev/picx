"""Message persistence — the single path used by REST and WebSocket.

Persist-before-broadcast is enforced by callers: this module only writes to
the database and returns the stored row; broadcasting happens after a
successful save (see views.py / consumers.py).
"""

from django.db import transaction
from django.utils import timezone

from rest_framework.exceptions import ValidationError

from .models import Message


@transaction.atomic
def create_message(
    *,
    conversation=None,
    conversation_id=None,
    sender,
    client_message_id: str,
    kind: str = Message.Kind.TEXT,
    body: str = "",
    content_type: str = "text/plain",
    sender_device=None,
    ratchet_metadata: dict | None = None,
) -> tuple[Message, bool]:
    """Idempotently persist a message.

    Returns (message, created). Re-sending the same (sender,
    client_message_id) returns the original row without creating a
    duplicate or re-broadcasting.
    """
    if conversation is None:
        from apps.conversations.models import Conversation

        conversation = Conversation.objects.get(pk=conversation_id)

    existing = Message.objects.filter(
        sender=sender, client_message_id=client_message_id
    ).first()
    if existing is not None:
        if existing.conversation_id != conversation.pk:
            raise ValidationError(
                "client_message_id was already used in a different conversation."
            )
        return existing, False

    message = Message.objects.create(
        conversation=conversation,
        sender=sender,
        client_message_id=client_message_id,
        kind=kind,
        body=body,
        content_type=content_type,
        sender_device=sender_device,
        ratchet_metadata=ratchet_metadata,
    )
    if conversation.last_message_at is None or message.created_at > (
        conversation.last_message_at
    ):
        conversation.last_message_at = message.created_at
        conversation.save(update_fields=["last_message_at", "updated_at"])
    return message, True


def message_event(message: Message) -> dict:
    """Channel-layer payload for group_send (type drives the consumer handler)."""
    from .serializers import MessageSerializer

    return {
        "type": "chat.message",
        "message": MessageSerializer(message).data,
    }

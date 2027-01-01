"""Domain helpers for conversations."""

from django.contrib.auth import get_user_model
from django.db import transaction

from .models import Conversation, ConversationParticipant

User = get_user_model()


@transaction.atomic
def get_or_create_direct_conversation(user_a, user_b) -> tuple[Conversation, bool]:
    """Return the existing direct conversation between two users, or create one.

    Locks both user rows to serialize concurrent creators so two users can
    never end up with duplicate direct conversations.
    """
    User.objects.select_for_update().filter(
        id__in=sorted([user_a.id, user_b.id])
    ).exists()  # acquires row locks for the duration of the transaction

    existing = (
        Conversation.objects.filter(
            conversation_type=Conversation.Type.DIRECT,
            participants__user=user_a,
            participants__left_at__isnull=True,
        )
        .filter(
            participants__user=user_b,
            participants__left_at__isnull=True,
        )
        .distinct()
    )
    for conversation in existing:
        active_count = conversation.participants.filter(left_at__isnull=True).count()
        if active_count == 2:
            return conversation, False

    conversation = Conversation.objects.create(
        conversation_type=Conversation.Type.DIRECT,
        created_by=user_a,
    )
    ConversationParticipant.objects.bulk_create(
        [
            ConversationParticipant(conversation=conversation, user=user_a),
            ConversationParticipant(conversation=conversation, user=user_b),
        ]
    )
    return conversation, True


def is_participant(conversation_id, user) -> bool:
    return ConversationParticipant.objects.filter(
        conversation_id=conversation_id,
        user=user,
        left_at__isnull=True,
    ).exists()

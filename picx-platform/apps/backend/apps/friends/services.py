"""Friend / block state machine.

All mutations run inside a transaction and take row locks on the two
users involved so concurrent requests cannot create duplicate
friendships or inconsistent request states.
"""

from django.db import transaction
from django.db.models import Q

from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.privacy.models import BlockedUser

from .models import FriendRequest, Friendship

STATUS_LABELS = {
    FriendRequest.Status.PENDING: "pending",
    FriendRequest.Status.ACCEPTED: "accepted",
    FriendRequest.Status.REJECTED: "rejected",
    FriendRequest.Status.CANCELLED: "cancelled",
}


def _lock_users(*users) -> None:
    """Lock the given user rows (sorted to avoid deadlocks)."""
    from django.contrib.auth import get_user_model

    User = get_user_model()
    ids = sorted({str(u.pk) if hasattr(u, "pk") else str(u) for u in users})
    list(User.objects.select_for_update().filter(pk__in=ids))


def _user_model():
    from django.contrib.auth import get_user_model

    return get_user_model()


def is_blocked_either_way(user_a, user_b) -> bool:
    return BlockedUser.objects.filter(
        Q(blocker=user_a, blocked=user_b) | Q(blocker=user_b, blocked=user_a)
    ).exists()


def are_friends(user_a, user_b) -> bool:
    low, high = Friendship.canonical_pair(user_a.pk, user_b.pk)
    return Friendship.objects.filter(user_a_id=low, user_b_id=high).exists()


def get_friendship(user_a, user_b):
    low, high = Friendship.canonical_pair(user_a.pk, user_b.pk)
    return Friendship.objects.filter(user_a_id=low, user_b_id=high).first()


def friendship_status(viewer, other) -> str:
    """Relationship of `viewer` toward `other` for UI display."""
    if viewer.pk == other.pk:
        return "self"
    if is_blocked_either_way(viewer, other):
        # Distinguish who blocked for the UI: blocked by them vs you blocked.
        if BlockedUser.objects.filter(blocker=other, blocked=viewer).exists():
            return "blocked_by_them"
        return "blocked"
    if are_friends(viewer, other):
        return "friends"
    if FriendRequest.objects.filter(
        sender=viewer, recipient=other, status=FriendRequest.Status.PENDING
    ).exists():
        return "request_sent"
    if FriendRequest.objects.filter(
        sender=other, recipient=viewer, status=FriendRequest.Status.PENDING
    ).exists():
        return "request_received"
    return "none"


@transaction.atomic
def send_friend_request(sender, recipient_username: str) -> FriendRequest:
    User = _user_model()
    _lock_users(sender)
    try:
        recipient = User.objects.select_for_update().get(
            username__iexact=recipient_username
        )
    except User.DoesNotExist:
        raise ValidationError({"username": "No user with that username exists."})

    if recipient.pk == sender.pk:
        raise ValidationError({"username": "You cannot add yourself."})
    if recipient.status != User.Status.ACTIVE:
        raise ValidationError({"username": "This account is not available."})
    if is_blocked_either_way(sender, recipient):
        raise PermissionDenied("You cannot send this friend request.")
    if are_friends(sender, recipient):
        raise ValidationError({"username": "You are already friends."})

    existing = FriendRequest.objects.select_for_update().filter(
        Q(sender=sender, recipient=recipient)
        | Q(sender=recipient, recipient=sender),
        status=FriendRequest.Status.PENDING,
    ).first()
    if existing is not None:
        if existing.sender_id == sender.pk:
            raise ValidationError({"username": "Friend request already sent."})
        raise ValidationError(
            {"username": "This user has already sent you a request — accept it."}
        )

    return FriendRequest.objects.create(sender=sender, recipient=recipient)


@transaction.atomic
def respond_to_request(user, request_id, action: str) -> FriendRequest:
    """action: 'accept' | 'reject' | 'cancel' (cancel = sender only)."""
    try:
        friend_request = FriendRequest.objects.select_for_update().get(pk=request_id)
    except FriendRequest.DoesNotExist:
        raise ValidationError({"detail": "Request not found."})

    if action == "cancel":
        if friend_request.sender_id != user.pk:
            raise PermissionDenied("Only the sender can cancel a request.")
    else:
        if friend_request.recipient_id != user.pk:
            raise PermissionDenied("Only the recipient can respond to a request.")

    if friend_request.status != FriendRequest.Status.PENDING:
        raise ValidationError({"detail": f"Request is already {friend_request.status}."})

    if is_blocked_either_way(friend_request.sender_id, friend_request.recipient_id):
        raise PermissionDenied("This request is no longer available.")

    if action == "cancel":
        friend_request.status = FriendRequest.Status.CANCELLED
        friend_request.save(update_fields=["status", "updated_at"])
        return friend_request

    if action == "reject":
        friend_request.status = FriendRequest.Status.REJECTED
        friend_request.save(update_fields=["status", "updated_at"])
        return friend_request

    # accept
    sender_id, recipient_id = friend_request.sender_id, friend_request.recipient_id
    low, high = Friendship.canonical_pair(sender_id, recipient_id)
    friendship, created = Friendship.objects.get_or_create(
        user_a_id=low,
        user_b_id=high,
        defaults={"request": friend_request},
    )
    if not created:
        # Already friends (e.g. reverse path raced) — just mark accepted.
        friend_request.status = FriendRequest.Status.ACCEPTED
        friend_request.save(update_fields=["status", "updated_at"])
        return friend_request

    friend_request.status = FriendRequest.Status.ACCEPTED
    friend_request.save(update_fields=["status", "updated_at"])

    # Drop any reverse pending request so state stays consistent.
    FriendRequest.objects.filter(
        sender_id=recipient_id,
        recipient_id=sender_id,
        status=FriendRequest.Status.PENDING,
    ).update(status=FriendRequest.Status.CANCELLED, updated_at=friend_request.updated_at)
    return friend_request


@transaction.atomic
def remove_friendship(user, other_id) -> bool:
    low, high = Friendship.canonical_pair(user.pk, other_id)
    deleted, _ = Friendship.objects.filter(
        user_a_id=low, user_b_id=high
    ).delete()
    return deleted > 0


@transaction.atomic
def block_user(blocker, blocked_username: str):
    from apps.privacy.models import BlockedUser as Block

    User = _user_model()
    _lock_users(blocker)
    try:
        target = User.objects.select_for_update().get(
            username__iexact=blocked_username
        )
    except User.DoesNotExist:
        raise ValidationError({"username": "No user with that username exists."})
    if target.pk == blocker.pk:
        raise ValidationError({"username": "You cannot block yourself."})

    block, created = Block.objects.get_or_create(blocker=blocker, blocked=target)
    if not created:
        raise ValidationError({"username": "User is already blocked."})

    # Blocking dissolves the relationship: pending requests and friendship.
    FriendRequest.objects.filter(
        Q(sender=blocker, recipient=target) | Q(sender=target, recipient=blocker),
        status=FriendRequest.Status.PENDING,
    ).update(status=FriendRequest.Status.CANCELLED)
    low, high = Friendship.canonical_pair(blocker.pk, target.pk)
    Friendship.objects.filter(user_a_id=low, user_b_id=high).delete()
    return block


@transaction.atomic
def unblock_user(blocker, blocked_id) -> bool:
    from apps.privacy.models import BlockedUser as Block

    deleted, _ = Block.objects.filter(
        blocker=blocker, blocked_id=blocked_id
    ).delete()
    return deleted > 0


def mutual_friend_count(user_a, user_b) -> int:
    """Number of users who are friends with both."""
    pairs = Friendship.objects.filter(
        Q(user_a=user_a) | Q(user_b=user_a)
    ).values_list("user_a_id", "user_b_id")
    friends_a = set()
    for a, b in pairs:
        friends_a.add(b if a == user_a.pk else a)
    if not friends_a:
        return 0
    return Friendship.objects.filter(
        Q(user_a_id__in=friends_a, user_b=user_b)
        | Q(user_b_id__in=friends_a, user_a=user_b)
    ).count()

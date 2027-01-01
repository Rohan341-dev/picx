from django.contrib.auth import get_user_model
from django.db.models import Case, IntegerField, Q, Value, When

from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.privacy.models import BlockedUser

from .models import FriendRequest, Friendship, UserReport
from .serializers import (
    BlockSerializer,
    CreateReportSerializer,
    FriendRequestSerializer,
    FriendshipSerializer,
    SendFriendRequestSerializer,
    UserReportSerializer,
    public_user_payload,
)
from . import services

User = get_user_model()


class UserSearchView(APIView):
    """GET /users/search/?q= — discovery without exposing emails."""

    def get(self, request, version: str | None = None):
        query = (request.query_params.get("q") or "").strip().lstrip("@").strip()
        if not query:
            return Response({"results": []})

        excluded = BlockedUser.objects.filter(
            Q(blocker=request.user) | Q(blocked=request.user)
        ).values_list("blocker_id", "blocked_id")
        excluded_ids = set()
        for a, b in excluded:
            excluded_ids.add(a)
            excluded_ids.add(b)

        users = (
            User.objects.select_related("profile")
            .filter(status=User.Status.ACTIVE)
            .exclude(pk=request.user.pk)
            .exclude(pk__in=excluded_ids)
            .filter(
                Q(username__iexact=query)
                | Q(username__icontains=query)
                | Q(profile__display_name__icontains=query)
            )
            .order_by(
                # Exact username matches first, then prefix matches.
                Case(
                    When(username__iexact=query, then=Value(0)),
                    default=Value(1),
                    output_field=IntegerField(),
                ),
                Case(
                    When(username__istartswith=query, then=Value(0)),
                    default=Value(1),
                    output_field=IntegerField(),
                ),
                "username",
            )[:20]
        )
        results = [public_user_payload(request.user, u) for u in users]
        return Response({"results": results})


class FriendRequestCreateView(APIView):
    def post(self, request, version: str | None = None):
        if request.user.status != User.Status.ACTIVE:
            raise PermissionDenied("Your account cannot send friend requests.")
        serializer = SendFriendRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        friend_request = services.send_friend_request(
            request.user, serializer.validated_data["username"]
        )
        return Response(
            FriendRequestSerializer(
                friend_request, context={"request": request}
            ).data,
            status=status.HTTP_201_CREATED,
        )


class FriendRequestListView(generics.ListAPIView):
    serializer_class = FriendRequestSerializer

    def _direction(self) -> str:
        raise NotImplementedError

    def get_queryset(self):
        direction = self._direction()
        field = "recipient" if direction == "received" else "sender"
        return (
            FriendRequest.objects.filter(
                **{field: self.request.user},
                status=FriendRequest.Status.PENDING,
            )
            .select_related("sender__profile", "recipient__profile")
            .order_by("-created_at")
        )


class ReceivedFriendRequestsView(FriendRequestListView):
    def _direction(self) -> str:
        return "received"


class SentFriendRequestsView(FriendRequestListView):
    def _direction(self) -> str:
        return "sent"


class FriendRequestActionView(APIView):
    """POST accept/reject (via as_view(action=...)), DELETE cancel."""

    action: str | None = None

    def post(self, request, version=None, request_id=None):
        action = self.action
        if action not in ("accept", "reject"):
            raise ValidationError({"detail": "Unknown action."})
        friend_request = services.respond_to_request(
            request.user, request_id, action
        )
        return Response(
            FriendRequestSerializer(
                friend_request, context={"request": request}
            ).data
        )

    def delete(self, request, version=None, request_id=None):
        friend_request = services.respond_to_request(
            request.user, request_id, "cancel"
        )
        return Response(
            FriendRequestSerializer(
                friend_request, context={"request": request}
            ).data
        )


class FriendListView(generics.ListAPIView):
    serializer_class = FriendshipSerializer

    def get_queryset(self):
        return (
            Friendship.objects.filter(
                Q(user_a=self.request.user) | Q(user_b=self.request.user)
            )
            .select_related("user_a__profile", "user_b__profile")
            .order_by("-created_at")
        )


class RemoveFriendView(APIView):
    def delete(self, request, version=None, user_id=None):
        removed = services.remove_friendship(request.user, user_id)
        if not removed:
            raise ValidationError({"detail": "You are not friends with that user."})
        return Response(status=status.HTTP_204_NO_CONTENT)


class BlockListCreateView(APIView):
    def get(self, request, version=None):
        blocks = BlockedUser.objects.filter(blocker=request.user).select_related(
            "blocked__profile"
        )
        results = [
            public_user_payload(request.user, b.blocked) for b in blocks
        ]
        return Response({"results": results})

    def post(self, request, version=None):
        serializer = BlockSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.block_user(request.user, serializer.validated_data["username"])
        return Response(status=status.HTTP_201_CREATED)


class UnblockView(APIView):
    def delete(self, request, version=None, user_id=None):
        removed = services.unblock_user(request.user, user_id)
        if not removed:
            raise ValidationError({"detail": "User is not blocked."})
        return Response(status=status.HTTP_204_NO_CONTENT)


class ReportCreateView(APIView):
    def post(self, request, version=None):
        serializer = CreateReportSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        reported = User.objects.get(
            username__iexact=serializer.validated_data["username"]
        )
        report = UserReport.objects.create(
            reporter=request.user,
            reported=reported,
            reason=serializer.validated_data["reason"],
            details=serializer.validated_data.get("details", ""),
        )
        return Response(
            UserReportSerializer(report).data, status=status.HTTP_201_CREATED
        )

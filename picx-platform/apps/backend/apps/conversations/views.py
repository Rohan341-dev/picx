from django.db.models import Prefetch

from rest_framework import generics, status
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Conversation, ConversationParticipant
from .serializers import (
    ConversationSerializer,
    DirectConversationCreateSerializer,
)
from .services import get_or_create_direct_conversation, is_participant


class ConversationListCreateView(generics.ListCreateAPIView):
    serializer_class = ConversationSerializer

    def get_queryset(self):
        return (
            Conversation.objects.filter(
                participants__user=self.request.user,
                participants__left_at__isnull=True,
            )
            .prefetch_related(
                Prefetch(
                    "participants",
                    queryset=ConversationParticipant.objects.select_related(
                        "user"
                    ).filter(left_at__isnull=True),
                )
            )
            .distinct()
            .order_by("-updated_at")
        )

    def create(self, request, *args, **kwargs):
        serializer = DirectConversationCreateSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        other_user = serializer.get_other_user()

        # Add-Chat rules: friendship required, blocks respected, and the
        # recipient's who_can_message privacy setting applies.
        from django.contrib.auth import get_user_model

        from apps.friends import services as friend_services
        from apps.privacy.models import PrivacySetting, BlockedUser

        User = get_user_model()
        if request.user.status != User.Status.ACTIVE:
            raise PermissionDenied("Your account cannot start conversations.")
        if friend_services.is_blocked_either_way(request.user, other_user):
            raise NotFound("Conversation not found.")
        if not friend_services.are_friends(request.user, other_user):
            raise ValidationError(
                {
                    "detail": "You can only start a chat with a friend. "
                    "Send a friend request first."
                }
            )
        try:
            policy = other_user.privacy_settings
        except PrivacySetting.DoesNotExist:
            policy = None
        if policy is not None:
            if policy.who_can_message == PrivacySetting.Visibility.NOBODY:
                raise PermissionDenied(
                    "This user is not accepting messages."
                )
            # 'contacts' is satisfied by the friendship check above;
            # 'everyone' additionally allows it.

        conversation, created = get_or_create_direct_conversation(
            request.user, other_user
        )
        queryset = self.get_queryset()
        try:
            conversation = queryset.get(pk=conversation.pk)
        except Conversation.DoesNotExist:
            # Race: membership lost between checks — treat as not found.
            raise NotFound("Conversation not found.")
        return Response(
            ConversationSerializer(conversation).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class ConversationDetailView(APIView):
    def get(self, request, version: str | None = None, conversation_id=None):
        if not is_participant(conversation_id, request.user):
            raise NotFound("Conversation not found.")
        conversation = (
            Conversation.objects.prefetch_related(
                Prefetch(
                    "participants",
                    queryset=ConversationParticipant.objects.select_related(
                        "user"
                    ).filter(left_at__isnull=True),
                )
            )
            .get(pk=conversation_id)
        )
        return Response(ConversationSerializer(conversation).data)

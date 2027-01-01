from django.db.models import Prefetch

from rest_framework import generics, status
from rest_framework.exceptions import NotFound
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
        conversation, created = get_or_create_direct_conversation(
            request.user, other_user
        )
        queryset = self.get_queryset()
        conversation = queryset.get(pk=conversation.pk)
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

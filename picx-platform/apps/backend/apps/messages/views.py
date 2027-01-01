from asgiref.sync import async_to_sync

from channels.layers import get_channel_layer

from rest_framework import generics, status
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.conversations.services import is_participant

from .models import Message
from .serializers import CreateMessageSerializer, MessageSerializer
from .services import create_message, message_event


def conversation_group_name(conversation_id) -> str:
    return f"conversation.{conversation_id}"


class MessageListCreateView(generics.ListCreateAPIView):
    serializer_class = MessageSerializer

    def _get_conversation_or_404(self):
        conversation_id = self.kwargs["conversation_id"]
        if not is_participant(conversation_id, self.request.user):
            raise NotFound("Conversation not found.")
        from apps.conversations.models import Conversation

        return Conversation.objects.get(pk=conversation_id)

    def get_queryset(self):
        conversation = self._get_conversation_or_404()
        queryset = Message.objects.filter(conversation=conversation).order_by(
            "-created_at"
        )
        before = self.request.query_params.get("before")
        if before:
            try:
                anchor = Message.objects.get(pk=before)
            except (Message.DoesNotExist, ValueError, ValidationError):
                raise ValidationError({"before": "Unknown message cursor."})
            if anchor.conversation_id != conversation.pk:
                raise ValidationError({"before": "Cursor from another conversation."})
            queryset = queryset.filter(created_at__lt=anchor.created_at)
        return queryset

    def list(self, request, *args, **kwargs):
        queryset = self.get_queryset()[:50]
        # Oldest-first for rendering; pagination cursors still use newest-first.
        messages = list(reversed(queryset))
        data = MessageSerializer(messages, many=True).data
        return Response(
            {
                "results": data,
                "oldest_cursor": data[0]["id"] if data else None,
            }
        )

    def create(self, request, *args, **kwargs):
        from django.contrib.auth import get_user_model

        User = get_user_model()
        if request.user.status != User.Status.ACTIVE:
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied("Your account cannot send messages.")

        conversation = self._get_conversation_or_404()
        serializer = CreateMessageSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        try:
            message, created = create_message(
                conversation=conversation,
                sender=request.user,
                **serializer.validated_data,
            )
        except ValidationError as exc:
            return Response(
                {
                    "error": {
                        "code": "validation_error",
                        "details": exc.detail
                        if isinstance(exc.detail, dict)
                        else {"non_field_errors": exc.detail},
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if created:
            channel_layer = get_channel_layer()
            async_to_sync(channel_layer.group_send)(
                conversation_group_name(conversation.pk),
                message_event(message),
            )
        data = MessageSerializer(message).data
        return Response(
            data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK
        )

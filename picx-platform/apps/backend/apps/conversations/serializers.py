from django.contrib.auth import get_user_model

from rest_framework import serializers

from .models import Conversation, ConversationParticipant

User = get_user_model()


class ParticipantSerializer(serializers.ModelSerializer):
    class Meta:
        model = ConversationParticipant
        fields = ["user", "username", "joined_at", "last_read_at"]
        read_only_fields = fields

    user = serializers.UUIDField(source="user_id")
    username = serializers.CharField(source="user.username", read_only=True)


class ConversationSerializer(serializers.ModelSerializer):
    participants = ParticipantSerializer(many=True, read_only=True)

    class Meta:
        model = Conversation
        fields = [
            "id",
            "conversation_type",
            "participants",
            "created_at",
            "updated_at",
            "last_message_at",
        ]
        read_only_fields = fields


class DirectConversationCreateSerializer(serializers.Serializer):
    conversation_type = serializers.ChoiceField(
        choices=Conversation.Type.choices, default=Conversation.Type.DIRECT
    )
    username = serializers.CharField(max_length=150)

    def validate_conversation_type(self, value: str) -> str:
        if value != Conversation.Type.DIRECT:
            raise serializers.ValidationError(
                "Only direct conversations are supported right now."
            )
        return value

    def validate_username(self, value: str) -> str:
        if value == self.context["request"].user.username:
            raise serializers.ValidationError(
                "You cannot start a direct conversation with yourself."
            )
        if not User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError("No user with that username exists.")
        return value

    def get_other_user(self) -> User:
        return User.objects.get(username__iexact=self.validated_data["username"])

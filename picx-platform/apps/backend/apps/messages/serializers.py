from rest_framework import serializers

from .models import Message


class MessageSerializer(serializers.ModelSerializer):
    sender = serializers.UUIDField(source="sender_id", read_only=True)
    sender_device = serializers.UUIDField(
        source="sender_device_id", read_only=True, allow_null=True
    )
    conversation = serializers.UUIDField(source="conversation_id", read_only=True)

    class Meta:
        model = Message
        fields = [
            "id",
            "conversation",
            "sender",
            "sender_device",
            "client_message_id",
            "kind",
            "body",
            "content_type",
            "created_at",
            "edited_at",
        ]
        read_only_fields = fields


class CreateMessageSerializer(serializers.Serializer):
    client_message_id = serializers.CharField(max_length=64)
    kind = serializers.ChoiceField(
        choices=[Message.Kind.TEXT, Message.Kind.MEDIA], default=Message.Kind.TEXT
    )
    body = serializers.CharField(
        allow_blank=True, required=False, default="", trim_whitespace=False
    )
    content_type = serializers.CharField(max_length=100, default="text/plain")
    sender_device = serializers.UUIDField(required=False, allow_null=True)
    ratchet_metadata = serializers.JSONField(required=False, allow_null=True)

    def validate_body(self, value: str) -> str:
        if not value:
            raise serializers.ValidationError("Message body cannot be empty.")
        return value

    def validate_sender_device(self, value):
        if value is None:
            return value
        from apps.devices.models import Device

        if not Device.objects.filter(pk=value, user=self.context["request"].user).exists():
            raise serializers.ValidationError(
                "sender_device must be one of your registered devices."
            )
        return value

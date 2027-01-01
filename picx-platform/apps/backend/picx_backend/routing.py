from django.urls import path

from apps.messages.consumers import ConversationConsumer
from picx_backend.consumers import SystemConsumer

websocket_urlpatterns = [
    path("ws/v1/system/", SystemConsumer.as_asgi(), name="ws-system"),
    path(
        "ws/v1/conversations/<uuid:conversation_id>/",
        ConversationConsumer.as_asgi(),
        name="ws-conversation",
    ),
]

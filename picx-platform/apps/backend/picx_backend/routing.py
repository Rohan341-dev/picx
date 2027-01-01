from django.urls import path

from picx_backend.consumers import SystemConsumer

websocket_urlpatterns = [
    path("ws/v1/system/", SystemConsumer.as_asgi(), name="ws-system"),
]

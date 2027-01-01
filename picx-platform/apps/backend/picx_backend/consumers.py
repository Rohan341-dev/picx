"""System WebSocket endpoints (connectivity heartbeat, protocol handshake)."""

import time

from channels.generic.websocket import AsyncJsonWebsocketConsumer

from django.conf import settings


class SystemConsumer(AsyncJsonWebsocketConsumer):
    """Anonymous heartbeat channel: hello / ping / pong.

    Real messaging consumers (conversation delivery, typing, receipts) are
    added in the real-time messaging phase and live in their domain apps.
    """

    async def connect(self):
        await self.accept()
        await self.send_json(
            {
                "type": "hello",
                "service": "picx-backend",
                "protocol_version": 1,
                "server_time": time.time(),
            }
        )

    async def receive_json(self, content, **kwargs):
        message_type = content.get("type")

        if message_type == "ping":
            await self.send_json(
                {
                    "type": "pong",
                    "client_time": content.get("client_time"),
                    "server_time": time.time(),
                }
            )
            return

        if message_type == "server_info":
            await self.send_json(
                {
                    "type": "server_info",
                    "service": "picx-backend",
                    "api_version": "v1",
                    "debug": settings.DEBUG,
                    "server_time": time.time(),
                }
            )
            return

        await self.send_json(
            {
                "type": "error",
                "code": "unknown_message_type",
                "details": f"Unsupported message type: {message_type!r}",
            }
        )

    async def disconnect(self, code):
        return None

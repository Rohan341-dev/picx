"""Liveness/readiness endpoint: verifies PostgreSQL and Redis connectivity."""

import time

from django.conf import settings
from django.db import connection
from django.db.utils import Error as DatabaseError
from redis import Redis
from redis.exceptions import RedisError

from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView


def check_database() -> str:
    try:
        connection.ensure_connection()
    except DatabaseError:
        return "error"
    return "ok"


def check_redis() -> str:
    try:
        client = Redis.from_url(
            settings.REDIS_URL,
            socket_connect_timeout=2,
            socket_timeout=2,
        )
        try:
            client.ping()
        finally:
            client.close()
    except (RedisError, OSError):
        return "error"
    return "ok"


class HealthCheck(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request, version: str | None = None):
        checks = {"database": check_database(), "redis": check_redis()}
        healthy = all(result == "ok" for result in checks.values())
        return Response(
            {
                "status": "ok" if healthy else "degraded",
                "service": "picx-backend",
                "api_version": version,
                "checks": checks,
                "server_time": time.time(),
            },
            status=200 if healthy else 503,
        )

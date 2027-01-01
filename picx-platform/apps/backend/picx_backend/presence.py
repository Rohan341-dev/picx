"""Lightweight presence tracking in Redis for the dashboard's online count.

A key `picx:presence:{user_id}` holds the last-seen epoch with a TTL.
Touch it on WebSocket connect/activity; delete it on disconnect.
"""

import time

import redis

from django.conf import settings

PREFIX = "picx:presence:"
TTL_SECONDS = 300  # a user counts as online for 5 min without activity


def _client() -> redis.Redis:
    return redis.Redis.from_url(settings.REDIS_URL, decode_responses=True)


def touch(user_id) -> None:
    try:
        client = _client()
        client.setex(f"{PREFIX}{user_id}", TTL_SECONDS, str(time.time()))
    except redis.RedisError:
        pass  # presence is best-effort; never break messaging


def remove(user_id) -> None:
    try:
        _client().delete(f"{PREFIX}{user_id}")
    except redis.RedisError:
        pass


def online_user_ids() -> set[str]:
    try:
        client = _client()
        keys = client.keys(f"{PREFIX}*")
        return {k[len(PREFIX):] for k in keys}
    except redis.RedisError:
        return set()


def online_count() -> int:
    return len(online_user_ids())

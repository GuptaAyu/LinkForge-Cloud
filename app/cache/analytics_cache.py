from __future__ import annotations

import json
from typing import Any, Optional

from redis.asyncio import Redis
from redis.exceptions import ResponseError

from app.core.config import settings
from app.core.metrics import (
    ANALYTICS_EVENTS_PUBLISHED,
    ANALYTICS_DEAD_LETTER_EVENTS,
)


_STREAM_KEY = settings.ANALYTICS_STREAM_KEY
_GROUP_NAME = settings.ANALYTICS_CONSUMER_GROUP
_DEAD_LETTER_KEY = settings.ANALYTICS_DEAD_LETTER_KEY
_SUMMARY_PREFIX = "analytics:summary:"


class AnalyticsCache:
    """
    Manages reliable analytics event delivery using Redis Streams
    and caches aggregated analytics summaries.
    """

    def __init__(self, redis: Redis) -> None:
        self._redis = redis

    # Consumer group initialization

    async def ensure_consumer_group(self) -> None:
        try:
            await self._redis.xgroup_create(
                name=_STREAM_KEY,
                groupname=_GROUP_NAME,
                id="0-0",
                mkstream=True,
            )

        except ResponseError as exc:
            if "BUSYGROUP" not in str(exc):
                raise

    # Publish analytics events

    async def push_event(
        self,
        event: dict[str, Any],
    ) -> str:

        message_id = await self._redis.xadd(
            _STREAM_KEY,
            {
                "payload": json.dumps(event),
            },
        )

        ANALYTICS_EVENTS_PUBLISHED.inc()

        return message_id

    # Read new events

    async def read_events(
        self,
        consumer_name: str,
        count: int = 100,
    ) -> list[tuple[str, dict[str, str]]]:

        result = await self._redis.xreadgroup(
            groupname=_GROUP_NAME,
            consumername=consumer_name,
            streams={_STREAM_KEY: ">"},
            count=count,
            block=settings.ANALYTICS_BLOCK_MS,
        )

        if not result:
            return []

        events = []

        for _, messages in result:
            events.extend(messages)

        return events

    # Recover abandoned pending events

    async def claim_pending_events(
        self,
        consumer_name: str,
        count: int = 100,
        start_id: str = "0-0",
    ) -> tuple[str, list[tuple[str, dict[str, str]]]]:

        result = await self._redis.xautoclaim(
            name=_STREAM_KEY,
            groupname=_GROUP_NAME,
            consumername=consumer_name,
            min_idle_time=settings.ANALYTICS_CLAIM_IDLE_MS,
            start_id=start_id,
            count=count,
        )

        next_start_id = result[0]
        messages = result[1]

        return next_start_id, messages

    # Acknowledge successfully processed events

    async def acknowledge_events(
        self,
        message_ids: list[str],
    ) -> int:

        if not message_ids:
            return 0

        return await self._redis.xack(
            _STREAM_KEY,
            _GROUP_NAME,
            *message_ids,
        )

    # Acknowledge and remove processed entries

    async def complete_events(
        self,
        message_ids: list[str],
    ) -> None:

        if not message_ids:
            return

        await self._redis.xack(
            _STREAM_KEY,
            _GROUP_NAME,
            *message_ids,
        )

        await self._redis.xdel(
            _STREAM_KEY,
            *message_ids,
        )

    # Move invalid events to the dead-letter stream

    async def move_to_dead_letter(
        self,
        message_id: str,
        fields: dict[str, str],
        reason: str,
    ) -> None:

        await self._redis.xadd(
            _DEAD_LETTER_KEY,
            {
                "original_message_id": message_id,
                "payload": fields.get("payload", ""),
                "reason": reason,
            },
            maxlen=settings.ANALYTICS_DEAD_LETTER_MAX_LENGTH,
            approximate=True,
        )

        ANALYTICS_DEAD_LETTER_EVENTS.inc()

        # Remove only after successful dead-letter insertion.
        await self.complete_events([message_id])

    # Stream monitoring

    async def queue_length(self) -> int:
        return await self._redis.xlen(_STREAM_KEY)

    async def pending_count(self) -> int:

        result = await self._redis.xpending(
            _STREAM_KEY,
            _GROUP_NAME,
        )

        return int(result["pending"])

    # Summary cache

    async def get_summary(
        self,
        short_code: str,
    ) -> Optional[dict[str, Any]]:

        raw = await self._redis.get(
            f"{_SUMMARY_PREFIX}{short_code}"
        )

        return json.loads(raw) if raw else None

    async def set_summary(
        self,
        short_code: str,
        data: dict[str, Any],
    ) -> None:

        await self._redis.setex(
            f"{_SUMMARY_PREFIX}{short_code}",
            settings.ANALYTICS_CACHE_TTL,
            json.dumps(data),
        )

    async def invalidate_summary(
        self,
        short_code: str,
    ) -> None:

        await self._redis.delete(
            f"{_SUMMARY_PREFIX}{short_code}"
        )
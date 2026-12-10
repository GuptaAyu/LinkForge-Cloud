from __future__ import annotations

import asyncio
import json
import socket
import time
import uuid
from collections import Counter
from datetime import datetime
from typing import Any

from redis.exceptions import ResponseError

from app.cache.analytics_cache import AnalyticsCache
from app.core.config import settings
from app.core.logging import get_logger
from app.core.metrics import (
    ANALYTICS_EVENTS_PROCESSED,
    ANALYTICS_DUPLICATE_EVENTS,
    ANALYTICS_PROCESSING_ERRORS,
    ANALYTICS_RECOVERED_EVENTS,
    ANALYTICS_BATCH_DURATION,
    ANALYTICS_BATCH_SIZE,
    ANALYTICS_WORKER_UP,
)
from app.db.session import AsyncSessionFactory
from app.repositories.click_event import ClickEventRepository
from app.repositories.url import URLRepository


logger = get_logger(__name__)


class AnalyticsProcessor:
    """
    Reliable analytics worker using Redis Streams.

    Supports batch processing, pending event recovery,
    idempotent database writes, deleted URL handling,
    graceful shutdown and Prometheus monitoring.
    """

    def __init__(self, analytics_cache: AnalyticsCache) -> None:
        self._cache = analytics_cache
        self._running = False
        self._task: asyncio.Task | None = None
        self._stop_event = asyncio.Event()

        self._consumer_name = (
            f"{socket.gethostname()}-{uuid.uuid4().hex[:8]}"
        )

        self._claim_cursor = "0-0"

    def start(self) -> None:

        if self._task and not self._task.done():
            return

        self._running = True
        self._stop_event.clear()

        self._task = asyncio.create_task(
            self._run(),
            name="analytics-processor",
        )

        logger.info(
            "analytics_processor_started",
            consumer=self._consumer_name,
        )

    async def stop(self) -> None:

        self._running = False
        self._stop_event.set()

        if self._task:
            try:
                await asyncio.wait_for(
                    asyncio.shield(self._task),
                    timeout=settings.ANALYTICS_SHUTDOWN_TIMEOUT,
                )

            except asyncio.TimeoutError:
                logger.warning(
                    "analytics_shutdown_timeout",
                    consumer=self._consumer_name,
                )

                self._task.cancel()

                try:
                    await self._task

                except asyncio.CancelledError:
                    pass

            finally:
                self._task = None

        logger.info(
            "analytics_processor_stopped",
            consumer=self._consumer_name,
        )

    async def _wait(self, seconds: float) -> None:

        try:
            await asyncio.wait_for(
                self._stop_event.wait(),
                timeout=seconds,
            )

        except asyncio.TimeoutError:
            pass

    async def _run(self) -> None:

        group_initialized = False

        ANALYTICS_WORKER_UP.set(1)

        try:
            while self._running:
                try:
                    if not group_initialized:
                        await self._cache.ensure_consumer_group()
                        group_initialized = True

                    if not self._running:
                        break

                    await self._flush()

                except Exception as exc:

                    ANALYTICS_PROCESSING_ERRORS.inc()

                    if (
                        isinstance(exc, ResponseError)
                        and "NOGROUP" in str(exc)
                    ):
                        group_initialized = False
                        self._claim_cursor = "0-0"

                    logger.error(
                        "analytics_processing_error",
                        consumer=self._consumer_name,
                        error_type=type(exc).__name__,
                    )

                    await self._wait(
                        settings.ANALYTICS_FLUSH_INTERVAL
                    )

        finally:
            ANALYTICS_WORKER_UP.set(0)

    async def _flush(self) -> None:

        # Recover abandoned pending events.
        next_cursor, pending_events = (
            await self._cache.claim_pending_events(
                consumer_name=self._consumer_name,
                count=settings.ANALYTICS_BATCH_SIZE,
                start_id=self._claim_cursor,
            )
        )

        self._claim_cursor = next_cursor

        if pending_events:

            ANALYTICS_RECOVERED_EVENTS.inc(
                len(pending_events)
            )

            logger.info(
                "analytics_pending_events_recovered",
                consumer=self._consumer_name,
                count=len(pending_events),
            )

            await self._process_batch(pending_events)

        if not self._running:
            return

        # Read newly published events.
        new_events = await self._cache.read_events(
            consumer_name=self._consumer_name,
            count=settings.ANALYTICS_BATCH_SIZE,
        )

        if new_events:
            await self._process_batch(new_events)

    async def _process_batch(
        self,
        messages: list[tuple[str, dict[str, str]]],
    ) -> None:

        if not messages:
            return

        started_at = time.perf_counter()

        ANALYTICS_BATCH_SIZE.observe(len(messages))

        try:
            await self._persist_batch(messages)

        finally:
            ANALYTICS_BATCH_DURATION.observe(
                time.perf_counter() - started_at
            )

    async def _persist_batch(
        self,
        messages: list[tuple[str, dict[str, str]]],
    ) -> None:

        parsed_events: list[
            tuple[str, dict[str, str], dict[str, Any]]
        ] = []

        invalid_count = 0

        field_limits = {
            "visitor_hash": 64,
            "country": 2,
            "city": 100,
            "referrer": 2048,
            "user_agent": 512,
            "browser": 50,
            "os": 50,
            "device": 20,
        }

        # Validate incoming events.
        for message_id, fields in messages:
            try:
                raw = json.loads(fields["payload"])

                if not isinstance(raw, dict):
                    raise ValueError("Invalid event payload")

                event_id = uuid.UUID(raw["event_id"])
                url_id = uuid.UUID(raw["short_url_id"])

                timestamp = datetime.fromisoformat(
                    raw["timestamp"]
                )

                if timestamp.tzinfo is None:
                    raise ValueError(
                        "Event timestamp must include timezone"
                    )

                event = {
                    "id": event_id,
                    "short_url_id": url_id,
                    "visitor_hash": raw.get("visitor_hash"),
                    "country": raw.get("country"),
                    "city": raw.get("city"),
                    "referrer": raw.get("referrer"),
                    "user_agent": raw.get("user_agent"),
                    "browser": raw.get("browser"),
                    "os": raw.get("os"),
                    "device": raw.get("device"),
                    "created_at": timestamp,
                }

                for field, limit in field_limits.items():
                    value = event[field]

                    if value is not None:

                        if not isinstance(value, str):
                            raise ValueError(
                                f"Invalid field: {field}"
                            )

                        if "\x00" in value:
                            raise ValueError(
                                f"Null character in field: {field}"
                            )

                        # Reject invalid Unicode.
                        value.encode("utf-8")

                        event[field] = value[:limit]

                parsed_events.append(
                    (message_id, fields, event)
                )

            except (
                KeyError,
                ValueError,
                TypeError,
                AttributeError,
            ) as exc:

                invalid_count += 1

                reason = (
                    f"Invalid event: {type(exc).__name__}"
                )

                logger.warning(
                    "analytics_invalid_event",
                    message_id=message_id,
                    reason=reason,
                )

                await self._cache.move_to_dead_letter(
                    message_id=message_id,
                    fields=fields,
                    reason=reason,
                )

        if not parsed_events:
            return

        db_events: list[dict[str, Any]] = []
        valid_message_ids: list[str] = []

        missing_url_events: list[
            tuple[str, dict[str, str]]
        ] = []

        inserted_url_ids: list[uuid.UUID] = []

        # Persist events and click counts in one transaction.
        async with AsyncSessionFactory() as session:

            click_repo = ClickEventRepository(session)
            url_repo = URLRepository(session)

            requested_url_ids = {
                event["short_url_id"]
                for _, _, event in parsed_events
            }

            # Lock existing URL rows until commit or rollback.
            existing_url_ids = (
                await url_repo.lock_existing_url_ids(
                    requested_url_ids
                )
            )

            # Separate valid events from missing URLs.
            for message_id, fields, event in parsed_events:

                if event["short_url_id"] not in existing_url_ids:
                    missing_url_events.append(
                        (message_id, fields)
                    )
                    continue

                db_events.append(event)
                valid_message_ids.append(message_id)

            if db_events:

                inserted_url_ids = await click_repo.bulk_insert(
                    db_events
                )

                # Count only newly inserted events.
                click_counts = Counter(inserted_url_ids)

                for url_id, count in sorted(click_counts.items()):
                    await url_repo.increment_click_count(
                        url_id,
                        by=count,
                    )

            await session.commit()

            # Record only successfully committed database writes.
            ANALYTICS_EVENTS_PROCESSED.inc(
                len(inserted_url_ids)
            )

            ANALYTICS_DUPLICATE_EVENTS.inc(
                len(db_events) - len(inserted_url_ids)
            )

        # Acknowledge only after successful database commit.
        if valid_message_ids:
            await self._cache.complete_events(
                valid_message_ids
            )

        # Handle missing URLs outside the database transaction.
        for message_id, fields in missing_url_events:

            logger.warning(
                "analytics_url_not_found",
                message_id=message_id,
            )

            await self._cache.move_to_dead_letter(
                message_id=message_id,
                fields=fields,
                reason="Referenced URL does not exist",
            )

        logger.info(
            "analytics_batch_completed",
            consumer=self._consumer_name,
            received=len(messages),
            valid=len(db_events),
            inserted=len(inserted_url_ids),
            duplicates=len(db_events) - len(inserted_url_ids),
            invalid=invalid_count,
            missing_urls=len(missing_url_events),
        )
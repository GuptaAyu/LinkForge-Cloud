from __future__ import annotations

import asyncio
import uuid
from collections import Counter
from datetime import datetime
from typing import Any

from app.cache.analytics_cache import AnalyticsCache
from app.core.config import settings
from app.core.logging import get_logger
from app.db.session import AsyncSessionFactory
from app.repositories.click_event import ClickEventRepository
from app.repositories.url import URLRepository

logger = get_logger(__name__)


class AnalyticsProcessor:
    """
    Background worker that drains the Redis analytics queue and persists
    click events to PostgreSQL in batches.

    Supports idempotent event insertion to prevent duplicate click counts.
    """

    def __init__(self, analytics_cache: AnalyticsCache) -> None:
        self._cache = analytics_cache
        self._running = False
        self._task: asyncio.Task | None = None

    def start(self) -> None:
        self._running = True
        self._task = asyncio.create_task(
            self._run(),
            name="analytics-processor"
        )
        logger.info("analytics_processor_started")

    async def stop(self) -> None:
        self._running = False

        if self._task:
            self._task.cancel()

            try:
                await self._task
            except asyncio.CancelledError:
                pass

        # Final flush on shutdown
        await self._flush()

        logger.info("analytics_processor_stopped")

    async def _run(self) -> None:
        while self._running:
            try:
                await self._flush()
            except Exception as exc:
                logger.error(
                    "analytics_flush_error",
                    error=str(exc)
                )

            await asyncio.sleep(
                settings.ANALYTICS_FLUSH_INTERVAL
            )

    async def _flush(self) -> None:
        queue_len = await self._cache.queue_length()

        if queue_len == 0:
            return

        events = await self._cache.pop_events(
            settings.ANALYTICS_BATCH_SIZE
        )

        if not events:
            return

        logger.info("analytics_flush", count=len(events))

        async with AsyncSessionFactory() as session:
            click_repo = ClickEventRepository(session)
            url_repo = URLRepository(session)

            db_events: list[dict[str, Any]] = []

            for raw in events:
                try:
                    url_id = uuid.UUID(raw["short_url_id"])

                    event_id = (
                        uuid.UUID(raw["event_id"])
                        if raw.get("event_id")
                        else uuid.uuid4()
                    )

                    db_events.append(
                        {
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
                            "created_at": datetime.fromisoformat(
                                raw["timestamp"]
                            ),
                        }
                    )

                except Exception as exc:
                    logger.error(
                        "analytics_event_parse_error",
                        error=str(exc)
                    )

            # Insert only events that have not been processed before.
            inserted_url_ids = await click_repo.bulk_insert(
                db_events
            )

            # Count only successfully inserted events.
            click_counts = Counter(inserted_url_ids)

            # Update URLs in a consistent order to reduce deadlock risk.
            for url_id, count in sorted(click_counts.items()):
                await url_repo.increment_click_count(
                    url_id,
                    by=count
                )

            # Commit event insertion and click counts together.
            await session.commit()

            logger.info(
                "analytics_flush_completed",
                received=len(events),
                valid=len(db_events),
                inserted=len(inserted_url_ids),
                duplicates=len(db_events) - len(inserted_url_ids),
                invalid=len(events) - len(db_events),
            )
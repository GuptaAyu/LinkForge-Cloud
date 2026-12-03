from __future__ import annotations

import asyncio
import json
import time
import uuid

from sqlalchemy import func, select
from redis.asyncio import Redis

from app.analytics.events import ClickEvent as AnalyticsEvent
from app.cache.analytics_cache import AnalyticsCache
from app.core.config import settings
from app.db.session import AsyncSessionFactory, engine
from app.models.click_event import ClickEvent
from app.models.short_url import ShortURL


STREAM = settings.ANALYTICS_STREAM_KEY
GROUP = settings.ANALYTICS_CONSUMER_GROUP
DEAD_LETTER = settings.ANALYTICS_DEAD_LETTER_KEY

passed = 0


def check(name, condition):
    global passed

    if not condition:
        raise AssertionError(f"FAILED: {name}")

    passed += 1
    print(f"PASSED: {name}", flush=True)


async def wait_until(condition, timeout=60):
    deadline = time.monotonic() + timeout

    while time.monotonic() < deadline:
        if await condition():
            return

        await asyncio.sleep(0.25)

    raise AssertionError(
        f"Condition not satisfied within {timeout} seconds"
    )


async def create_url():
    url_id = uuid.uuid4()

    async with AsyncSessionFactory() as session:
        url = ShortURL(
            id=url_id,
            original_url="https://example.com/analytics",
            short_code=uuid.uuid4().hex[:12],
            click_count=0,
        )

        session.add(url)
        await session.commit()

    return url_id


async def database_counts(url_id):
    async with AsyncSessionFactory() as session:
        result = await session.execute(
            select(ShortURL.click_count).where(
                ShortURL.id == url_id
            )
        )

        click_count = result.scalar_one()

        result = await session.execute(
            select(func.count())
            .select_from(ClickEvent)
            .where(ClickEvent.short_url_id == url_id)
        )

        event_count = result.scalar_one()

        return click_count, event_count


async def main():
    redis = Redis.from_url(
        settings.REDIS_URL,
        decode_responses=True,
    )

    cache = AnalyticsCache(redis)

    try:
        await cache.ensure_consumer_group()

        check(
            "Redis connectivity",
            await redis.ping(),
        )

        # Test 1: Batch processing and duplicate delivery.

        url_id = await create_url()

        events = [
            AnalyticsEvent(
                short_url_id=url_id
            ).to_dict()
            for _ in range(240)
        ]

        deliveries = events + events[:40]

        await asyncio.gather(
            *[
                cache.push_event(event)
                for event in deliveries
            ]
        )

        async def batch_completed():
            counts = await database_counts(url_id)

            pending = await cache.pending_count()
            stream_length = await cache.queue_length()

            return (
                counts == (240, 240)
                and pending == 0
                and stream_length == 0
            )

        await wait_until(batch_completed)

        check(
            "280 deliveries produce exactly 240 stored clicks",
            await database_counts(url_id) == (240, 240),
        )

        # Test 2: Simulate an abandoned Redis consumer.
        # Use a separate stream to avoid competing with
        # running workers while preparing the pending event.

        recovery_stream = f"ci:recovery:{uuid.uuid4().hex}"
        recovery_group = "recovery-test"

        try:
            await redis.xgroup_create(
                recovery_stream,
                recovery_group,
                id="0-0",
                mkstream=True,
            )

            recovery_url = await create_url()

            recovery_event = AnalyticsEvent(
                short_url_id=recovery_url
            ).to_dict()

            message_id = await redis.xadd(
                recovery_stream,
                {
                    "payload": json.dumps(recovery_event)
                },
            )

            await redis.xreadgroup(
                groupname=recovery_group,
                consumername="abandoned-consumer",
                streams={recovery_stream: ">"},
                count=1,
            )

            pending = await redis.xpending(
                recovery_stream,
                recovery_group,
            )

            check(
                "Abandoned event remains pending",
                pending["pending"] == 1,
            )

            await asyncio.sleep(3.2)

            result = await redis.xautoclaim(
                name=recovery_stream,
                groupname=recovery_group,
                consumername="replacement-consumer",
                min_idle_time=3000,
                start_id="0-0",
                count=1,
            )

            recovered = result[1]

            check(
                "Abandoned pending event reclaimed",
                len(recovered) == 1
                and recovered[0][0] == message_id,
            )

            # Forward the reclaimed event to the actual
            # analytics workers for database processing.

            payload = json.loads(
                recovered[0][1]["payload"]
            )

            await cache.push_event(payload)

            async def recovery_completed():
                return (
                    await database_counts(recovery_url)
                    == (1, 1)
                )

            await wait_until(recovery_completed)

            check(
                "Recovered event persisted exactly once",
                await database_counts(recovery_url) == (1, 1),
            )

            await redis.xack(
                recovery_stream,
                recovery_group,
                message_id,
            )

        finally:
            await redis.delete(recovery_stream)

        # Test 3: Dead-letter processing.

        malformed_id = await redis.xadd(
            STREAM,
            {"payload": "invalid-json"},
        )

        missing_event = AnalyticsEvent(
            short_url_id=uuid.uuid4()
        ).to_dict()

        missing_id = await cache.push_event(
            missing_event
        )

        expected_ids = {
            malformed_id,
            missing_id,
        }

        async def dead_letter_completed():
            entries = await redis.xrange(DEAD_LETTER)

            actual_ids = {
                fields.get("original_message_id")
                for _, fields in entries
            }

            return expected_ids.issubset(actual_ids)

        await wait_until(dead_letter_completed)

        check(
            "Malformed and missing URL events dead-lettered",
            await dead_letter_completed(),
        )

        # Test 4: Verify all events are acknowledged.

        async def stream_drained():
            return (
                await cache.pending_count() == 0
                and await cache.queue_length() == 0
            )

        await wait_until(stream_drained)

        check(
            "All analytics messages acknowledged and removed",
            await stream_drained(),
        )

        check(
            "Original click count remains correct",
            await database_counts(url_id) == (240, 240),
        )

    finally:
        await redis.aclose()
        await engine.dispose()


if __name__ == "__main__":
    start = time.monotonic()

    asyncio.run(main())

    print("\n" + "=" * 60)
    print(f"All {passed} analytics integration checks passed!")
    print(f"Execution time: {time.monotonic() - start:.2f}s")
    print("=" * 60)
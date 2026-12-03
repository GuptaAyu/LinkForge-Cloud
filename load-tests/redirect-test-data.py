from __future__ import annotations

import asyncio
import re
import sys
import time
import uuid

from redis.asyncio import Redis
from sqlalchemy import select, func

from app.core.config import settings
from app.db.session import AsyncSessionFactory, engine
from app.models.short_url import ShortURL
from app.models.click_event import ClickEvent

from app.models.user import User
from app.models.analytics_snapshot import AnalyticsSnapshot


URL_COUNT = 10
EXPECTED_PER_URL = 1000
EXPECTED_TOTAL = URL_COUNT * EXPECTED_PER_URL

VERIFY_TIMEOUT = 180
POLL_INTERVAL = 5

STREAM = settings.ANALYTICS_STREAM_KEY
GROUP = settings.ANALYTICS_CONSUMER_GROUP
DLQ = settings.ANALYTICS_DEAD_LETTER_KEY


def short_codes(run_id):
    return [
        f"lt-{run_id}-{index}"
        for index in range(URL_COUNT)
    ]


async def seed(run_id):
    codes = short_codes(run_id)

    async with AsyncSessionFactory() as session:
        existing = await session.execute(
            select(ShortURL.id).where(
                ShortURL.short_code.in_(codes)
            )
        )

        if existing.first() is not None:
            raise RuntimeError(
                "Test URLs already exist. Use a new RUN_ID."
            )

        for index, code in enumerate(codes):
            url = ShortURL(
                id=uuid.uuid4(),
                short_code=code,
                original_url=(
                    f"https://example.com/load-test/"
                    f"{run_id}/{index}"
                ),
                title=f"Load Test {run_id} - {index}",
                is_active=True,
                is_public=True,
                click_count=0,
            )

            session.add(url)

        await session.commit()

    print("\n=== TEST DATA CREATED ===")
    print(f"RUN_ID: {run_id}")

    for code in codes:
        print(f"Created: {code}")

    print(f"Total URLs: {URL_COUNT}")
    print(f"Expected clicks per URL: {EXPECTED_PER_URL}")
    print(f"Expected total clicks: {EXPECTED_TOTAL}")
    print("SEED PASSED")


async def database_counts(run_id):
    codes = short_codes(run_id)

    async with AsyncSessionFactory() as session:
        statement = (
            select(
                ShortURL.short_code,
                ShortURL.click_count,
                func.count(ClickEvent.id),
            )
            .outerjoin(
                ClickEvent,
                ClickEvent.short_url_id == ShortURL.id,
            )
            .where(
                ShortURL.short_code.in_(codes)
            )
            .group_by(
                ShortURL.id,
                ShortURL.short_code,
                ShortURL.click_count,
            )
            .order_by(ShortURL.short_code)
        )

        result = await session.execute(statement)

        return [
            (code, int(click_count), int(event_count))
            for code, click_count, event_count
            in result.all()
        ]


async def verify(run_id, expected_dlq):
    redis = Redis.from_url(
        settings.REDIS_URL,
        decode_responses=True,
    )

    deadline = time.monotonic() + VERIFY_TIMEOUT

    try:
        while True:
            rows = await database_counts(run_id)

            total_clicks = sum(
                row[1] for row in rows
            )

            total_events = sum(
                row[2] for row in rows
            )

            stream_length = await redis.xlen(STREAM)

            pending = await redis.xpending(
                STREAM,
                GROUP,
            )

            pending_count = pending["pending"]

            dlq_count = await redis.xlen(DLQ)

            print(
                f"Clicks={total_clicks}/{EXPECTED_TOTAL} | "
                f"Events={total_events}/{EXPECTED_TOTAL} | "
                f"Stream={stream_length} | "
                f"Pending={pending_count} | "
                f"DLQ={dlq_count}",
                flush=True,
            )

            if len(rows) != URL_COUNT:
                raise AssertionError(
                    "Expected exactly 10 test URLs"
                )

            if any(
                clicks > EXPECTED_PER_URL
                or events > EXPECTED_PER_URL
                for _, clicks, events in rows
            ):
                raise AssertionError(
                    "Unexpected extra analytics records"
                )

            if dlq_count != expected_dlq:
                raise AssertionError(
                    f"DLQ changed: "
                    f"{expected_dlq} -> {dlq_count}"
                )

            per_url_correct = all(
                clicks == EXPECTED_PER_URL
                and events == EXPECTED_PER_URL
                for _, clicks, events in rows
            )

            if (
                per_url_correct
                and total_clicks == EXPECTED_TOTAL
                and total_events == EXPECTED_TOTAL
                and stream_length == 0
                and pending_count == 0
            ):
                # Check again after a quiet period.
                await asyncio.sleep(POLL_INTERVAL)

                confirmed_rows = await database_counts(
                    run_id
                )

                confirmed_pending = await redis.xpending(
                    STREAM,
                    GROUP,
                )

                if (
                    confirmed_rows == rows
                    and await redis.xlen(STREAM) == 0
                    and confirmed_pending["pending"] == 0
                    and await redis.xlen(DLQ) == expected_dlq
                ):
                    break

            if time.monotonic() >= deadline:
                raise TimeoutError(
                    "Analytics verification timed out"
                )

            await asyncio.sleep(POLL_INTERVAL)

        print("\n=== PER-URL VERIFICATION ===")

        for code, clicks, events in rows:
            print(
                f"PASS: {code} | "
                f"click_count={clicks} | "
                f"stored_events={events}"
            )

        print("\n=== FINAL RESULTS ===")
        print(f"Expected redirects: {EXPECTED_TOTAL}")
        print(f"Stored click events: {total_events}")
        print(f"Total click counters: {total_clicks}")

        print("PASS: All 10 URL counters are correct")
        print("PASS: Expected analytics event counts")
        print("PASS: No extra analytics records detected")
        print("PASS: Redis stream drained")
        print("PASS: Pending queue drained")
        print("PASS: Dead-letter count unchanged")

        print("\nREDIRECT ANALYTICS TEST PASSED")

    finally:
        await redis.aclose()


async def main():
    try:
        if len(sys.argv) < 3:
            raise ValueError(
                "Usage: script.py seed RUN_ID "
                "or script.py verify RUN_ID DLQ_BASELINE"
            )

        mode = sys.argv[1]
        run_id = sys.argv[2]

        if not re.fullmatch(r"[a-f0-9]{12}", run_id):
            raise ValueError("Invalid RUN_ID")

        if mode == "seed":
            await seed(run_id)

        elif mode == "verify":
            if len(sys.argv) != 4:
                raise ValueError("DLQ baseline required")

            await verify(
                run_id,
                int(sys.argv[3]),
            )

        else:
            raise ValueError(f"Unknown mode: {mode}")

    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
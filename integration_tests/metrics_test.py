from __future__ import annotations

import asyncio
import json
import socket
import time
import uuid
import urllib.request
import urllib.error

from prometheus_client.parser import (
    text_string_to_metric_families,
)
from redis.asyncio import Redis
from sqlalchemy import func, select

from app.analytics.events import ClickEvent as AnalyticsEvent
from app.cache.analytics_cache import AnalyticsCache
from app.core.config import settings
from app.db.session import AsyncSessionFactory, engine
from app.models.click_event import ClickEvent
from app.models.short_url import ShortURL


STREAM = settings.ANALYTICS_STREAM_KEY
GROUP = settings.ANALYTICS_CONSUMER_GROUP

BACKEND_METRICS = "http://api:8000/internal/metrics"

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


def scrape_metrics(url):

    with urllib.request.urlopen(
        url,
        timeout=5,
    ) as response:

        if response.status != 200:
            raise AssertionError(
                f"Metrics endpoint failed: {url}"
            )

        body = response.read().decode("utf-8")

    return [
        sample
        for family in text_string_to_metric_families(body)
        for sample in family.samples
    ]


def worker_addresses():

    addresses = {
        result[4][0]
        for result in socket.getaddrinfo(
            "analytics-worker",
            9100,
            family=socket.AF_INET,
            type=socket.SOCK_STREAM,
        )
    }

    return sorted(addresses)


def worker_metrics(addresses):

    names = {
        "processed":
            "linkforge_analytics_events_processed_total",

        "duplicates":
            "linkforge_analytics_duplicate_events_total",

        "recovered":
            "linkforge_analytics_recovered_events_total",

        "dead_letter":
            "linkforge_analytics_dead_letter_events_total",

        "errors":
            "linkforge_analytics_processing_errors_total",

        "batches":
            "linkforge_analytics_batch_duration_seconds_count",

        "worker_up":
            "linkforge_analytics_worker_up",
    }

    totals = {
        key: 0.0
        for key in names
    }

    for address in addresses:

        samples = scrape_metrics(
            f"http://{address}:9100/metrics"
        )

        values = {
            sample.name: sample.value
            for sample in samples
            if not sample.labels
        }

        for key, metric_name in names.items():

            if metric_name not in values:
                raise AssertionError(
                    f"Missing metric {metric_name} "
                    f"from worker {address}"
                )

            totals[key] += values[metric_name]

    return totals


async def create_url(alias=None):

    url_id = uuid.uuid4()

    async with AsyncSessionFactory() as session:

        url = ShortURL(
            id=url_id,
            original_url="https://example.com/metrics-test",
            short_code=alias or uuid.uuid4().hex[:12],
            custom_alias=alias,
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


async def queue_drained(cache):

    return (
        await cache.queue_length() == 0
        and await cache.pending_count() == 0
    )


class NoRedirect(urllib.request.HTTPRedirectHandler):

    def redirect_request(
        self,
        req,
        fp,
        code,
        msg,
        headers,
        newurl,
    ):
        return None


def verify_alias_redirect():

    opener = urllib.request.build_opener(
        NoRedirect()
    )

    try:

        opener.open(
            "http://frontend/api-proxy/metrics",
            timeout=5,
        )

    except urllib.error.HTTPError as error:

        return (
            error.code == 302
            and error.headers.get("Location")
            == "https://example.com/metrics-test"
        )

    return False


def verify_blocked_path(path):

    try:

        urllib.request.urlopen(
            "http://frontend" + path,
            timeout=5,
        )

    except urllib.error.HTTPError as error:

        return error.code == 404

    return False


async def main():

    if settings.ENVIRONMENT != "testing":
        raise RuntimeError(
            "Run this test only in the isolated CI environment"
        )

    redis = Redis.from_url(
        settings.REDIS_URL,
        decode_responses=True,
    )

    cache = AnalyticsCache(redis)

    try:

        # -------------------------------------------------
        # 1. Verify backend monitoring endpoint.
        # -------------------------------------------------

        backend_samples = scrape_metrics(
            BACKEND_METRICS
        )

        backend_names = {
            sample.name
            for sample in backend_samples
        }

        check(
            "Backend internal metrics endpoint",
            "linkforge_analytics_events_published_total"
            in backend_names,
        )

        # -------------------------------------------------
        # 2. Discover both standalone workers.
        # -------------------------------------------------

        addresses = worker_addresses()

        check(
            "Exactly two worker replicas discovered",
            len(addresses) == 2,
        )

        print(
            f"Worker addresses: {addresses}",
            flush=True,
        )

        before = worker_metrics(addresses)

        check(
            "Both worker metrics endpoints active",
            before["worker_up"] == 2,
        )

        check(
            "Previous integration metrics reconciled",
            before["processed"] == 243
            and before["duplicates"] == 40
            and before["dead_letter"] == 2
            and before["errors"] == 0,
        )

        # -------------------------------------------------
        # 3. Verify empty stream before recovery test.
        # -------------------------------------------------

        await wait_until(
            lambda: queue_drained(cache)
        )

        check(
            "Analytics stream initially drained",
            await queue_drained(cache),
        )

        # -------------------------------------------------
        # 4. Create an actual abandoned pending event.
        # -------------------------------------------------

        recovery_url = await create_url()

        payload = AnalyticsEvent(
            short_url_id=recovery_url
        ).to_dict()

        abandoned_consumer = (
            f"abandoned-{uuid.uuid4().hex[:12]}"
        )

        async with redis.pipeline(
            transaction=True
        ) as pipeline:

            pipeline.xadd(
                STREAM,
                {
                    "payload": json.dumps(payload)
                },
            )

            pipeline.xreadgroup(
                groupname=GROUP,
                consumername=abandoned_consumer,
                streams={STREAM: ">"},
                count=1,
            )

            message_id, deliveries = (
                await pipeline.execute()
            )

        check(
            "Atomic abandoned message delivery",
            len(deliveries) == 1
            and len(deliveries[0][1]) == 1
            and deliveries[0][1][0][0] == message_id,
        )

        pending = await redis.xpending_range(
            STREAM,
            GROUP,
            min=message_id,
            max=message_id,
            count=1,
        )

        check(
            "Message belongs to abandoned consumer",
            len(pending) == 1
            and pending[0]["consumer"]
            == abandoned_consumer,
        )

        # -------------------------------------------------
        # 5. Allow real worker recovery.
        # -------------------------------------------------

        async def recovery_completed():

            return (
                await database_counts(recovery_url)
                == (1, 1)
                and await queue_drained(cache)
            )

        await wait_until(
            recovery_completed,
            timeout=60,
        )

        check(
            "Recovered event persisted exactly once",
            await database_counts(recovery_url)
            == (1, 1),
        )

        after = worker_metrics(addresses)

        check(
            "Actual worker recovery counter increased",
            after["recovered"]
            == before["recovered"] + 1,
        )

        check(
            "Processed counter increased exactly once",
            after["processed"]
            == before["processed"] + 1,
        )

        check(
            "Recovery introduced no duplicate events",
            after["duplicates"]
            == before["duplicates"],
        )

        check(
            "Recovery introduced no processing errors",
            after["errors"] == before["errors"],
        )

        # -------------------------------------------------
        # 6. Verify frontend metrics protection.
        # -------------------------------------------------

        blocked_paths = [
            "/internal/metrics",
            "/internal/metrics/",
            "/api-proxy/internal/metrics",
            "/api-proxy/internal/metrics/",
        ]

        for path in blocked_paths:

            check(
                f"Public monitoring path blocked: {path}",
                verify_blocked_path(path),
            )

        # -------------------------------------------------
        # 7. Verify metrics alias compatibility.
        # -------------------------------------------------

        alias_url = await create_url(
            alias="metrics"
        )

        check(
            "Existing metrics alias redirects correctly",
            verify_alias_redirect(),
        )

        async def alias_completed():

            return (
                await database_counts(alias_url)
                == (1, 1)
                and await queue_drained(cache)
            )

        await wait_until(alias_completed)

        check(
            "Metrics alias analytics persisted",
            await database_counts(alias_url)
            == (1, 1),
        )

        # -------------------------------------------------
        # 8. Final metric reconciliation.
        # -------------------------------------------------

        final = worker_metrics(addresses)

        print(
            "\nFinal aggregated worker metrics:",
            flush=True,
        )

        print(
            json.dumps(final, indent=2),
            flush=True,
        )

        check(
            "Final worker counters reconciled",
            final["processed"] == 245
            and final["duplicates"] == 40
            and final["recovered"]
            == before["recovered"] + 1
            and final["dead_letter"] == 2
            and final["errors"] == 0
            and final["worker_up"] == 2,
        )

        check(
            "Final analytics queue fully drained",
            await queue_drained(cache),
        )

        print("\n" + "=" * 60)

        print(
            f"All {passed} metrics integration checks passed!"
        )

        print("=" * 60)

    finally:

        await redis.aclose()

        await engine.dispose()


if __name__ == "__main__":

    asyncio.run(main())
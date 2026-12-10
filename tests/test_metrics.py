from __future__ import annotations

import uuid
from unittest.mock import AsyncMock

import pytest

from fastapi import FastAPI, BackgroundTasks
from httpx import ASGITransport, AsyncClient

from prometheus_client import REGISTRY

from app.analytics.processor import AnalyticsProcessor
from app.cache.analytics_cache import AnalyticsCache
from app.core.metrics import (
    HTTP_REQUESTS_IN_PROGRESS,
)
from app.middleware.metrics import PrometheusMiddleware
from app.services.redirect import RedirectService


def metric_value(name, labels=None):

    value = REGISTRY.get_sample_value(
        name,
        labels or {},
    )

    return 0.0 if value is None else value


@pytest.mark.asyncio
async def test_http_metrics_record_requests():

    app = FastAPI()

    app.add_middleware(PrometheusMiddleware)

    @app.get("/monitoring-test")
    async def endpoint():
        return {"status": "ok"}

    labels = {
        "method": "GET",
        "route": "/monitoring-test",
        "status": "200",
    }

    before = metric_value(
        "linkforge_http_requests_total",
        labels,
    )

    duration_before = metric_value(
        "linkforge_http_request_duration_seconds_count",
        {
            "method": "GET",
            "route": "/monitoring-test",
        },
    )

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as client:

        response = await client.get("/monitoring-test")

    assert response.status_code == 200

    assert metric_value(
        "linkforge_http_requests_total",
        labels,
    ) == before + 1

    assert metric_value(
        "linkforge_http_request_duration_seconds_count",
        {
            "method": "GET",
            "route": "/monitoring-test",
        },
    ) == duration_before + 1


@pytest.mark.asyncio
async def test_dynamic_routes_use_bounded_labels():

    app = FastAPI()

    app.add_middleware(PrometheusMiddleware)

    @app.get("/monitoring/{short_code}")
    async def endpoint(short_code: str):
        return {"code": short_code}

    labels = {
        "method": "GET",
        "route": "/monitoring/{short_code}",
        "status": "200",
    }

    before = metric_value(
        "linkforge_http_requests_total",
        labels,
    )

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as client:

        for code in ("abc123", "xyz456", "pqr789"):

            response = await client.get(
                f"/monitoring/{code}"
            )

            assert response.status_code == 200

            assert REGISTRY.get_sample_value(
                "linkforge_http_requests_total",
                {
                    "method": "GET",
                    "route": f"/monitoring/{code}",
                    "status": "200",
                },
            ) is None

    assert metric_value(
        "linkforge_http_requests_total",
        labels,
    ) == before + 3


@pytest.mark.asyncio
async def test_metrics_endpoint_excluded_from_http_counter():

    app = FastAPI()

    app.add_middleware(PrometheusMiddleware)

    @app.get("/internal/metrics")
    async def endpoint():
        return {"metrics": "test"}

    labels = {
        "method": "GET",
        "route": "/internal/metrics",
        "status": "200",
    }

    before = metric_value(
        "linkforge_http_requests_total",
        labels,
    )

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as client:

        response = await client.get("/internal/metrics")

    assert response.status_code == 200

    assert metric_value(
        "linkforge_http_requests_total",
        labels,
    ) == before


@pytest.mark.asyncio
async def test_http_error_metrics_and_gauge_cleanup():

    app = FastAPI()

    app.add_middleware(PrometheusMiddleware)

    @app.get("/monitoring-error")
    async def endpoint():
        raise RuntimeError("Intentional test failure")

    labels = {
        "method": "GET",
        "route": "/monitoring-error",
        "status": "500",
    }

    before = metric_value(
        "linkforge_http_requests_total",
        labels,
    )

    gauge_before = metric_value(
        "linkforge_http_requests_in_progress"
    )

    async with AsyncClient(
        transport=ASGITransport(
            app=app,
            raise_app_exceptions=False,
        ),
        base_url="http://test",
    ) as client:

        response = await client.get(
            "/monitoring-error"
        )

    assert response.status_code == 500

    assert metric_value(
        "linkforge_http_requests_total",
        labels,
    ) == before + 1

    assert metric_value(
        "linkforge_http_requests_in_progress"
    ) == gauge_before


@pytest.mark.asyncio
async def test_response_metrics_exclude_background_tasks():

    app = FastAPI()

    app.add_middleware(PrometheusMiddleware)

    observed = []

    gauge_before = metric_value(
        "linkforge_http_requests_in_progress"
    )

    async def background_task():

        observed.append(
            metric_value(
                "linkforge_http_requests_in_progress"
            )
        )

    @app.get("/monitoring-background")
    async def endpoint(tasks: BackgroundTasks):

        tasks.add_task(background_task)

        return {"status": "ok"}

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as client:

        response = await client.get(
            "/monitoring-background"
        )

    assert response.status_code == 200

    assert observed == [gauge_before]


@pytest.mark.asyncio
async def test_application_metrics_endpoint():

    from app.main import app

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as client:

        response = await client.get("/internal/metrics")

    assert response.status_code == 200

    assert "text/plain" in response.headers["content-type"]

    assert (
        "linkforge_http_requests_in_progress"
        in response.text
    )

    assert (
        "linkforge_analytics_events_processed_total"
        in response.text
    )

    assert (
        "linkforge_analytics_events_published_total"
        in response.text
    )


@pytest.mark.asyncio
async def test_analytics_publication_metric():

    redis = AsyncMock()

    redis.xadd.return_value = "123-0"

    cache = AnalyticsCache(redis)

    before = metric_value(
        "linkforge_analytics_events_published_total"
    )

    result = await cache.push_event(
        {"event_id": "test-event"}
    )

    assert result == "123-0"

    assert metric_value(
        "linkforge_analytics_events_published_total"
    ) == before + 1


@pytest.mark.asyncio
async def test_failed_publication_not_counted_as_success():

    redis = AsyncMock()

    redis.xadd.side_effect = RuntimeError(
        "Redis unavailable"
    )

    cache = AnalyticsCache(redis)

    before = metric_value(
        "linkforge_analytics_events_published_total"
    )

    with pytest.raises(RuntimeError):

        await cache.push_event(
            {"event_id": "test-event"}
        )

    assert metric_value(
        "linkforge_analytics_events_published_total"
    ) == before


@pytest.mark.asyncio
async def test_redirect_publication_failure_metric():

    analytics_cache = AsyncMock()

    analytics_cache.push_event.side_effect = RuntimeError(
        "Redis unavailable"
    )

    service = RedirectService(
        session=AsyncMock(),
        url_cache=AsyncMock(),
        analytics_cache=analytics_cache,
    )

    before = metric_value(
        "linkforge_analytics_publication_errors_total"
    )

    await service._enqueue_click(
        url_id=uuid.uuid4(),
        ip_address=None,
        user_agent="Mozilla/5.0",
        referrer=None,
    )

    assert metric_value(
        "linkforge_analytics_publication_errors_total"
    ) == before + 1


@pytest.mark.asyncio
async def test_dead_letter_metric():

    redis = AsyncMock()

    redis.xadd.return_value = "456-0"

    cache = AnalyticsCache(redis)

    before = metric_value(
        "linkforge_analytics_dead_letter_events_total"
    )

    await cache.move_to_dead_letter(
        message_id="123-0",
        fields={"payload": "invalid-json"},
        reason="Invalid event",
    )

    assert metric_value(
        "linkforge_analytics_dead_letter_events_total"
    ) == before + 1

    redis.xack.assert_awaited_once()
    redis.xdel.assert_awaited_once()


@pytest.mark.asyncio
async def test_failed_dead_letter_write_not_counted():

    redis = AsyncMock()

    redis.xadd.side_effect = RuntimeError(
        "Redis unavailable"
    )

    cache = AnalyticsCache(redis)

    before = metric_value(
        "linkforge_analytics_dead_letter_events_total"
    )

    with pytest.raises(RuntimeError):

        await cache.move_to_dead_letter(
            message_id="123-0",
            fields={"payload": "invalid-json"},
            reason="Invalid event",
        )

    assert metric_value(
        "linkforge_analytics_dead_letter_events_total"
    ) == before

    redis.xack.assert_not_awaited()
    redis.xdel.assert_not_awaited()


@pytest.mark.asyncio
async def test_analytics_batch_metrics(monkeypatch):

    processor = AnalyticsProcessor(
        AsyncMock()
    )

    persist = AsyncMock()

    monkeypatch.setattr(
        processor,
        "_persist_batch",
        persist,
    )

    size_before = metric_value(
        "linkforge_analytics_batch_size_sum"
    )

    duration_before = metric_value(
        "linkforge_analytics_batch_duration_seconds_count"
    )

    messages = [
        ("1-0", {"payload": "{}"}),
        ("2-0", {"payload": "{}"}),
    ]

    await processor._process_batch(messages)

    persist.assert_awaited_once_with(messages)

    assert metric_value(
        "linkforge_analytics_batch_size_sum"
    ) == size_before + 2

    assert metric_value(
        "linkforge_analytics_batch_duration_seconds_count"
    ) == duration_before + 1


@pytest.mark.asyncio
async def test_failed_batch_duration_recorded(monkeypatch):

    processor = AnalyticsProcessor(
        AsyncMock()
    )

    persist = AsyncMock(
        side_effect=RuntimeError("Database unavailable")
    )

    monkeypatch.setattr(
        processor,
        "_persist_batch",
        persist,
    )

    before = metric_value(
        "linkforge_analytics_batch_duration_seconds_count"
    )

    with pytest.raises(RuntimeError):

        await processor._process_batch(
            [("1-0", {"payload": "{}"})]
        )

    assert metric_value(
        "linkforge_analytics_batch_duration_seconds_count"
    ) == before + 1


@pytest.mark.asyncio
async def test_recovered_events_metric(monkeypatch):

    cache = AsyncMock()

    recovered = [
        ("1-0", {"payload": "{}"}),
        ("2-0", {"payload": "{}"}),
    ]

    cache.claim_pending_events.return_value = (
        "0-0",
        recovered,
    )

    cache.read_events.return_value = []

    processor = AnalyticsProcessor(cache)

    processor._running = True

    process_batch = AsyncMock()

    monkeypatch.setattr(
        processor,
        "_process_batch",
        process_batch,
    )

    before = metric_value(
        "linkforge_analytics_recovered_events_total"
    )

    await processor._flush()

    process_batch.assert_awaited_once_with(recovered)

    assert metric_value(
        "linkforge_analytics_recovered_events_total"
    ) == before + 2


@pytest.mark.asyncio
async def test_worker_status_resets_after_loop_exit():

    processor = AnalyticsProcessor(
        AsyncMock()
    )

    processor._running = False

    await processor._run()

    assert metric_value(
        "linkforge_analytics_worker_up"
    ) == 0
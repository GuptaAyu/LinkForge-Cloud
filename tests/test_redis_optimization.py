from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock

import pytest
from redis.asyncio import BlockingConnectionPool

from app.cache import client as redis_client
from app.cache.url_cache import URLCache
from app.core.config import settings
from app.services.redirect import RedirectService
from app.analytics.processor import AnalyticsProcessor


@pytest.mark.asyncio
async def test_redis_uses_blocking_connection_pool(monkeypatch):
    monkeypatch.setattr(redis_client, "_redis_client", None)

    try:
        client = await redis_client.get_redis()

        assert isinstance(
            client.connection_pool,
            BlockingConnectionPool,
        )

        assert (
            client.connection_pool.max_connections
            == settings.REDIS_POOL_SIZE
        )

        assert (
            client.connection_pool.timeout
            == settings.REDIS_POOL_TIMEOUT
        )

        assert await redis_client.get_redis() is client

    finally:
        await redis_client.close_redis()

    assert redis_client._redis_client is None


@pytest.mark.asyncio
async def test_hot_url_tracking_uses_single_redis_command():
    redis = AsyncMock()
    redis.eval.return_value = 101

    cache = URLCache(redis)

    result = await cache.track_click("test-url")

    assert result == 101

    redis.eval.assert_awaited_once()

    args = redis.eval.await_args.args

    assert args[1:] == (
        2,
        "hot:test-url",
        "url:test-url",
        3600,
        settings.HOT_URL_CLICK_THRESHOLD,
        settings.URL_CACHE_TTL * 2,
    )

    redis.incr.assert_not_awaited()
    redis.expire.assert_not_awaited()


@pytest.mark.asyncio
async def test_hot_url_tracking_failure_is_nonfatal():
    cache = AsyncMock()
    cache.track_click.side_effect = ConnectionError(
        "Redis unavailable"
    )

    service = RedirectService(
        session=MagicMock(),
        url_cache=cache,
        analytics_cache=AsyncMock(),
    )

    await service._track_click("test-url")

    cache.track_click.assert_awaited_once_with("test-url")


@pytest.mark.asyncio
async def test_cache_warming_failure_is_nonfatal():
    cache = AsyncMock()
    cache.set.side_effect = ConnectionError(
        "Redis unavailable"
    )

    service = RedirectService(
        session=MagicMock(),
        url_cache=cache,
        analytics_cache=AsyncMock(),
    )

    data = {"original_url": "https://example.com"}

    await service._warm_cache("test-url", data)

    cache.set.assert_awaited_once_with(
        "test-url",
        data,
    )


@pytest.mark.asyncio
async def test_consumer_group_initialized_once():
    cache = AsyncMock()

    processor = AnalyticsProcessor(cache)
    processor._running = True

    cycles = 0

    async def flush():
        nonlocal cycles

        cycles += 1

        if cycles == 3:
            processor._running = False

    processor._flush = AsyncMock(side_effect=flush)

    await processor._run()

    assert cycles == 3

    cache.ensure_consumer_group.assert_awaited_once()


@pytest.mark.asyncio
async def test_consumer_group_recreated_after_nogroup():
    from redis.exceptions import ResponseError

    cache = AsyncMock()

    processor = AnalyticsProcessor(cache)
    processor._running = True
    processor._wait = AsyncMock()

    cycles = 0

    async def flush():
        nonlocal cycles

        cycles += 1

        if cycles == 1:
            raise ResponseError("NOGROUP Consumer group missing")

        processor._running = False

    processor._flush = AsyncMock(side_effect=flush)

    await processor._run()

    assert cycles == 2
    assert cache.ensure_consumer_group.await_count == 2
from __future__ import annotations

from typing import Optional

from redis.asyncio import Redis, BlockingConnectionPool

from app.core.config import settings

_redis_client: Optional[Redis] = None


async def get_redis() -> Redis:
    global _redis_client

    if _redis_client is None:
        pool = BlockingConnectionPool.from_url(
            settings.REDIS_URL,
            encoding="utf-8",
            decode_responses=True,
            max_connections=settings.REDIS_POOL_SIZE,
            timeout=settings.REDIS_POOL_TIMEOUT,
        )

        _redis_client = Redis.from_pool(pool)

    return _redis_client


async def close_redis() -> None:
    global _redis_client

    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None

from __future__ import annotations

import asyncio
import signal

from app.cache.analytics_cache import AnalyticsCache
from app.cache.client import close_redis, get_redis
from app.core.config import settings
from app.core.logging import configure_logging, get_logger
from app.db.session import engine

from app.tasks.analytics_tasks import (
    start_analytics_worker,
    stop_analytics_worker,
)


configure_logging(debug=settings.DEBUG)

logger = get_logger(__name__)


async def main() -> None:

    stop_event = asyncio.Event()

    loop = asyncio.get_running_loop()

    def request_shutdown(*args) -> None:
        loop.call_soon_threadsafe(
            stop_event.set
        )

    # Register shutdown signal handlers.
    for sig in (
        signal.SIGINT,
        signal.SIGTERM,
    ):
        try:
            loop.add_signal_handler(
                sig,
                request_shutdown,
            )

        except NotImplementedError:
            # Windows compatibility
            signal.signal(
                sig,
                request_shutdown,
            )

    logger.info(
        "standalone_analytics_worker_starting"
    )

    try:
        redis = await get_redis()

        analytics_cache = AnalyticsCache(
            redis
        )

        await start_analytics_worker(
            analytics_cache
        )

        logger.info(
            "standalone_analytics_worker_started"
        )

        await stop_event.wait()

    finally:
        logger.info(
            "standalone_analytics_worker_shutting_down"
        )

        try:
            await stop_analytics_worker()

        finally:
            try:
                await close_redis()

            finally:
                await engine.dispose()

        logger.info(
            "standalone_analytics_worker_stopped"
        )


if __name__ == "__main__":
    asyncio.run(main())
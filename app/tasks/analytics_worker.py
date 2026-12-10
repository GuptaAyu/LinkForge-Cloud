from __future__ import annotations

import asyncio
import signal

from prometheus_client import start_http_server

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

METRICS_PORT = 9100


async def main() -> None:

    stop_event = asyncio.Event()

    loop = asyncio.get_running_loop()

    metrics_server = None
    metrics_thread = None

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
            # Windows compatibility.
            signal.signal(
                sig,
                request_shutdown,
            )

    logger.info(
        "standalone_analytics_worker_starting"
    )

    try:

        # Start an independent Prometheus HTTP server.
        metrics_server, metrics_thread = start_http_server(
            port=METRICS_PORT,
            addr="0.0.0.0",
        )

        logger.info(
            "analytics_metrics_server_started",
            port=METRICS_PORT,
        )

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
            try:
                await stop_analytics_worker()

            finally:
                try:
                    await close_redis()

                finally:
                    await engine.dispose()

        finally:

            if metrics_server is not None:

                try:
                    await asyncio.to_thread(
                        metrics_server.shutdown
                    )

                finally:
                    metrics_server.server_close()

                    if metrics_thread is not None:
                        await asyncio.to_thread(
                            metrics_thread.join,
                            2.0,
                        )

                logger.info(
                    "analytics_metrics_server_stopped"
                )

        logger.info(
            "standalone_analytics_worker_stopped"
        )


if __name__ == "__main__":
    asyncio.run(main())
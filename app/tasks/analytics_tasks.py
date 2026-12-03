from __future__ import annotations

from app.analytics.processor import AnalyticsProcessor
from app.cache.analytics_cache import AnalyticsCache


_processor: AnalyticsProcessor | None = None


async def start_analytics_worker(
    analytics_cache: AnalyticsCache,
) -> None:

    global _processor

    if _processor is not None:
        return

    processor = AnalyticsProcessor(
        analytics_cache
    )

    processor.start()

    _processor = processor


async def stop_analytics_worker() -> None:

    global _processor

    if _processor is None:
        return

    try:
        await _processor.stop()

    finally:
        _processor = None
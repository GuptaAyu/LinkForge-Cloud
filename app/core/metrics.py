from __future__ import annotations

from prometheus_client import Counter, Gauge, Histogram


# ============================================================
# HTTP metrics
# ============================================================

HTTP_REQUESTS = Counter(
    "linkforge_http_requests_total",
    "Total completed HTTP requests",
    ["method", "route", "status"],
)

HTTP_REQUEST_DURATION = Histogram(
    "linkforge_http_request_duration_seconds",
    "HTTP response duration in seconds",
    ["method", "route"],
    buckets=(
        0.005,
        0.01,
        0.025,
        0.05,
        0.1,
        0.25,
        0.5,
        0.75,
        1.0,
        1.5,
        2.5,
        5.0,
        10.0,
    ),
)

HTTP_REQUESTS_IN_PROGRESS = Gauge(
    "linkforge_http_requests_in_progress",
    "HTTP requests currently being processed",
)


# ============================================================
# Analytics publication metrics
# ============================================================

ANALYTICS_EVENTS_PUBLISHED = Counter(
    "linkforge_analytics_events_published_total",
    "Analytics events successfully published to Redis",
)

ANALYTICS_PUBLICATION_ERRORS = Counter(
    "linkforge_analytics_publication_errors_total",
    "Failed analytics event publication attempts",
)


# ============================================================
# Analytics processing metrics
# ============================================================

ANALYTICS_EVENTS_PROCESSED = Counter(
    "linkforge_analytics_events_processed_total",
    "New analytics events successfully committed to PostgreSQL",
)

ANALYTICS_DUPLICATE_EVENTS = Counter(
    "linkforge_analytics_duplicate_events_total",
    "Duplicate analytics deliveries detected during processing",
)

ANALYTICS_PROCESSING_ERRORS = Counter(
    "linkforge_analytics_processing_errors_total",
    "Analytics processing loop failures",
)

ANALYTICS_RECOVERED_EVENTS = Counter(
    "linkforge_analytics_recovered_events_total",
    "Pending analytics deliveries reclaimed from Redis",
)

ANALYTICS_DEAD_LETTER_EVENTS = Counter(
    "linkforge_analytics_dead_letter_events_total",
    "Successful dead-letter stream insertions",
)

ANALYTICS_BATCH_DURATION = Histogram(
    "linkforge_analytics_batch_duration_seconds",
    "Analytics batch processing attempt duration",
    buckets=(
        0.005,
        0.01,
        0.025,
        0.05,
        0.1,
        0.25,
        0.5,
        1.0,
        2.5,
        5.0,
        10.0,
        30.0,
    ),
)

ANALYTICS_BATCH_SIZE = Histogram(
    "linkforge_analytics_batch_size",
    "Number of deliveries in each analytics batch attempt",
    buckets=(
        1,
        5,
        10,
        25,
        50,
        75,
        100,
        200,
        500,
    ),
)

ANALYTICS_WORKER_UP = Gauge(
    "linkforge_analytics_worker_up",
    "Whether the analytics processing loop is running",
)
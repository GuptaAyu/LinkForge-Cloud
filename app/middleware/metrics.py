from __future__ import annotations

import time

from starlette.types import ASGIApp, Receive, Scope, Send, Message

from app.core.metrics import (
    HTTP_REQUESTS,
    HTTP_REQUEST_DURATION,
    HTTP_REQUESTS_IN_PROGRESS,
)


# ============================================================
# Monitoring exclusions
# ============================================================

EXCLUDED_PATHS = frozenset(
    {
        "/internal/metrics",
        "/api/v1/health",
        "/api/v1/health/live",
    }
)


# ============================================================
# Supported HTTP methods
# ============================================================

KNOWN_METHODS = frozenset(
    {
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "HEAD",
        "OPTIONS",
        "CONNECT",
        "TRACE",
    }
)


# ============================================================
# Prometheus middleware
# ============================================================

class PrometheusMiddleware:
    """
    Collect HTTP metrics using bounded route labels.

    Measure response duration without including background
    tasks executed after the final response body.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(
        self,
        scope: Scope,
        receive: Receive,
        send: Send,
    ) -> None:

        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        if scope.get("path") in EXCLUDED_PATHS:
            await self.app(scope, receive, send)
            return

        method = scope.get("method", "OTHER").upper()

        if method not in KNOWN_METHODS:
            method = "OTHER"

        started_at = time.perf_counter()

        status_code = 500
        recorded = False

        HTTP_REQUESTS_IN_PROGRESS.inc()

        def record_metrics() -> None:
            nonlocal recorded

            if recorded:
                return

            recorded = True

            route_object = scope.get("route")

            route = (
                getattr(route_object, "path_format", None)
                or getattr(route_object, "path", None)
                or "unmatched"
            )

            duration = time.perf_counter() - started_at

            HTTP_REQUESTS.labels(
                method=method,
                route=route,
                status=str(status_code),
            ).inc()

            HTTP_REQUEST_DURATION.labels(
                method=method,
                route=route,
            ).observe(duration)

            HTTP_REQUESTS_IN_PROGRESS.dec()

        async def send_wrapper(message: Message) -> None:
            nonlocal status_code

            if message["type"] == "http.response.start":
                status_code = message["status"]

            await send(message)

            if (
                message["type"] == "http.response.body"
                and not message.get("more_body", False)
            ):
                record_metrics()

        try:
            await self.app(
                scope,
                receive,
                send_wrapper,
            )

        finally:
            # Also record failed or interrupted requests
            # when no final response body was sent.
            record_metrics()
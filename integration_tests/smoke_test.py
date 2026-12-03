import asyncio
import json
import time
import uuid
import urllib.request
import urllib.error

from sqlalchemy import func, select
from redis.asyncio import Redis

from app.cache.rate_limiter import SlidingWindowRateLimiter
from app.db.session import AsyncSessionFactory, engine
from app.models.click_event import ClickEvent
from app.models.short_url import ShortURL


API = "http://api:8000"
FRONTEND = "http://frontend"
REDIS_URL = "redis://redis:6379/0"

passed = 0


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


opener = urllib.request.build_opener(NoRedirect())


def request(method, url, payload=None, token=None):
    headers = {"Content-Type": "application/json"}

    if token:
        headers["Authorization"] = f"Bearer {token}"

    data = json.dumps(payload).encode() if payload is not None else None

    req = urllib.request.Request(
        url,
        data=data,
        headers=headers,
        method=method
    )

    try:
        with opener.open(req, timeout=15) as response:
            return response.status, response.headers, response.read()

    except urllib.error.HTTPError as error:
        return error.code, error.headers, error.read()


def check(name, condition):
    global passed

    if not condition:
        raise AssertionError(f"FAILED: {name}")

    passed += 1
    print(f"PASSED: {name}", flush=True)


async def verify_redirect_analytics(url_id):
    """
    Wait for the standalone analytics worker to process
    both redirect events and persist them in PostgreSQL.
    """

    url_id = uuid.UUID(str(url_id))

    deadline = time.monotonic() + 30

    while time.monotonic() < deadline:

        async with AsyncSessionFactory() as session:

            clicks = await session.scalar(
                select(ShortURL.click_count).where(
                    ShortURL.id == url_id
                )
            )

            events = await session.scalar(
                select(func.count())
                .select_from(ClickEvent)
                .where(
                    ClickEvent.short_url_id == url_id
                )
            )

        if clicks == 2 and events == 2:
            return True

        # Detect unexpected duplicate processing.
        if clicks is not None and clicks > 2:
            return False

        if events > 2:
            return False

        await asyncio.sleep(0.25)

    return False


async def main():
    redis = Redis.from_url(
        REDIS_URL,
        decode_responses=True
    )

    try:
        unique_id = uuid.uuid4().hex[:12]
        email = f"ci-{unique_id}@example.com"
        password = "StrongPass123"
        destination = "https://example.com/long-path"

        # 1. Backend liveness
        status, _, body = request(
            "GET",
            f"{API}/api/v1/health/live"
        )

        check(
            "Backend liveness",
            status == 200
            and json.loads(body)["status"] == "alive"
        )

        # 2. Backend readiness
        status, _, body = request(
            "GET",
            f"{API}/api/v1/health"
        )

        check(
            "Backend readiness",
            status == 200 and json.loads(body) == {
                "api": "ok",
                "database": "ok",
                "redis": "ok"
            }
        )

        # 3. Frontend availability
        status, _, body = request(
            "GET",
            FRONTEND
        )

        check(
            "Frontend availability",
            status == 200 and b"<html" in body.lower()
        )

        # 4. Nginx reverse proxy
        status, _, body = request(
            "GET",
            f"{FRONTEND}/api-proxy/api/v1/health"
        )

        check(
            "Nginx reverse proxy",
            status == 200
            and json.loads(body)["database"] == "ok"
        )

        # 5. Real Redis connectivity
        check(
            "Redis connectivity",
            await redis.ping()
        )

        # 6. User registration
        status, _, body = request(
            "POST",
            f"{API}/api/v1/auth/register",
            {
                "email": email,
                "password": password,
                "full_name": "CI Test User"
            }
        )

        check(
            "User registration",
            status == 201
            and json.loads(body)["email"] == email
        )

        # 7. User login
        status, _, body = request(
            "POST",
            f"{API}/api/v1/auth/login",
            {
                "email": email,
                "password": password
            }
        )

        check(
            "User login",
            status == 200
            and "access_token" in json.loads(body)
        )

        token = json.loads(body)["access_token"]

        # 8. Authenticated user profile
        status, _, body = request(
            "GET",
            f"{API}/api/v1/auth/me",
            token=token
        )

        check(
            "JWT authentication",
            status == 200
            and json.loads(body)["email"] == email
        )

        # 9. Reject unauthenticated request
        status, _, _ = request(
            "GET",
            f"{API}/api/v1/auth/me"
        )

        check(
            "Unauthorized request rejected",
            status == 401
        )

        # 10. Create short URL through Nginx
        status, _, body = request(
            "POST",
            f"{FRONTEND}/api-proxy/api/v1/urls",
            {
                "original_url": destination
            },
            token=token
        )

        check(
            "Create short URL",
            status == 201
        )

        url_data = json.loads(body)

        short_code = url_data["short_code"]
        url_id = url_data["id"]

        cache_key = f"url:{short_code}"

        # 11. Retrieve stored URL
        status, _, body = request(
            "GET",
            f"{API}/api/v1/urls",
            token=token
        )

        check(
            "List stored URLs",
            status == 200
            and json.loads(body)["total"] >= 1
        )

        # 12. Force cache miss and verify DB fallback
        await redis.delete(cache_key)

        status, headers, _ = request(
            "GET",
            f"{API}/{short_code}"
        )

        check(
            "Database fallback redirect",
            status == 302
            and headers.get("Location") == destination
        )

        # 13. Verify Redis cache warming
        cached = None

        for _ in range(30):

            cached = await redis.get(cache_key)

            if cached:
                break

            await asyncio.sleep(0.2)

        check(
            "Redis cache warming",
            cached is not None
            and json.loads(cached)["original_url"] == destination
        )

        # 14. Verify cache expiration configuration
        ttl = await redis.ttl(cache_key)

        check(
            "Redis cache TTL",
            ttl > 0
        )

        # 15. Redirect with populated cache
        status, headers, _ = request(
            "GET",
            f"{API}/{short_code}"
        )

        check(
            "Redirect with populated cache",
            status == 302
            and headers.get("Location") == destination
        )

        # 16. Real Redis rate limiter
        limiter = SlidingWindowRateLimiter(redis)

        identifier = f"ci-{unique_id}"

        results = await asyncio.gather(*[
            limiter.is_allowed(
                identifier,
                limit=5,
                window=60,
                endpoint="integration"
            )
            for _ in range(10)
        ])

        allowed = sum(
            result[0] for result in results
        )

        rejected = len(results) - allowed

        check(
            "Concurrent Redis rate limiting",
            allowed == 5 and rejected == 5
        )

        # 17. Verify Redis sorted set
        rate_key = f"ratelimit:{identifier}:integration"

        check(
            "Rate limiter sorted set",
            await redis.zcard(rate_key) == 5
        )

        # 18. Verify asynchronous analytics processing
        # Both redirect events must be persisted before
        # deleting the URL.

        check(
            "Redirect analytics persisted in PostgreSQL",
            await verify_redirect_analytics(url_id)
        )

        # 19. Delete URL
        status, _, _ = request(
            "DELETE",
            f"{API}/api/v1/urls/{url_id}",
            token=token
        )

        check(
            "Delete short URL",
            status == 204
        )

        # 20. Verify cache invalidation
        check(
            "Redis cache invalidation",
            await redis.exists(cache_key) == 0
        )

        # 21. Verify deleted URL no longer redirects
        status, _, _ = request(
            "GET",
            f"{API}/{short_code}"
        )

        check(
            "Deleted URL unavailable",
            status in (404, 410)
        )

    finally:
        try:
            await redis.aclose()

        finally:
            await engine.dispose()


if __name__ == "__main__":

    start = time.monotonic()

    asyncio.run(main())

    print("\n" + "=" * 50)
    print(f"All {passed} integration checks passed!")
    print(f"Execution time: {time.monotonic() - start:.2f}s")
    print("=" * 50)
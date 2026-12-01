from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest
from httpx import AsyncClient

pytestmark = pytest.mark.asyncio


async def test_liveness_endpoint(client: AsyncClient):
    response = await client.get("/api/v1/health/live")

    assert response.status_code == 200
    assert response.json() == {"status": "alive"}


async def test_readiness_all_services_healthy(client: AsyncClient):
    response = await client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "api": "ok",
        "database": "ok",
        "redis": "ok"
    }


async def test_readiness_redis_failure(client, mock_redis):
    mock_redis.ping.side_effect = ConnectionError(
        "Redis unavailable"
    )

    response = await client.get("/api/v1/health")

    assert response.status_code == 503
    assert response.json()["redis"] == "error"
    assert response.json()["database"] == "ok"


async def test_readiness_database_failure(client, db_session):
    with patch.object(
        db_session,
        "execute",
        new_callable=AsyncMock
    ) as mock_execute:

        mock_execute.side_effect = ConnectionError(
            "Database unavailable"
        )

        response = await client.get("/api/v1/health")

    assert response.status_code == 503
    assert response.json()["database"] == "error"
    assert response.json()["redis"] == "ok"


async def test_liveness_during_redis_failure(client, mock_redis):
    mock_redis.ping.side_effect = ConnectionError(
        "Redis unavailable"
    )

    response = await client.get("/api/v1/health/live")

    assert response.status_code == 200
    assert response.json() == {"status": "alive"}


async def test_readiness_after_redis_recovery(client, mock_redis):
    mock_redis.ping.side_effect = ConnectionError(
        "Redis unavailable"
    )

    response = await client.get("/api/v1/health")
    assert response.status_code == 503

    # Simulate Redis recovery
    mock_redis.ping.side_effect = None
    mock_redis.ping.return_value = True

    response = await client.get("/api/v1/health")
    assert response.status_code == 200
from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from redis.asyncio import Redis

from app.cache.client import get_redis
from app.core.logging import get_logger
from app.db.session import get_db_session

router = APIRouter(tags=["Health"])
logger = get_logger(__name__)


@router.get("/health/live", summary="Liveness check")
async def liveness() -> dict:
    return {"status": "alive"}


@router.get("/health", summary="Readiness check")
async def health(
    session: AsyncSession = Depends(get_db_session),
    redis: Redis = Depends(get_redis),
) -> JSONResponse:

    status = {
        "api": "ok",
        "database": "unknown",
        "redis": "unknown"
    }

    # Check PostgreSQL
    try:
        await session.execute(text("SELECT 1"))
        status["database"] = "ok"

    except Exception as exc:
        logger.error("health_check_db_failure", error=str(exc))
        status["database"] = "error"

    # Check Redis
    try:
        await redis.ping()
        status["redis"] = "ok"

    except Exception as exc:
        logger.error("health_check_redis_failure", error=str(exc))
        status["redis"] = "error"

    # Determine overall health
    is_healthy = all(value == "ok" for value in status.values())

    return JSONResponse(
        status_code=200 if is_healthy else 503,
        content=status
    )
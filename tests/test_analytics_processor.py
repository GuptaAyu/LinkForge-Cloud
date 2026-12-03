from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest

from sqlalchemy import func, select

from app.analytics.processor import AnalyticsProcessor
from app.cache.analytics_cache import AnalyticsCache
from app.models.click_event import ClickEvent
from app.models.short_url import ShortURL


@pytest.fixture
def analytics_cache():

    cache = AsyncMock(spec=AnalyticsCache)

    cache.ensure_consumer_group.return_value = None
    cache.read_events.return_value = []
    cache.claim_pending_events.return_value = (
        "0-0",
        [],
    )

    return cache


@pytest.fixture
def processor(analytics_cache):

    return AnalyticsProcessor(
        analytics_cache
    )


@pytest.fixture
def processor_session(
    db_session,
    monkeypatch,
):

    context = MagicMock()

    context.__aenter__ = AsyncMock(
        return_value=db_session
    )

    context.__aexit__ = AsyncMock(
        return_value=False
    )

    factory = MagicMock(
        return_value=context
    )

    monkeypatch.setattr(
        "app.analytics.processor.AsyncSessionFactory",
        factory,
    )

    return db_session


async def create_url(session):

    url = ShortURL(
        id=uuid.uuid4(),
        original_url="https://example.com",
        short_code=uuid.uuid4().hex[:12],
        click_count=0,
    )

    session.add(url)

    await session.commit()

    return url


def make_message(
    url_id,
    message_id="1-0",
    event_id=None,
):

    payload = {
        "event_id": str(
            event_id or uuid.uuid4()
        ),
        "short_url_id": str(url_id),
        "timestamp": datetime.now(
            timezone.utc
        ).isoformat(),
    }

    return (
        message_id,
        {
            "payload": json.dumps(payload)
        },
    )


async def count_events(
    session,
    url_id,
):

    result = await session.execute(
        select(func.count())
        .select_from(ClickEvent)
        .where(
            ClickEvent.short_url_id == url_id
        )
    )

    return result.scalar_one()


# Test 1: Empty batch

@pytest.mark.asyncio
async def test_processor_empty_batch(
    processor,
    analytics_cache,
):

    await processor._process_batch([])

    analytics_cache.complete_events.assert_not_awaited()

    analytics_cache.move_to_dead_letter.assert_not_awaited()


# Test 2: Successful processing

@pytest.mark.asyncio
async def test_processor_successful_batch(
    processor,
    analytics_cache,
    processor_session,
):

    session = processor_session

    url = await create_url(session)

    message = make_message(url.id)

    await processor._process_batch(
        [message]
    )

    await session.refresh(url)

    assert url.click_count == 1

    assert await count_events(
        session,
        url.id,
    ) == 1

    analytics_cache.complete_events.assert_awaited_once_with(
        ["1-0"]
    )


# Test 3: Duplicate delivery

@pytest.mark.asyncio
async def test_processor_duplicate_delivery(
    processor,
    analytics_cache,
    processor_session,
):

    session = processor_session

    url = await create_url(session)

    event_id = uuid.uuid4()

    first = make_message(
        url.id,
        "1-0",
        event_id,
    )

    second = make_message(
        url.id,
        "2-0",
        event_id,
    )

    await processor._process_batch(
        [first]
    )

    await processor._process_batch(
        [second]
    )

    await session.refresh(url)

    assert url.click_count == 1

    assert await count_events(
        session,
        url.id,
    ) == 1

    assert analytics_cache.complete_events.await_count == 2


# Test 4: Malformed JSON

@pytest.mark.asyncio
async def test_processor_malformed_json(
    processor,
    analytics_cache,
):

    message = (
        "1-0",
        {
            "payload": "invalid-json"
        },
    )

    await processor._process_batch(
        [message]
    )

    analytics_cache.move_to_dead_letter.assert_awaited_once()

    analytics_cache.complete_events.assert_not_awaited()


# Test 5: Missing event ID

@pytest.mark.asyncio
async def test_processor_missing_event_id(
    processor,
    analytics_cache,
):

    message = (
        "1-0",
        {
            "payload": json.dumps(
                {
                    "short_url_id": str(
                        uuid.uuid4()
                    ),
                    "timestamp": datetime.now(
                        timezone.utc
                    ).isoformat(),
                }
            )
        },
    )

    await processor._process_batch(
        [message]
    )

    analytics_cache.move_to_dead_letter.assert_awaited_once()

    analytics_cache.complete_events.assert_not_awaited()


# Test 6: Missing URL

@pytest.mark.asyncio
async def test_processor_missing_url(
    processor,
    analytics_cache,
    processor_session,
):

    message = make_message(
        uuid.uuid4()
    )

    await processor._process_batch(
        [message]
    )

    analytics_cache.move_to_dead_letter.assert_awaited_once_with(
        message_id="1-0",
        fields=message[1],
        reason="Referenced URL does not exist",
    )

    analytics_cache.complete_events.assert_not_awaited()


# Test 7: Mixed valid and missing URLs

@pytest.mark.asyncio
async def test_processor_mixed_valid_and_missing_urls(
    processor,
    analytics_cache,
    processor_session,
):

    session = processor_session

    url = await create_url(session)

    valid = make_message(
        url.id,
        "1-0",
    )

    missing = make_message(
        uuid.uuid4(),
        "2-0",
    )

    await processor._process_batch(
        [valid, missing]
    )

    await session.refresh(url)

    assert url.click_count == 1

    assert await count_events(
        session,
        url.id,
    ) == 1

    analytics_cache.complete_events.assert_awaited_once_with(
        ["1-0"]
    )

    analytics_cache.move_to_dead_letter.assert_awaited_once_with(
        message_id="2-0",
        fields=missing[1],
        reason="Referenced URL does not exist",
    )


# Test 8: Database commit failure

@pytest.mark.asyncio
async def test_processor_database_failure(
    processor,
    analytics_cache,
    processor_session,
    monkeypatch,
):

    session = processor_session

    url = await create_url(session)

    message = make_message(url.id)

    async def fail_commit():
        raise RuntimeError(
            "Database unavailable"
        )

    with monkeypatch.context() as patch:

        patch.setattr(
            session,
            "commit",
            fail_commit,
        )

        with pytest.raises(
            RuntimeError,
            match="Database unavailable",
        ):

            await processor._process_batch(
                [message]
            )

    analytics_cache.complete_events.assert_not_awaited()

    await session.rollback()

    await session.refresh(url)

    assert url.click_count == 0

    assert await count_events(
        session,
        url.id,
    ) == 0


# Test 9: Acknowledgment failure and retry

@pytest.mark.asyncio
async def test_processor_ack_failure_and_retry(
    processor,
    analytics_cache,
    processor_session,
):

    session = processor_session

    url = await create_url(session)

    message = make_message(url.id)

    analytics_cache.complete_events.side_effect = (
        RuntimeError("Redis unavailable")
    )

    with pytest.raises(
        RuntimeError,
        match="Redis unavailable",
    ):

        await processor._process_batch(
            [message]
        )

    await session.refresh(url)

    assert url.click_count == 1

    assert await count_events(
        session,
        url.id,
    ) == 1

    analytics_cache.complete_events.side_effect = None

    # Simulate Redis redelivering the same event.
    await processor._process_batch(
        [message]
    )

    await session.refresh(url)

    assert url.click_count == 1

    assert await count_events(
        session,
        url.id,
    ) == 1


# Test 10: Pending event recovery

@pytest.mark.asyncio
async def test_processor_recovers_pending_events(
    processor,
    analytics_cache,
    processor_session,
):

    session = processor_session

    url = await create_url(session)

    message = make_message(url.id)

    analytics_cache.claim_pending_events.return_value = (
        "0-0",
        [message],
    )

    processor._running = True

    await processor._flush()

    await session.refresh(url)

    assert url.click_count == 1

    analytics_cache.claim_pending_events.assert_awaited_once()

    analytics_cache.complete_events.assert_awaited_once_with(
        ["1-0"]
    )


# Test 11: Dead-letter processing failure

@pytest.mark.asyncio
async def test_processor_dead_letter_failure(
    processor,
    analytics_cache,
):

    analytics_cache.move_to_dead_letter.side_effect = (
        RuntimeError("Redis unavailable")
    )

    message = (
        "1-0",
        {
            "payload": "invalid-json"
        },
    )

    with pytest.raises(
        RuntimeError,
        match="Redis unavailable",
    ):

        await processor._process_batch(
            [message]
        )

    analytics_cache.complete_events.assert_not_awaited()


# Test 12: Dead-letter write failure

@pytest.mark.asyncio
async def test_dead_letter_write_failure(
    mock_redis,
):

    cache = AnalyticsCache(
        mock_redis
    )

    mock_redis.xadd.side_effect = RuntimeError(
        "Redis write failed"
    )

    with pytest.raises(
        RuntimeError,
        match="Redis write failed",
    ):

        await cache.move_to_dead_letter(
            message_id="1-0",
            fields={
                "payload": "invalid-json"
            },
            reason="Invalid event",
        )

    mock_redis.xack.assert_not_awaited()

    mock_redis.xdel.assert_not_awaited()


# Test 13: Acknowledgment failure prevents deletion

@pytest.mark.asyncio
async def test_ack_failure_prevents_deletion(
    mock_redis,
):

    cache = AnalyticsCache(
        mock_redis
    )

    mock_redis.xack.side_effect = RuntimeError(
        "Acknowledgment failed"
    )

    with pytest.raises(
        RuntimeError,
        match="Acknowledgment failed",
    ):

        await cache.complete_events(
            ["1-0"]
        )

    mock_redis.xdel.assert_not_awaited()
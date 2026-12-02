from __future__ import annotations

import uuid
from collections import Counter
from datetime import datetime, timezone

import pytest
from sqlalchemy import func, select

from app.analytics.events import ClickEvent as AnalyticsEvent
from app.models.click_event import ClickEvent
from app.models.short_url import ShortURL
from app.repositories.click_event import ClickEventRepository
from app.repositories.url import URLRepository


async def create_test_url(db_session):
    url = ShortURL(
        id=uuid.uuid4(),
        original_url="https://example.com",
        short_code=uuid.uuid4().hex[:12],
        click_count=0,
    )

    db_session.add(url)
    await db_session.flush()

    return url


def create_event(url_id, event_id=None):
    return {
        "id": event_id or uuid.uuid4(),
        "short_url_id": url_id,
        "created_at": datetime.now(timezone.utc),
    }


async def process_events(db_session, events):
    click_repo = ClickEventRepository(db_session)
    url_repo = URLRepository(db_session)

    inserted_url_ids = await click_repo.bulk_insert(events)

    click_counts = Counter(inserted_url_ids)

    for url_id, count in sorted(click_counts.items()):
        await url_repo.increment_click_count(
            url_id,
            by=count
        )

    await db_session.commit()

    return inserted_url_ids


async def get_event_count(db_session, url_id):
    result = await db_session.execute(
        select(func.count())
        .select_from(ClickEvent)
        .where(ClickEvent.short_url_id == url_id)
    )

    return result.scalar_one()


def test_event_id_is_unique():
    url_id = uuid.uuid4()

    event1 = AnalyticsEvent(short_url_id=url_id)
    event2 = AnalyticsEvent(short_url_id=url_id)

    assert event1.event_id != event2.event_id


def test_event_id_remains_stable():
    event = AnalyticsEvent(
        short_url_id=uuid.uuid4()
    )

    first = event.to_dict()
    second = event.to_dict()

    assert first["event_id"] == second["event_id"]
    assert first["event_id"] == str(event.event_id)


@pytest.mark.asyncio
async def test_empty_event_batch(db_session):
    repo = ClickEventRepository(db_session)

    result = await repo.bulk_insert([])

    assert result == []


@pytest.mark.asyncio
async def test_single_event_insert(db_session):
    url = await create_test_url(db_session)

    event = create_event(url.id)

    inserted = await process_events(
        db_session,
        [event]
    )

    await db_session.refresh(url)

    assert len(inserted) == 1
    assert url.click_count == 1
    assert await get_event_count(db_session, url.id) == 1


@pytest.mark.asyncio
async def test_duplicate_event_same_batch(db_session):
    url = await create_test_url(db_session)

    event = create_event(url.id)

    inserted = await process_events(
        db_session,
        [event, event]
    )

    await db_session.refresh(url)

    assert len(inserted) == 1
    assert url.click_count == 1
    assert await get_event_count(db_session, url.id) == 1


@pytest.mark.asyncio
async def test_duplicate_event_across_batches(db_session):
    url = await create_test_url(db_session)

    event = create_event(url.id)

    first = await process_events(
        db_session,
        [event]
    )

    second = await process_events(
        db_session,
        [event]
    )

    await db_session.refresh(url)

    assert len(first) == 1
    assert len(second) == 0
    assert url.click_count == 1
    assert await get_event_count(db_session, url.id) == 1


@pytest.mark.asyncio
async def test_multiple_unique_events(db_session):
    url = await create_test_url(db_session)

    events = [
        create_event(url.id)
        for _ in range(10)
    ]

    inserted = await process_events(
        db_session,
        events
    )

    await db_session.refresh(url)

    assert len(inserted) == 10
    assert url.click_count == 10
    assert await get_event_count(db_session, url.id) == 10


@pytest.mark.asyncio
async def test_mixed_unique_and_duplicate_events(db_session):
    url = await create_test_url(db_session)

    event1 = create_event(url.id)
    event2 = create_event(url.id)
    event3 = create_event(url.id)

    events = [
        event1,
        event2,
        event1,
        event3,
        event2,
    ]

    inserted = await process_events(
        db_session,
        events
    )

    await db_session.refresh(url)

    assert len(inserted) == 3
    assert url.click_count == 3
    assert await get_event_count(db_session, url.id) == 3


@pytest.mark.asyncio
async def test_events_for_multiple_urls(db_session):
    url1 = await create_test_url(db_session)
    url2 = await create_test_url(db_session)

    event1 = create_event(url1.id)
    event2 = create_event(url1.id)
    event3 = create_event(url2.id)

    events = [
        event1,
        event2,
        event3,
        event1,
        event3,
    ]

    inserted = await process_events(
        db_session,
        events
    )

    await db_session.refresh(url1)
    await db_session.refresh(url2)

    assert len(inserted) == 3

    assert url1.click_count == 2
    assert url2.click_count == 1

    assert await get_event_count(db_session, url1.id) == 2
    assert await get_event_count(db_session, url2.id) == 1
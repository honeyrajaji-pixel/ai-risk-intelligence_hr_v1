"""Generic RSS feed fetcher using feedparser."""

import structlog
import feedparser
from datetime import datetime, timezone, timedelta
from time import mktime

from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.signal import RawSignal, SignalSource
from app.ingestion.deduplicator import compute_content_hash, signal_exists, is_semantically_duplicate
from app.ingestion.sources import FeedSource

logger = structlog.get_logger()


def parse_published_date(entry) -> datetime | None:
    """Extract published date from a feed entry."""
    for attr in ("published_parsed", "updated_parsed"):
        parsed = getattr(entry, attr, None)
        if parsed:
            return datetime.fromtimestamp(mktime(parsed), tz=timezone.utc)
    return None


def fetch_feed(feed_source: FeedSource, db: Session) -> list[RawSignal]:
    """Fetch a single RSS feed and return new (non-duplicate) signals."""
    logger.info("fetching_rss_feed", name=feed_source.name, url=feed_source.url)

    try:
        feed = feedparser.parse(feed_source.url)
    except Exception as e:
        logger.error("rss_fetch_failed", name=feed_source.name, error=str(e))
        return []

    if feed.bozo and not feed.entries:
        logger.warning("rss_feed_malformed", name=feed_source.name, error=str(feed.bozo_exception))
        return []

    new_signals = []
    settings = get_settings()
    max_age_cutoff = datetime.now(timezone.utc) - timedelta(days=settings.MAX_SIGNAL_AGE_DAYS)
    skipped_old = 0

    for entry in feed.entries:
        title = getattr(entry, "title", "").strip()
        # Try to get full content, fall back to summary
        content = ""
        if hasattr(entry, "content") and entry.content:
            content = entry.content[0].get("value", "")
        elif hasattr(entry, "summary"):
            content = entry.summary or ""

        if not title:
            continue

        # Reject signals older than max age
        published_at = parse_published_date(entry)
        if published_at and published_at < max_age_cutoff:
            skipped_old += 1
            continue

        # Use summary if content is empty
        if not content:
            content = title

        content_hash = compute_content_hash(title, content)

        if signal_exists(db, content_hash):
            continue

        # Semantic dedup: skip if a very similar signal already exists
        if is_semantically_duplicate(title, content):
            skipped_old += 1
            continue

        signal = RawSignal(
            source=feed_source.source_type,
            source_url=getattr(entry, "link", None),
            title=title,
            content=content,
            published_at=published_at,
            content_hash=content_hash,
            metadata_json={
                "feed_name": feed_source.name,
                "category_hint": feed_source.category_hint,
                "author": getattr(entry, "author", None),
                "tags": [t.get("term", "") for t in getattr(entry, "tags", [])],
            },
            is_processed=False,
        )
        new_signals.append(signal)

    logger.info(
        "rss_feed_fetched",
        name=feed_source.name,
        total_entries=len(feed.entries),
        new_signals=len(new_signals),
        skipped_old=skipped_old,
    )

    return new_signals


def fetch_all_feeds(db: Session) -> int:
    """Fetch all configured RSS feeds and persist new signals.

    Uses database-configured sources (DataSource table) if any exist,
    otherwise falls back to the hardcoded ALL_FEEDS list.
    """
    from sqlalchemy import select
    from app.models.source import DataSource

    feed_sources: list[FeedSource] = []

    # Try to load active sources from database
    db_sources = db.execute(
        select(DataSource).where(
            DataSource.is_active == True,
            DataSource.source_type.in_([
                "rss_bis", "rss_ecb", "rss_reuters", "rss_custom",
            ]),
        )
    ).scalars().all()

    if db_sources:
        for src in db_sources:
            source_enum = _map_source_type(src.source_type)
            category_hint = (src.config_json or {}).get("category_hint", "regulatory")
            feed_sources.append(
                FeedSource(
                    name=src.name,
                    url=src.url,
                    source_type=source_enum,
                    category_hint=category_hint,
                )
            )
            # Update last_fetched_at
            src.last_fetched_at = datetime.now(timezone.utc)

        db.commit()
        logger.info("using_db_sources", count=len(feed_sources))
    else:
        # Fall back to hardcoded sources
        from app.ingestion.sources import ALL_FEEDS
        feed_sources = ALL_FEEDS
        logger.info("using_hardcoded_sources", count=len(feed_sources))

    total_new = 0
    for feed_source in feed_sources:
        new_signals = fetch_feed(feed_source, db)
        if new_signals:
            db.add_all(new_signals)
            db.commit()
            total_new += len(new_signals)

    logger.info("all_feeds_fetched", total_new_signals=total_new)
    return total_new


def _map_source_type(source_type: str) -> SignalSource:
    """Map a source_type string to SignalSource enum."""
    mapping = {
        "rss_bis": SignalSource.RSS_BIS,
        "rss_ecb": SignalSource.RSS_ECB,
        "rss_reuters": SignalSource.RSS_REUTERS,
    }
    return mapping.get(source_type, SignalSource.RSS_BIS)

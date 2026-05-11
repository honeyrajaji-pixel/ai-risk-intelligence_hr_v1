"""NewsAPI.org client for fetching financial risk news."""

import structlog
import httpx
from datetime import datetime, timezone, timedelta

from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.signal import RawSignal, SignalSource
from app.ingestion.deduplicator import compute_content_hash, signal_exists, is_semantically_duplicate
from app.ingestion.sources import NEWSAPI_QUERIES

logger = structlog.get_logger()

NEWSAPI_BASE_URL = "https://newsapi.org/v2/everything"


def fetch_newsapi(db: Session) -> int:
    """Fetch news from NewsAPI for all configured queries."""
    settings = get_settings()

    if not settings.NEWSAPI_KEY:
        logger.warning("newsapi_key_missing", message="NEWSAPI_KEY not configured, skipping")
        return 0

    total_new = 0
    max_age_cutoff = datetime.now(timezone.utc) - timedelta(days=settings.MAX_SIGNAL_AGE_DAYS)
    from_date = (datetime.now(timezone.utc) - timedelta(days=3)).strftime("%Y-%m-%d")

    for query_config in NEWSAPI_QUERIES:
        try:
            response = httpx.get(
                NEWSAPI_BASE_URL,
                params={
                    "q": query_config["query"],
                    "from": from_date,
                    "sortBy": "publishedAt",
                    "language": "en",
                    "pageSize": 20,
                    "apiKey": settings.NEWSAPI_KEY,
                },
                timeout=30.0,
            )
            response.raise_for_status()
            data = response.json()

        except Exception as e:
            logger.error("newsapi_fetch_failed", query=query_config["query"], error=str(e))
            continue

        articles = data.get("articles", [])
        new_signals = []

        for article in articles:
            title = (article.get("title") or "").strip()
            content = (article.get("content") or article.get("description") or "").strip()

            if not title or title == "[Removed]":
                continue

            content_hash = compute_content_hash(title, content)
            if signal_exists(db, content_hash):
                continue

            # Semantic dedup: skip if a very similar signal already exists
            if is_semantically_duplicate(title, content):
                continue

            published_at = None
            if article.get("publishedAt"):
                try:
                    published_at = datetime.fromisoformat(
                        article["publishedAt"].replace("Z", "+00:00")
                    )
                except (ValueError, TypeError):
                    pass

            # Reject signals older than max age
            if published_at and published_at < max_age_cutoff:
                continue

            signal = RawSignal(
                source=SignalSource.NEWSAPI,
                source_url=article.get("url"),
                title=title,
                content=content,
                published_at=published_at,
                content_hash=content_hash,
                metadata_json={
                    "category_hint": query_config["category_hint"],
                    "source_name": article.get("source", {}).get("name"),
                    "author": article.get("author"),
                    "image_url": article.get("urlToImage"),
                },
                is_processed=False,
            )
            new_signals.append(signal)

        if new_signals:
            db.add_all(new_signals)
            db.commit()
            total_new += len(new_signals)

        logger.info(
            "newsapi_query_fetched",
            query=query_config["query"],
            total_articles=len(articles),
            new_signals=len(new_signals),
        )

    logger.info("newsapi_fetch_complete", total_new_signals=total_new)
    return total_new

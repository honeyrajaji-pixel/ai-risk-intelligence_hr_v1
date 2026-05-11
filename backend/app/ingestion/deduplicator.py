"""Content-hash and semantic deduplication for incoming signals."""

import hashlib
import structlog

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.signal import RawSignal

logger = structlog.get_logger()

SEMANTIC_SIMILARITY_THRESHOLD = 0.92


def compute_content_hash(title: str, content: str) -> str:
    """Generate a SHA-256 hash from title + content for deduplication."""
    normalized = f"{title.strip().lower()}|{content.strip().lower()}"
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def signal_exists(db: Session, content_hash: str) -> bool:
    """Check if a signal with this content hash already exists."""
    result = db.execute(
        select(RawSignal.id).where(RawSignal.content_hash == content_hash).limit(1)
    )
    return result.scalar_one_or_none() is not None


def is_semantically_duplicate(title: str, content: str) -> bool:
    """Check if a semantically similar signal already exists in the vector store.

    Uses Qdrant to find signals with cosine similarity above threshold.
    Returns True if a near-duplicate is found.
    """
    try:
        from app.vector.embeddings import get_embedding
        from app.vector.collections import RISK_SIGNALS_COLLECTION
        from qdrant_client import QdrantClient
        from app.config import get_settings

        settings = get_settings()
        client = QdrantClient(host=settings.QDRANT_HOST, port=settings.QDRANT_PORT)

        # Embed the candidate signal
        text = f"{title}. {content[:500]}"
        embedding = get_embedding(text)

        # Search for similar existing signals
        results = client.search(
            collection_name=RISK_SIGNALS_COLLECTION,
            query_vector=embedding,
            limit=1,
            score_threshold=SEMANTIC_SIMILARITY_THRESHOLD,
        )

        if results:
            logger.info(
                "semantic_duplicate_found",
                title=title[:60],
                similarity=round(results[0].score, 3),
                match_id=results[0].id,
            )
            return True

        return False

    except Exception as e:
        # Don't block ingestion if vector search fails
        logger.debug("semantic_dedup_skipped", error=str(e))
        return False

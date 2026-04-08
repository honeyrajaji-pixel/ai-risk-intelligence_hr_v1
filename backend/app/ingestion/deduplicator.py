"""Content-hash based deduplication for incoming signals."""

import hashlib

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.signal import RawSignal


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

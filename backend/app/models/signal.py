import enum
from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class SignalSource(str, enum.Enum):
    RSS_BIS = "rss_bis"
    RSS_ECB = "rss_ecb"
    RSS_REUTERS = "rss_reuters"
    NEWSAPI = "newsapi"
    CSV_UPLOAD = "csv_upload"


class RawSignal(Base, TimestampMixin):
    __tablename__ = "raw_signals"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    source: Mapped[SignalSource] = mapped_column(Enum(SignalSource))
    source_url: Mapped[str | None] = mapped_column(String(2048))
    title: Mapped[str] = mapped_column(String(512))
    content: Mapped[str] = mapped_column(Text)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    content_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    metadata_json: Mapped[dict | None] = mapped_column(JSON)
    is_processed: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    # Link to the authoritative source in ingestion_sources. Nullable because
    # legacy rows have no link; new fetchers populate this.
    source_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ingestion_sources.id", ondelete="SET NULL"),
        nullable=True, index=True,
    )

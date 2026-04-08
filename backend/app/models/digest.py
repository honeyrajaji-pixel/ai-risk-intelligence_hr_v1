from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, Integer, JSON, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class DailyDigest(Base, TimestampMixin):
    __tablename__ = "daily_digests"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    digest_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), unique=True, index=True)
    summary: Mapped[str] = mapped_column(Text)
    top_risks_json: Mapped[list] = mapped_column(JSON)
    category_breakdown_json: Mapped[dict] = mapped_column(JSON)
    new_signals_count: Mapped[int] = mapped_column(Integer)
    critical_alerts_count: Mapped[int] = mapped_column(Integer)

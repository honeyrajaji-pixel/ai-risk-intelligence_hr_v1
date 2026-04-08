from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class IntelligenceBrief(Base, TimestampMixin):
    __tablename__ = "intelligence_briefs"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    brief_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), unique=True, index=True)
    narrative: Mapped[str] = mapped_column(Text)
    clusters_json: Mapped[list | None] = mapped_column(JSON)
    trends_json: Mapped[dict | None] = mapped_column(JSON)
    actions_json: Mapped[list | None] = mapped_column(JSON)
    region_filter: Mapped[str | None] = mapped_column(String(128), nullable=True)

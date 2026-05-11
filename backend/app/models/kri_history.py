"""KRI history snapshots for tracking threshold value changes over time."""

from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, Float, ForeignKey, String, Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class KRISnapshot(Base):
    __tablename__ = "kri_snapshots"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    threshold_id: Mapped[UUID] = mapped_column(ForeignKey("kri_thresholds.id"), index=True)
    domain_slug: Mapped[str] = mapped_column(String(64), index=True)
    variable_slug: Mapped[str] = mapped_column(String(64))
    value: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(10))  # green, amber, red, unknown
    green_max: Mapped[float] = mapped_column(Float)
    amber_max: Mapped[float] = mapped_column(Float)
    risk_count: Mapped[int] = mapped_column(Integer, default=0)
    snapshot_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)

from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, Float, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin


class KRIThreshold(Base, TimestampMixin):
    __tablename__ = "kri_thresholds"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    domain_id: Mapped[UUID] = mapped_column(ForeignKey("domains.id"), index=True)
    variable_slug: Mapped[str] = mapped_column(String(64), index=True)
    green_max: Mapped[float] = mapped_column(Float)
    amber_max: Mapped[float] = mapped_column(Float)
    current_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    unit: Mapped[str] = mapped_column(String(40), default="percent")
    # "higher_is_worse" (default) or "higher_is_better" — used by the projected-KRI
    # evaluator to flip the comparison for metrics like SCR or investment yield.
    direction: Mapped[str] = mapped_column(String(20), default="higher_is_worse")
    last_updated: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    domain = relationship("Domain", lazy="selectin")

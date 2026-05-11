from uuid import UUID, uuid4

from sqlalchemy import Float, ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class CompositeKriRule(Base, TimestampMixin):
    """A weighted-sum rule for a composite KRI.

    target = Σ (weight_i · Δconstituent_i)

    Replaces the hardcoded COMPOSITE_RULES dict in simulator.py — the dict
    is replaced by a runtime query of this table grouped by target_micro_id.
    """

    __tablename__ = "composite_kri_rules"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    target_micro_id: Mapped[UUID] = mapped_column(
        ForeignKey("domain_micro_variables.id", ondelete="CASCADE"), index=True
    )
    constituent_micro_id: Mapped[UUID] = mapped_column(
        ForeignKey("domain_micro_variables.id", ondelete="CASCADE")
    )
    weight: Mapped[float] = mapped_column(Float)
    rationale: Mapped[str] = mapped_column(Text)
    literature_ref: Mapped[str | None] = mapped_column(Text, nullable=True)

    __table_args__ = (
        UniqueConstraint(
            "target_micro_id", "constituent_micro_id",
            name="uq_composite_target_constituent_pair",
        ),
    )

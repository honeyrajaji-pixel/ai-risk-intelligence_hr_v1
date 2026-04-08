import enum
from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import Boolean, DateTime, Enum, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin


class RiskCategory(str, enum.Enum):
    CREDIT = "credit"
    FRAUD = "fraud"
    MARKET = "market"
    OPERATIONAL = "operational"
    MODEL = "model"
    REGULATORY = "regulatory"
    CLIMATE = "climate"
    CYBER = "cyber"


class RiskSubcategory(Base, TimestampMixin):
    """Reference table for risk subcategories / themes.

    No FK from RiskItem — AI agents can invent new subcategories freely.
    This table provides seed data for UI dropdowns, colours, and descriptions.
    """

    __tablename__ = "risk_subcategories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    label: Mapped[str] = mapped_column(String(128))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    primary_categories: Mapped[list | None] = mapped_column(JSON)
    color: Mapped[str | None] = mapped_column(String(20), nullable=True)
    is_seed: Mapped[bool] = mapped_column(Boolean, default=True)


class RiskItem(Base, TimestampMixin):
    __tablename__ = "risk_items"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    raw_signal_id: Mapped[UUID] = mapped_column(ForeignKey("raw_signals.id"), index=True)
    category: Mapped[RiskCategory] = mapped_column(Enum(RiskCategory), index=True)
    subcategory: Mapped[str | None] = mapped_column(String(128), index=True, nullable=True)
    tags_json: Mapped[list | None] = mapped_column(JSON, nullable=True)
    severity: Mapped[int] = mapped_column(Integer)
    confidence: Mapped[float] = mapped_column(Float)
    title: Mapped[str] = mapped_column(String(512))
    summary: Mapped[str] = mapped_column(Text)
    entities_json: Mapped[list | None] = mapped_column(JSON)
    regions_json: Mapped[list | None] = mapped_column(JSON)
    sentiment: Mapped[float | None] = mapped_column(Float)
    alert_level: Mapped[str | None] = mapped_column(String(20))
    agent_used: Mapped[str] = mapped_column(String(64))
    processing_metadata: Mapped[dict | None] = mapped_column(JSON)
    qdrant_point_id: Mapped[str | None] = mapped_column(String(64))
    neo4j_node_id: Mapped[str | None] = mapped_column(String(64))
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    domain_scores_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    domain_impacts_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    regulations_json: Mapped[list | None] = mapped_column(JSON, nullable=True)

    raw_signal = relationship("RawSignal", lazy="selectin")

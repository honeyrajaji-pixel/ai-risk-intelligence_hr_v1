"""Scenario run history for tracking simulation results over time."""

from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, JSON
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ScenarioRun(Base):
    __tablename__ = "scenario_runs"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    scenario_id: Mapped[UUID] = mapped_column(ForeignKey("scenarios.id"), index=True)
    matched_risk_count: Mapped[int] = mapped_column(Integer)
    kri_breaches: Mapped[int] = mapped_column(Integer)
    total_degraded: Mapped[int] = mapped_column(Integer)
    affected_domains: Mapped[int] = mapped_column(Integer)
    domain_impacts_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    narrative: Mapped[str | None] = mapped_column(String, nullable=True)
    region: Mapped[str | None] = mapped_column(String(100), nullable=True)
    run_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)

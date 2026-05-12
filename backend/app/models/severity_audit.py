"""Severity-rubric audit log.

Append-only history of every analyst override on a risk item's severity
breakdown. The `risk_items.severity_breakdown_json` blob is the current
state; this table is the history of how we got there.
"""
from __future__ import annotations

from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class SeverityAuditLog(Base):
    __tablename__ = "severity_audit_log"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    risk_item_id: Mapped[UUID] = mapped_column(
        ForeignKey("risk_items.id", ondelete="CASCADE"), index=True
    )
    # Free-form analyst identifier — auth not wired yet; defaults to "analyst".
    analyst_id: Mapped[str] = mapped_column(String(128))
    analyst_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    # One of: 'category', 'entities', 'sentiment', 'source', 'geo', 'time',
    # 'freshness_adj', 'final', 'status'. Free-form so future rubric tweaks
    # don't need a migration.
    component: Mapped[str] = mapped_column(String(32))
    # Stored as strings so a single column can carry int, float, or status
    # string. Caller parses by component type.
    old_value: Mapped[str | None] = mapped_column(String(64), nullable=True)
    new_value: Mapped[str] = mapped_column(String(64))
    reason: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow
    )

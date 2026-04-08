"""Export API — CSV and PDF downloads for risk data and digests."""

import csv
import io
from datetime import date, datetime

import structlog
from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.risk import RiskItem, RiskCategory
from app.models.alert import Alert
from app.models.signal import RawSignal

logger = structlog.get_logger()
router = APIRouter()


@router.get("/risks/csv")
async def export_risks_csv(
    category: RiskCategory | None = None,
    subcategory: str | None = None,
    severity_min: int = Query(1, ge=1, le=10),
    severity_max: int = Query(10, ge=1, le=10),
    db: AsyncSession = Depends(get_db),
):
    """Export risk items as CSV with optional filters."""
    query = select(RiskItem).order_by(RiskItem.created_at.desc())

    if category:
        query = query.where(RiskItem.category == category)
    if subcategory:
        query = query.where(RiskItem.subcategory == subcategory)
    query = query.where(RiskItem.severity >= severity_min, RiskItem.severity <= severity_max)

    result = await db.execute(query)
    risks = result.scalars().all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "ID", "Title", "Category", "Subcategory", "Tags", "Severity", "Confidence",
        "Summary", "Regions", "Entities", "Sentiment", "Alert Level",
        "Agent Used", "Created At",
    ])
    for r in risks:
        entities = ", ".join(e.get("name", "") for e in (r.entities_json or []))
        regions = ", ".join(r.regions_json or [])
        tags = ", ".join(r.tags_json or [])
        writer.writerow([
            str(r.id), r.title, r.category.value, r.subcategory or "", tags,
            r.severity, r.confidence,
            (r.summary or "")[:500], regions, entities,
            r.sentiment, r.alert_level, r.agent_used,
            r.created_at.isoformat() if r.created_at else "",
        ])

    output.seek(0)
    filename = f"risks_export_{date.today()}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@router.get("/alerts/csv")
async def export_alerts_csv(
    level: str | None = None,
    status: str | None = None,
    db: AsyncSession = Depends(get_db),
):
    """Export alerts as CSV."""
    query = select(Alert).order_by(Alert.created_at.desc())

    if level:
        query = query.where(Alert.level == level)
    if status:
        query = query.where(Alert.status == status)

    result = await db.execute(query)
    alerts = result.scalars().all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["ID", "Title", "Level", "Status", "Description", "Created At"])
    for a in alerts:
        writer.writerow([
            str(a.id), a.title, a.level, a.status.value if hasattr(a.status, "value") else a.status,
            (a.description or "")[:500],
            a.created_at.isoformat() if a.created_at else "",
        ])

    output.seek(0)
    filename = f"alerts_export_{date.today()}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@router.get("/signals/csv")
async def export_signals_csv(
    source: str | None = None,
    is_processed: bool | None = None,
    db: AsyncSession = Depends(get_db),
):
    """Export raw signals as CSV."""
    query = select(RawSignal).order_by(RawSignal.created_at.desc()).limit(5000)

    if source:
        query = query.where(RawSignal.source == source)
    if is_processed is not None:
        query = query.where(RawSignal.is_processed == is_processed)

    result = await db.execute(query)
    signals = result.scalars().all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["ID", "Title", "Source", "Processed", "Published At", "Created At"])
    for s in signals:
        writer.writerow([
            str(s.id), s.title,
            s.source.value if hasattr(s.source, "value") else s.source,
            s.is_processed,
            s.published_at.isoformat() if s.published_at else "",
            s.created_at.isoformat() if s.created_at else "",
        ])

    output.seek(0)
    filename = f"signals_export_{date.today()}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )

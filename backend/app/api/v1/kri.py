from uuid import UUID
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select, func, cast, String
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db, SyncSessionLocal
from app.models.kri_threshold import KRIThreshold
from app.models.kri_history import KRISnapshot
from app.models.risk import RiskItem
from app.models.domain import Domain

router = APIRouter()


class ThresholdUpdate(BaseModel):
    green_max: float | None = None
    amber_max: float | None = None
    current_value: float | None = None


class CurrentValueUpdate(BaseModel):
    variable_slug: str
    domain_slug: str
    value: float


def _get_status(current, green_max, amber_max, direction: str = "higher_is_worse"):
    """Traffic-light status, honouring the KRI's directional polarity.

    direction = "higher_is_worse" (claims ratio, lapse, opex etc.):
        green when current <= green_max (lower = better)
        amber when current <= amber_max
        red   otherwise

    direction = "higher_is_better" (SCR, investment yield, asset value etc.):
        green when current >= green_max (higher = better)
        amber when current >= amber_max
        red   otherwise

        Note: for higher_is_better KRIs the convention in the seed data is
        green_max >= amber_max (e.g. green=8, amber=6) — so "current above
        green_max" is green, between green and amber is amber, below amber
        is red. Inverted relative to higher_is_worse.
    """
    if current is None:
        return "unknown"
    if direction == "higher_is_better":
        if current >= green_max:
            return "green"
        if current >= amber_max:
            return "amber"
        return "red"
    # default: higher_is_worse
    if current <= green_max:
        return "green"
    if current <= amber_max:
        return "amber"
    return "red"


@router.get("/status")
async def kri_status(domain: str | None = None, db: AsyncSession = Depends(get_db)):
    """Get all KRIs with traffic light status and signal counts."""
    query = select(KRIThreshold).join(Domain).order_by(Domain.name, KRIThreshold.variable_slug)
    if domain:
        query = query.where(Domain.slug == domain)
    result = await db.execute(query)
    thresholds = result.scalars().all()

    # Count risk signals per variable in last 7 days
    week_ago = datetime.now(timezone.utc) - timedelta(days=7)

    items = []
    for t in thresholds:
        # Count risks impacting this variable
        signal_count = 0
        try:
            count_result = await db.execute(
                select(func.count(RiskItem.id))
                .where(RiskItem.created_at >= week_ago)
                .where(cast(RiskItem.domain_impacts_json, String).contains(t.variable_slug))
            )
            signal_count = count_result.scalar() or 0
        except Exception:
            pass

        items.append({
            "id": str(t.id),
            "domain_slug": t.domain.slug if t.domain else None,
            "domain_name": t.domain.name if t.domain else None,
            "variable_slug": t.variable_slug,
            "green_max": t.green_max,
            "amber_max": t.amber_max,
            "current_value": t.current_value,
            "unit": t.unit,
            # Surface direction so the frontend can flip the ≤/≥ operator and
            # the threshold bar gradient for higher_is_better KRIs.
            "direction": t.direction,
            "status": _get_status(t.current_value, t.green_max, t.amber_max, t.direction),
            "signal_count": signal_count,
            "last_updated": str(t.last_updated) if t.last_updated else None,
        })
    return items


@router.get("/thresholds")
async def list_thresholds(domain: str | None = None, db: AsyncSession = Depends(get_db)):
    query = select(KRIThreshold).join(Domain)
    if domain:
        query = query.where(Domain.slug == domain)
    result = await db.execute(query)
    return result.scalars().all()


@router.put("/thresholds/{threshold_id}")
async def update_threshold(threshold_id: UUID, body: ThresholdUpdate, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(KRIThreshold).where(KRIThreshold.id == threshold_id))
    t = result.scalar_one_or_none()
    if not t:
        raise HTTPException(status_code=404, detail="Threshold not found")
    if body.green_max is not None:
        t.green_max = body.green_max
    if body.amber_max is not None:
        t.amber_max = body.amber_max
    if body.current_value is not None:
        t.current_value = body.current_value
        t.last_updated = datetime.now(timezone.utc)
    await db.commit()
    return {"status": "updated"}


@router.put("/current-values")
async def update_current_values(values: list[CurrentValueUpdate], db: AsyncSession = Depends(get_db)):
    updated = 0
    now = datetime.now(timezone.utc)
    for v in values:
        result = await db.execute(
            select(KRIThreshold)
            .join(Domain)
            .where(Domain.slug == v.domain_slug, KRIThreshold.variable_slug == v.variable_slug)
        )
        t = result.scalar_one_or_none()
        if t:
            t.current_value = v.value
            t.last_updated = now
            updated += 1
    await db.commit()
    return {"updated": updated}


@router.post("/recalculate")
async def recalculate_kri(
    days: int = Query(30, ge=1, le=365),
    region: str | None = Query(None),
):
    """Recompute all KRI current_values from aggregated risk signal data."""
    from app.services.kri_service import compute_kri_values

    # Use sync session since the service is sync
    db = SyncSessionLocal()
    try:
        result = compute_kri_values(db, days=days, region=region)
        return result
    finally:
        db.close()


@router.get("/history")
async def kri_history(
    variable: str | None = Query(None),
    domain: str | None = Query(None),
    days: int = Query(30, ge=1, le=365),
    db: AsyncSession = Depends(get_db),
):
    """Get KRI value history for trend analysis."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    query = (
        select(KRISnapshot)
        .where(KRISnapshot.snapshot_at >= cutoff)
        .order_by(KRISnapshot.snapshot_at.asc())
    )
    if variable:
        query = query.where(KRISnapshot.variable_slug == variable)
    if domain:
        query = query.where(KRISnapshot.domain_slug == domain)

    result = await db.execute(query)
    snapshots = result.scalars().all()

    return [
        {
            "variable_slug": s.variable_slug,
            "domain_slug": s.domain_slug,
            "value": s.value,
            "status": s.status,
            "green_max": s.green_max,
            "amber_max": s.amber_max,
            "risk_count": s.risk_count,
            "snapshot_at": s.snapshot_at.isoformat(),
        }
        for s in snapshots
    ]

from uuid import UUID
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select, func, cast, String
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.models.kri_threshold import KRIThreshold
from app.models.risk import RiskItem
from app.models.domain import Domain

router = APIRouter()

class ThresholdUpdate(BaseModel):
    green_max: float | None = None
    amber_max: float | None = None

class CurrentValueUpdate(BaseModel):
    variable_slug: str
    domain_slug: str
    value: float

def _get_status(current, green_max, amber_max):
    if current is None: return "unknown"
    if current <= green_max: return "green"
    if current <= amber_max: return "amber"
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
            "status": _get_status(t.current_value, t.green_max, t.amber_max),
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
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Threshold not found")
    if body.green_max is not None: t.green_max = body.green_max
    if body.amber_max is not None: t.amber_max = body.amber_max
    await db.commit()
    return {"status": "updated"}

@router.put("/current-values")
async def update_current_values(values: list[CurrentValueUpdate], db: AsyncSession = Depends(get_db)):
    updated = 0
    for v in values:
        result = await db.execute(
            select(KRIThreshold)
            .join(Domain)
            .where(Domain.slug == v.domain_slug, KRIThreshold.variable_slug == v.variable_slug)
        )
        t = result.scalar_one_or_none()
        if t:
            t.current_value = v.value
            t.last_updated = datetime.now(timezone.utc)
            updated += 1
    await db.commit()
    return {"updated": updated}

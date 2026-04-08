from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db, SyncSessionLocal
from app.models.digest import DailyDigest
from app.services.digest_service import generate_daily_digest

router = APIRouter()


@router.get("/latest")
async def latest_digest(region: str | None = None, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(DailyDigest).order_by(DailyDigest.digest_date.desc()).limit(1)
    )
    digest = result.scalar_one_or_none()
    if not digest:
        raise HTTPException(status_code=404, detail="No digests available yet")
    return {
        "id": str(digest.id),
        "digest_date": str(digest.digest_date),
        "summary": digest.summary,
        "top_risks": digest.top_risks_json,
        "category_breakdown": digest.category_breakdown_json,
        "new_signals_count": digest.new_signals_count,
        "critical_alerts_count": digest.critical_alerts_count,
        "created_at": str(digest.created_at),
    }


@router.get("/{digest_date}")
async def get_digest(digest_date: date, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(DailyDigest).where(DailyDigest.digest_date == digest_date)
    )
    digest = result.scalar_one_or_none()
    if not digest:
        raise HTTPException(status_code=404, detail="Digest not found for this date")
    return {
        "id": str(digest.id),
        "digest_date": str(digest.digest_date),
        "summary": digest.summary,
        "top_risks": digest.top_risks_json,
        "category_breakdown": digest.category_breakdown_json,
        "new_signals_count": digest.new_signals_count,
        "critical_alerts_count": digest.critical_alerts_count,
        "created_at": str(digest.created_at),
    }


@router.post("/generate")
async def trigger_digest_generation(target_date: date | None = None):
    """Manually trigger daily digest generation (runs synchronously)."""
    sync_db = SyncSessionLocal()
    try:
        result = generate_daily_digest(sync_db, digest_date=target_date)
        return {"message": "Digest generated successfully", **result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Digest generation failed: {str(e)}")
    finally:
        sync_db.close()

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db, SyncSessionLocal
from app.models.intelligence_brief import IntelligenceBrief
from app.services.briefing_service import generate_intelligence_brief

router = APIRouter()


@router.get("/latest")
async def latest_brief(region: str | None = None, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(IntelligenceBrief).order_by(IntelligenceBrief.brief_date.desc()).limit(1)
    )
    brief = result.scalar_one_or_none()
    if not brief:
        raise HTTPException(status_code=404, detail="No briefs available yet. Generate one first.")
    clusters = brief.clusters_json or []
    actions = brief.actions_json or []

    # Extract narrative stats (the narrative contains the actual risk count)
    # Compute from clusters as fallback, but prefer stored narrative count
    cluster_risk_total = sum(c.get("risk_count", 0) for c in clusters)
    critical_clusters = sum(1 for c in clusters if c.get("max_severity", 0) >= 8)

    # Parse actual risk count from narrative if available
    import re
    total_risks = cluster_risk_total
    critical_risks = critical_clusters
    if brief.narrative:
        m = re.search(r"\*\*(\d+) risks?\*\*", brief.narrative)
        if m:
            total_risks = max(int(m.group(1)), cluster_risk_total)
        m2 = re.search(r"\*\*(\d+) critical-severity", brief.narrative)
        if m2:
            critical_risks = max(int(m2.group(1)), critical_clusters)

    return {
        "id": str(brief.id),
        "brief_date": str(brief.brief_date),
        "narrative": brief.narrative,
        "clusters": clusters,
        "trends": brief.trends_json,
        "actions": actions,
        "region_filter": brief.region_filter,
        "total_risks": total_risks,
        "critical_risks": critical_risks,
    }


@router.post("/generate")
async def generate_brief(region: str | None = None):
    """Manually trigger intelligence brief generation (runs synchronously)."""
    sync_db = SyncSessionLocal()
    try:
        result = generate_intelligence_brief(sync_db, region=region)
        return {"message": "Brief generated successfully", **result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Brief generation failed: {str(e)}")
    finally:
        sync_db.close()

from collections import Counter
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db, SyncSessionLocal
from app.models.intelligence_brief import IntelligenceBrief
from app.models.risk import RiskItem
from app.services.briefing_service import generate_intelligence_brief

router = APIRouter()


@router.get("/latest")
async def latest_brief(region: str | None = None, domain: str | None = None, db: AsyncSession = Depends(get_db)):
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

    # Compute domain variable summary on the fly if domain is provided
    domain_variable_summary = []
    if domain:
        now = datetime.now(timezone.utc)
        week_ago = now - timedelta(days=7)
        risk_result = await db.execute(
            select(RiskItem).where(RiskItem.created_at >= week_ago)
        )
        risks = risk_result.scalars().all()

        mag_priority = {"high": 3, "medium": 2, "low": 1}
        variable_map: dict[str, dict] = {}
        for risk in risks:
            impacts = (risk.domain_impacts_json or {}).get(domain, [])
            for impact in impacts:
                slug = impact.get("variable", "")
                if not slug:
                    continue
                if slug not in variable_map:
                    variable_map[slug] = {
                        "variable": slug,
                        "name": slug.replace("_", " ").title(),
                        "signal_count": 0,
                        "magnitudes": [],
                        "directions": [],
                        "reasonings": [],
                    }
                v = variable_map[slug]
                v["signal_count"] += 1
                v["magnitudes"].append(impact.get("magnitude", "low"))
                v["directions"].append(impact.get("direction", "stable"))
                v["reasonings"].append(impact.get("reasoning", ""))

        for slug, v in variable_map.items():
            v["dominant_magnitude"] = max(v["magnitudes"], key=lambda m: mag_priority.get(m, 0))
            dir_counts = Counter(v["directions"])
            v["dominant_direction"] = dir_counts.most_common(1)[0][0] if dir_counts else "stable"
            unique_reasons = list(dict.fromkeys(r for r in v["reasonings"] if r))[:2]
            v["summary"] = " ".join(unique_reasons) if unique_reasons else ""
            del v["magnitudes"], v["directions"], v["reasonings"]

        domain_variable_summary = sorted(
            variable_map.values(),
            key=lambda v: (mag_priority.get(v["dominant_magnitude"], 0), v["signal_count"]),
            reverse=True,
        )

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
        "domain_variable_summary": domain_variable_summary,
    }


@router.post("/generate")
async def generate_brief(region: str | None = None, domain: str | None = None, days: int = Query(7, ge=1, le=90)):
    """Manually trigger intelligence brief generation (runs synchronously)."""
    sync_db = SyncSessionLocal()
    try:
        result = generate_intelligence_brief(sync_db, region=region, domain=domain, days=max(1, min(days, 90)))
        return {"message": "Brief generated successfully", **result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Brief generation failed: {str(e)}")
    finally:
        sync_db.close()

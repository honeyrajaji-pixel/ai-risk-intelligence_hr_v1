from datetime import datetime, timezone
from uuid import UUID, uuid4

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, func as sqlfunc, cast, String
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.alert import Alert
from app.models.risk import RiskItem, RiskCategory, RiskSubcategory
from app.models.severity_audit import SeverityAuditLog

router = APIRouter()

# Alias for backward compat with subcategories/trending/search endpoints
func = sqlfunc


def _serialize_risk(risk: RiskItem, *, detail: bool = False) -> dict:
    """Convert a RiskItem ORM object to a dict with source_signal data.

    Args:
        risk: The RiskItem ORM instance.
        detail: If True, include extra fields (id, created_at) on source_signal.
    """
    item = {
        "id": str(risk.id),
        "raw_signal_id": str(risk.raw_signal_id),
        "category": risk.category.value if hasattr(risk.category, "value") else risk.category,
        "subcategory": risk.subcategory,
        "tags_json": risk.tags_json,
        "severity": risk.severity,
        "confidence": risk.confidence,
        "title": risk.title,
        "summary": risk.summary,
        "entities_json": risk.entities_json,
        "regions_json": risk.regions_json,
        "sentiment": risk.sentiment,
        "alert_level": risk.alert_level,
        "agent_used": risk.agent_used,
        "created_at": str(risk.created_at) if risk.created_at else None,
        "published_at": str(risk.published_at) if risk.published_at else None,
        "regulations_json": risk.regulations_json,
        "severity_status": risk.severity_status,
        "severity_breakdown": risk.severity_breakdown_json,
    }

    if risk.raw_signal:
        source_signal = {
            "source": risk.raw_signal.source.value if hasattr(risk.raw_signal.source, "value") else risk.raw_signal.source,
            "source_url": risk.raw_signal.source_url,
            "title": risk.raw_signal.title,
            "published_at": str(risk.raw_signal.published_at) if risk.raw_signal.published_at else None,
        }
        if detail:
            source_signal["id"] = str(risk.raw_signal.id)
            source_signal["created_at"] = str(risk.raw_signal.created_at) if risk.raw_signal.created_at else None
        item["source_signal"] = source_signal
    else:
        item["source_signal"] = None

    # Domain scores for list view (lightweight)
    item["domain_scores_json"] = risk.domain_scores_json

    if detail:
        item["domain_scores"] = risk.domain_scores_json
        item["domain_impacts"] = risk.domain_impacts_json

    return item


@router.get("")
async def list_risks(
    category: RiskCategory | None = None,
    subcategory: str | None = None,
    severity_min: int = Query(1, ge=1, le=10),
    severity_max: int = Query(10, ge=1, le=10),
    region: str | None = None,
    ids: str | None = Query(None, description="Comma-separated risk IDs to filter by"),
    days: int | None = Query(None, ge=1, le=365, description="Only show risks from the last N days"),
    sort: str = Query("recent", description="Sort order: recent, severity, relevance"),
    date_mode: str = Query("published", pattern="^(published|ingested)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    from datetime import datetime, timedelta, timezone

    # Determine date column based on date_mode
    effective_date = (
        sqlfunc.coalesce(RiskItem.published_at, RiskItem.created_at)
        if date_mode == "published"
        else RiskItem.created_at
    )

    # Sort order
    if sort == "severity":
        query = select(RiskItem).order_by(RiskItem.severity.desc(), effective_date.desc())
    elif sort == "relevance":
        # Relevance = recent + high severity (weighted score)
        query = select(RiskItem).order_by(RiskItem.severity.desc(), effective_date.desc())
    else:
        query = select(RiskItem).order_by(effective_date.desc())

    # Time filter
    if days is not None:
        cutoff = datetime.now(timezone.utc) - timedelta(days=days)
        query = query.where(effective_date >= cutoff)

    # Filter by specific IDs (used by cluster "View Risks" links)
    if ids is not None:
        from uuid import UUID as PyUUID
        id_list = [PyUUID(i.strip()) for i in ids.split(",") if i.strip()]
        if id_list:
            query = query.where(RiskItem.id.in_(id_list))

    if category is not None:
        query = query.where(RiskItem.category == category)
    if subcategory is not None:
        query = query.where(RiskItem.subcategory == subcategory)
    if region is not None:
        from app.services.region_filter import apply_region_filter
        query = apply_region_filter(query, RiskItem, region)
    query = query.where(RiskItem.severity >= severity_min, RiskItem.severity <= severity_max)

    count_query = select(sqlfunc.count()).select_from(query.subquery())
    total = (await db.execute(count_query)).scalar()

    query = query.offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(query)
    risks = result.scalars().all()

    return {
        "items": [_serialize_risk(r) for r in risks],
        "total": total,
        "page": page,
        "page_size": page_size,
        "date_mode": date_mode,
    }


@router.get("/subcategories")
async def list_subcategories(
    category: str | None = None,
    db: AsyncSession = Depends(get_db),
):
    """Return subcategory reference data with risk counts per slug."""
    # Get all seeded subcategories
    subcat_query = select(RiskSubcategory).order_by(RiskSubcategory.label)
    if category:
        subcat_query = subcat_query.where(
            cast(RiskSubcategory.primary_categories, String).contains(category)
        )
    subcat_result = await db.execute(subcat_query)
    subcategories = subcat_result.scalars().all()

    # Get counts for each subcategory
    count_query = (
        select(
            RiskItem.subcategory,
            func.count(RiskItem.id).label("count"),
            func.avg(RiskItem.severity).label("avg_severity"),
        )
        .where(RiskItem.subcategory.isnot(None))
        .group_by(RiskItem.subcategory)
    )
    if category:
        count_query = count_query.where(RiskItem.category == category)
    count_result = await db.execute(count_query)
    counts = {row.subcategory: {"count": row.count, "avg_severity": round(float(row.avg_severity), 1)} for row in count_result.all()}

    return [
        {
            "slug": sc.slug,
            "label": sc.label,
            "description": sc.description,
            "primary_categories": sc.primary_categories,
            "color": sc.color,
            "count": counts.get(sc.slug, {}).get("count", 0),
            "avg_severity": counts.get(sc.slug, {}).get("avg_severity", 0),
        }
        for sc in subcategories
    ]


@router.get("/trending")
async def get_trending_risks(
    limit: int = Query(10, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
):
    query = (
        select(RiskItem)
        .order_by(RiskItem.severity.desc(), RiskItem.created_at.desc())
        .limit(limit)
    )
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/search")
async def search_risks(q: str = Query(..., min_length=2)):
    """Semantic search over risk items via Qdrant."""
    from app.vector.client import get_qdrant_client
    from app.vector.embeddings import get_embedding
    from app.vector.collections import RISK_SIGNALS_COLLECTION

    embedding = get_embedding(q)
    client = get_qdrant_client()
    results = client.search(
        collection_name=RISK_SIGNALS_COLLECTION,
        query_vector=embedding,
        limit=20,
    )
    return [{"id": r.id, "score": r.score, "payload": r.payload} for r in results]


@router.get("/regions")
async def list_regions(db: AsyncSession = Depends(get_db)):
    """Return all unique regions across all risks."""
    result = await db.execute(select(RiskItem.regions_json).where(RiskItem.regions_json.isnot(None)))
    all_regions = set()
    for row in result.scalars().all():
        if isinstance(row, list):
            all_regions.update(row)
    return sorted(all_regions)


@router.get("/{risk_id}")
async def get_risk(risk_id: UUID, db: AsyncSession = Depends(get_db)):
    from fastapi import HTTPException

    result = await db.execute(select(RiskItem).where(RiskItem.id == risk_id))
    risk = result.scalar_one_or_none()
    if not risk:
        raise HTTPException(status_code=404, detail="Risk not found")

    # --- Correlated risks from Neo4j ---
    correlated_risks = []
    try:
        from app.graph.connection import get_neo4j_driver
        from app.graph.operations import get_risk_correlations

        driver = await get_neo4j_driver()
        correlated = await get_risk_correlations(driver, str(risk.id), limit=5)
        correlated_risks = [
            {
                "id": c.get("id"),
                "title": c.get("title"),
                "severity": c.get("severity"),
                "category": c.get("category"),
            }
            for c in correlated
        ]
    except Exception:
        pass  # Neo4j may not be available

    # --- Timeline events ---
    timeline = []
    if risk.raw_signal:
        timeline.append({
            "event": "Signal ingested",
            "date": str(risk.raw_signal.created_at),
            "type": "signal",
        })
    timeline.append({
        "event": "Risk identified",
        "date": str(risk.created_at),
        "detail": f"Severity: {risk.severity}/10",
        "type": "risk",
    })

    # --- Linked alerts ---
    alert_result = await db.execute(
        select(Alert).where(Alert.risk_item_id == risk.id).order_by(Alert.created_at)
    )
    alerts_for_risk = alert_result.scalars().all()
    for a in alerts_for_risk:
        timeline.append({
            "event": f"Alert created ({a.level})",
            "date": str(a.created_at),
            "type": "alert",
        })
        if a.status.value != "new":
            timeline.append({
                "event": f"Status: {a.status.value}",
                "date": str(a.updated_at) if a.updated_at else str(a.created_at),
                "type": "status",
            })

    # --- Build response ---
    risk_data = _serialize_risk(risk, detail=True)
    risk_data["correlated_risks"] = correlated_risks
    risk_data["timeline"] = timeline
    risk_data["alerts"] = [
        {
            "id": str(a.id),
            "level": a.level,
            "status": a.status.value,
            "title": a.title,
            "acknowledged_by": a.acknowledged_by,
        }
        for a in alerts_for_risk
    ]
    return risk_data


# ---------------------------------------------------------------------------
# Severity rubric — Phase 1 HITL endpoints
# ---------------------------------------------------------------------------

class SeverityOverrideIn(BaseModel):
    """Analyst-driven override of a single rubric component.

    `component` is one of the six rubric component slugs ('category',
    'entities', 'sentiment', 'source', 'geo', 'time') or 'freshness_adj'.
    """
    component: str = Field(..., description="rubric component slug or 'freshness_adj'")
    new_score: float = Field(..., description="new component score (1-10) or freshness adj (-2..+1)")
    reason: str = Field(..., min_length=3, description="why the change was made")
    analyst_id: str = Field("analyst", description="opaque analyst id; defaults to 'analyst'")
    analyst_name: str | None = Field(None, description="optional display name")


class SeverityStatusIn(BaseModel):
    status: str = Field(..., description="'analyst_approved' or 'analyst_adjusted' or 'auto'")
    reason: str = Field(..., min_length=3)
    analyst_id: str = "analyst"
    analyst_name: str | None = None


@router.get("/review-queue/items")
async def severity_review_queue(
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
):
    """Risks with severity_status='pending_review' — ordered by severity desc."""
    q = (
        select(RiskItem)
        .where(RiskItem.severity_status == "pending_review")
        .order_by(RiskItem.severity.desc(), RiskItem.created_at.desc())
        .limit(limit)
    )
    rows = (await db.execute(q)).scalars().all()
    return [_serialize_risk(r, detail=False) for r in rows]


@router.get("/{risk_id}/severity-breakdown")
async def get_severity_breakdown(
    risk_id: UUID,
    db: AsyncSession = Depends(get_db),
):
    risk = (await db.execute(select(RiskItem).where(RiskItem.id == risk_id))).scalar_one_or_none()
    if not risk:
        raise HTTPException(404, "Risk not found")
    return {
        "risk_id": str(risk.id),
        "severity": risk.severity,
        "severity_status": risk.severity_status,
        "breakdown": risk.severity_breakdown_json,
    }


@router.patch("/{risk_id}/severity-breakdown")
async def patch_severity_breakdown(
    risk_id: UUID,
    payload: SeverityOverrideIn = Body(...),
    db: AsyncSession = Depends(get_db),
):
    """Override one component of the rubric breakdown.

    Recomposes the final score deterministically, transitions
    severity_status to 'analyst_adjusted', and appends a row to
    severity_audit_log.
    """
    from app.services.severity_rubric import apply_component_override

    risk = (await db.execute(select(RiskItem).where(RiskItem.id == risk_id))).scalar_one_or_none()
    if not risk:
        raise HTTPException(404, "Risk not found")
    if not risk.severity_breakdown_json:
        raise HTTPException(
            409,
            "Risk has no severity breakdown (legacy row). Run /recompute first.",
        )

    try:
        new_breakdown, old_score, new_score = apply_component_override(
            risk.severity_breakdown_json,
            payload.component,
            payload.new_score,
            payload.reason,
        )
    except ValueError as e:
        raise HTTPException(400, str(e))

    old_final = int(risk.severity)
    risk.severity_breakdown_json = new_breakdown
    risk.severity = int(new_breakdown["final_score"])
    risk.severity_status = "analyst_adjusted"

    db.add(SeverityAuditLog(
        id=uuid4(),
        risk_item_id=risk.id,
        analyst_id=payload.analyst_id,
        analyst_name=payload.analyst_name,
        component=payload.component,
        old_value=str(old_score),
        new_value=str(new_score),
        reason=payload.reason,
        created_at=datetime.now(timezone.utc),
    ))
    # Log a separate "final" row when the final score actually moved — makes
    # the audit history readable without having to recompose mentally.
    if int(new_breakdown["final_score"]) != old_final:
        db.add(SeverityAuditLog(
            id=uuid4(),
            risk_item_id=risk.id,
            analyst_id=payload.analyst_id,
            analyst_name=payload.analyst_name,
            component="final",
            old_value=str(old_final),
            new_value=str(new_breakdown["final_score"]),
            reason=f"recomposed from override on '{payload.component}'",
            created_at=datetime.now(timezone.utc),
        ))
    await db.commit()
    return {
        "risk_id": str(risk.id),
        "severity": risk.severity,
        "severity_status": risk.severity_status,
        "breakdown": risk.severity_breakdown_json,
    }


@router.post("/{risk_id}/severity-status")
async def set_severity_status(
    risk_id: UUID,
    payload: SeverityStatusIn = Body(...),
    db: AsyncSession = Depends(get_db),
):
    """Move a risk through the review queue without changing scores.

    Useful when the analyst sees a 'pending_review' item, agrees with the
    auto score, and just wants to acknowledge it.
    """
    risk = (await db.execute(select(RiskItem).where(RiskItem.id == risk_id))).scalar_one_or_none()
    if not risk:
        raise HTTPException(404, "Risk not found")
    if payload.status not in ("auto", "analyst_approved", "analyst_adjusted", "pending_review"):
        raise HTTPException(400, f"invalid status '{payload.status}'")
    old = risk.severity_status
    risk.severity_status = payload.status
    db.add(SeverityAuditLog(
        id=uuid4(),
        risk_item_id=risk.id,
        analyst_id=payload.analyst_id,
        analyst_name=payload.analyst_name,
        component="status",
        old_value=old,
        new_value=payload.status,
        reason=payload.reason,
        created_at=datetime.now(timezone.utc),
    ))
    await db.commit()
    return {"risk_id": str(risk.id), "severity_status": risk.severity_status}


@router.get("/{risk_id}/severity-audit")
async def get_severity_audit(
    risk_id: UUID,
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(
        select(SeverityAuditLog)
        .where(SeverityAuditLog.risk_item_id == risk_id)
        .order_by(SeverityAuditLog.created_at.asc())
    )).scalars().all()
    return [
        {
            "id": str(r.id),
            "analyst_id": r.analyst_id,
            "analyst_name": r.analyst_name,
            "component": r.component,
            "old_value": r.old_value,
            "new_value": r.new_value,
            "reason": r.reason,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


@router.post("/{risk_id}/recompute-severity")
async def recompute_severity(
    risk_id: UUID,
    db: AsyncSession = Depends(get_db),
):
    """Run the rubric against the current risk fields and overwrite the
    breakdown. Used to backfill legacy rows that pre-date Phase 1."""
    from app.services.severity_rubric import score_risk as _rubric_score

    risk = (await db.execute(select(RiskItem).where(RiskItem.id == risk_id))).scalar_one_or_none()
    if not risk:
        raise HTTPException(404, "Risk not found")

    _CATEGORY_TO_VERTICAL = {
        "credit": "retail_banking", "fraud": "retail_banking",
        "climate": "insurance", "cyber": "insurance",
        "market": "insurance", "operational": "insurance",
        "model": "insurance", "regulatory": "insurance",
    }
    cat = risk.category.value if hasattr(risk.category, "value") else str(risk.category)
    vertical = _CATEGORY_TO_VERTICAL.get(cat, "insurance")

    breakdown = _rubric_score(
        category=cat,
        title=risk.title,
        summary=risk.summary,
        entities=risk.entities_json,
        sentiment=risk.sentiment,
        source_tier=None,
        source_reliability=None,
        source_name=None,
        regions=risk.regions_json,
        published_at=risk.published_at,
        vertical=vertical,
        subcategory=risk.subcategory,
    )
    old_sev = int(risk.severity)
    risk.severity_breakdown_json = breakdown.to_dict()
    risk.severity = breakdown.final_score
    risk.severity_status = "pending_review" if breakdown.final_score >= 8 else "auto"
    await db.commit()
    return {
        "risk_id": str(risk.id),
        "severity_was": old_sev,
        "severity_now": risk.severity,
        "severity_status": risk.severity_status,
        "breakdown": risk.severity_breakdown_json,
    }

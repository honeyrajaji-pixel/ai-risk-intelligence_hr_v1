from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func as sqlfunc, cast, String
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.alert import Alert
from app.models.risk import RiskItem, RiskCategory, RiskSubcategory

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

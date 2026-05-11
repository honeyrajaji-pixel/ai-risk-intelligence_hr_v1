import json
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func, case, cast, String
from sqlalchemy.ext.asyncio import AsyncSession
import redis.asyncio as aioredis

from app.core.database import get_db
from app.core.redis import get_redis
from app.models.risk import RiskItem, RiskCategory
from app.models.alert import Alert, AlertStatus
from app.models.signal import RawSignal
from app.services.region_filter import apply_region_filter, region_cache_key

router = APIRouter()

CACHE_TTL = 300  # 5 minutes


async def _get_cached(r: aioredis.Redis, key: str):
    """Get cached value or return None."""
    val = await r.get(key)
    return json.loads(val) if val else None


async def _set_cached(r: aioredis.Redis, key: str, data, ttl: int = CACHE_TTL):
    """Set cached value with TTL."""
    await r.set(key, json.dumps(data, default=str), ex=ttl)


@router.get("/summary")
async def dashboard_summary(
    region: str | None = None,
    date_mode: str = Query("published", pattern="^(published|ingested)$"),
    db: AsyncSession = Depends(get_db),
    r: aioredis.Redis = Depends(get_redis),
):
    cache_key = region_cache_key(f"dashboard:summary:{date_mode}", region)
    cached = await _get_cached(r, cache_key)
    if cached:
        return cached

    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    # --- Risk queries (filtered by region — supports comma-separated) ---
    risk_q = apply_region_filter(select(func.count(RiskItem.id)), RiskItem, region)
    total_risks = (await db.execute(risk_q)).scalar()

    crit_q = apply_region_filter(
        select(func.count(RiskItem.id)).where(RiskItem.severity >= 8),
        RiskItem, region
    )
    critical_risks = (await db.execute(crit_q)).scalar()

    # "Today" count always uses created_at (when risk was processed/ingested),
    # not published_at (original article date which can be days/weeks old).
    # The date_mode toggle only affects charts and trend data, not the stat cards.
    today_q = apply_region_filter(
        select(func.count(RiskItem.id)).where(
            RiskItem.created_at >= today_start
        ),
        RiskItem, region
    )
    risks_today = (await db.execute(today_q)).scalar()

    avg_q = apply_region_filter(
        select(func.avg(RiskItem.severity)), RiskItem, region
    )
    avg_severity = (await db.execute(avg_q)).scalar()

    # --- Alert queries (join through RiskItem for region) ---
    alert_base = select(func.count(Alert.id))
    crit_alert_base = select(func.count(Alert.id))
    if region:
        from sqlalchemy import or_
        regions = [r.strip() for r in region.split(",") if r.strip()]
        region_conditions = [cast(RiskItem.regions_json, String).contains(r) for r in regions]
        region_or = or_(*region_conditions) if len(region_conditions) > 1 else region_conditions[0]
        alert_base = alert_base.join(RiskItem, Alert.risk_item_id == RiskItem.id).where(region_or)
        crit_alert_base = crit_alert_base.join(RiskItem, Alert.risk_item_id == RiskItem.id).where(region_or)
    total_alerts = (await db.execute(
        alert_base.where(Alert.status == AlertStatus.NEW)
    )).scalar()
    critical_alerts = (await db.execute(
        crit_alert_base.where(Alert.level == "critical")
    )).scalar()

    # --- Signal queries (not region-filterable) ---
    signals_today = (await db.execute(
        select(func.count(RawSignal.id)).where(RawSignal.created_at >= today_start)
    )).scalar()
    total_signals = (await db.execute(select(func.count(RawSignal.id)))).scalar()

    data = {
        "total_risks": total_risks or 0,
        "critical_risks": critical_risks or 0,
        "risks_today": risks_today or 0,
        "signals_today": signals_today or 0,
        "total_alerts": total_alerts or 0,
        "critical_alerts": critical_alerts or 0,
        "pending_alerts": total_alerts or 0,
        "total_signals": total_signals or 0,
        "avg_severity": round(float(avg_severity), 1) if avg_severity else 0,
    }
    await _set_cached(r, cache_key, data)
    return data


@router.get("/radar")
async def radar_data(
    region: str | None = None,
    db: AsyncSession = Depends(get_db),
    r: aioredis.Redis = Depends(get_redis),
):
    cache_key = "dashboard:radar"
    if region:
        cache_key = region_cache_key(cache_key, region)
    cached = await _get_cached(r, cache_key)
    if cached:
        return cached

    query = select(
        RiskItem.category,
        func.count(RiskItem.id).label("count"),
        func.avg(RiskItem.severity).label("avg_severity"),
    )
    if region:
        query = apply_region_filter(query, RiskItem, region)
    query = query.group_by(RiskItem.category)

    result = await db.execute(query)
    data = [
        {"category": row.category, "count": row.count, "avg_severity": round(float(row.avg_severity), 1)}
        for row in result.all()
    ]
    await _set_cached(r, cache_key, data)
    return data


@router.get("/heatmap")
async def heatmap_data(
    region: str | None = None,
    db: AsyncSession = Depends(get_db),
    r: aioredis.Redis = Depends(get_redis),
):
    cache_key = "dashboard:heatmap"
    if region:
        cache_key = region_cache_key(cache_key, region)
    cached = await _get_cached(r, cache_key)
    if cached:
        return cached

    query = select(
        RiskItem.category,
        case(
            (RiskItem.severity <= 3, "low"),
            (RiskItem.severity <= 6, "medium"),
            else_="high",
        ).label("severity_bucket"),
        func.count(RiskItem.id).label("count"),
    )
    if region:
        query = apply_region_filter(query, RiskItem, region)
    query = query.group_by(RiskItem.category, "severity_bucket")

    result = await db.execute(query)
    data = [
        {"category": row.category, "severity_bucket": row.severity_bucket, "count": row.count}
        for row in result.all()
    ]
    await _set_cached(r, cache_key, data)
    return data


@router.get("/trends")
async def trends_data(
    days: int = Query(30, ge=7, le=90),
    region: str | None = None,
    date_mode: str = Query("published", pattern="^(published|ingested)$"),
    db: AsyncSession = Depends(get_db),
    r: aioredis.Redis = Depends(get_redis),
):
    cache_key = f"dashboard:trends:{days}:{date_mode}"
    if region:
        cache_key = region_cache_key(cache_key, region)
    cached = await _get_cached(r, cache_key)
    if cached:
        return cached

    since = datetime.now(timezone.utc) - timedelta(days=days)
    effective_date = (
        func.coalesce(RiskItem.published_at, RiskItem.created_at)
        if date_mode == "published"
        else RiskItem.created_at
    )
    query = (
        select(
            func.date(effective_date).label("date"),
            RiskItem.category,
            func.count(RiskItem.id).label("count"),
            func.avg(RiskItem.severity).label("avg_severity"),
        )
        .where(effective_date >= since)
    )
    if region:
        query = apply_region_filter(query, RiskItem, region)
    query = query.group_by(func.date(effective_date), RiskItem.category).order_by(func.date(effective_date))

    result = await db.execute(query)
    data = [
        {
            "date": str(row.date),
            "category": row.category,
            "count": row.count,
            "avg_severity": round(float(row.avg_severity), 1),
        }
        for row in result.all()
    ]
    await _set_cached(r, cache_key, data)
    return data


@router.get("/themes")
async def theme_breakdown(
    category: str | None = None,
    region: str | None = None,
    limit: int = Query(15, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    r: aioredis.Redis = Depends(get_redis),
):
    """Subcategory/theme breakdown — for the RiskThemesChart dashboard widget."""
    cache_key = f"dashboard:themes:{category or 'all'}:{limit}"
    if region:
        cache_key = region_cache_key(cache_key, region)
    cached = await _get_cached(r, cache_key)
    if cached:
        return cached

    query = (
        select(
            RiskItem.subcategory,
            RiskItem.category,
            func.count(RiskItem.id).label("count"),
            func.avg(RiskItem.severity).label("avg_severity"),
            func.max(RiskItem.severity).label("max_severity"),
        )
        .where(RiskItem.subcategory.isnot(None))
        .group_by(RiskItem.subcategory, RiskItem.category)
        .order_by(func.count(RiskItem.id).desc())
        .limit(limit)
    )
    if category:
        query = query.where(RiskItem.category == category)
    if region:
        query = apply_region_filter(query, RiskItem, region)

    result = await db.execute(query)
    data = [
        {
            "subcategory": row.subcategory,
            "category": row.category.value if hasattr(row.category, "value") else row.category,
            "count": row.count,
            "avg_severity": round(float(row.avg_severity), 1),
            "max_severity": row.max_severity,
        }
        for row in result.all()
    ]
    await _set_cached(r, cache_key, data, ttl=180)  # 3-min cache
    return data


@router.get("/top-risks")
async def top_risks(
    limit: int = Query(5, ge=1, le=20),
    region: str | None = None,
    db: AsyncSession = Depends(get_db),
    r: aioredis.Redis = Depends(get_redis),
):
    cache_key = f"dashboard:top-risks:{limit}"
    if region:
        cache_key = region_cache_key(cache_key, region)
    cached = await _get_cached(r, cache_key)
    if cached:
        return cached

    query = select(RiskItem).order_by(RiskItem.severity.desc(), RiskItem.created_at.desc())
    if region:
        query = apply_region_filter(query, RiskItem, region)
    query = query.limit(limit)
    result = await db.execute(query)
    risks = result.scalars().all()
    data = [
        {
            "id": str(ri.id),
            "title": ri.title,
            "category": ri.category.value if hasattr(ri.category, 'value') else ri.category,
            "subcategory": ri.subcategory,
            "severity": ri.severity,
            "confidence": ri.confidence,
            "summary": ri.summary[:200] if ri.summary else "",
            "created_at": str(ri.created_at),
        }
        for ri in risks
    ]
    await _set_cached(r, cache_key, data)
    return data

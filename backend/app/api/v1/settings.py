"""Settings / Admin API — API key status, processing config, schedule, system health."""

import structlog
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.auth import get_current_user
from app.config import get_settings
from app.models.audit_log import AuditLog
from app.models.user import User
from app.models.system_config import SystemConfig
from app.models.signal import RawSignal
from app.models.risk import RiskItem
from app.models.alert import Alert
from app.models.pipeline_job import PipelineJob, JobStatus

logger = structlog.get_logger()
router = APIRouter()

settings = get_settings()


# ── Schemas ──────────────────────────────────────────────────────────────

class ProcessingConfigUpdate(BaseModel):
    batch_size: int | None = None
    alert_severity_threshold: int | None = None


class ScheduleConfigUpdate(BaseModel):
    rss_interval: int | None = None
    newsapi_interval: int | None = None
    processing_interval: int | None = None
    digest_hour: int | None = None
    rss_enabled: bool | None = None
    newsapi_enabled: bool | None = None
    processing_enabled: bool | None = None
    digest_enabled: bool | None = None


# ── Helpers ──────────────────────────────────────────────────────────────

def _mask_key(key: str | None) -> str:
    """Mask an API key for safe display."""
    if not key or key.startswith("your_") or len(key) < 10:
        return "not_set"
    return f"{key[:6]}...{key[-4:]}"


async def _get_config(db: AsyncSession, key: str) -> str | None:
    result = await db.execute(select(SystemConfig.value).where(SystemConfig.key == key))
    return result.scalar()


async def _upsert_config(db: AsyncSession, key: str, value: str):
    result = await db.execute(select(SystemConfig).where(SystemConfig.key == key))
    config = result.scalar_one_or_none()
    if config:
        config.value = value
    else:
        db.add(SystemConfig(key=key, value=value))


# ── API Key Status ───────────────────────────────────────────────────────

@router.get("/api-keys")
async def api_key_status():
    """Show masked API key statuses — never exposes full keys."""
    return {
        "openai": _mask_key(settings.OPENAI_API_KEY),
        "newsapi": _mask_key(settings.NEWSAPI_KEY),
    }


# ── Processing Config ────────────────────────────────────────────────────

@router.get("/processing")
async def get_processing_config(db: AsyncSession = Depends(get_db)):
    """Current processing configuration values."""
    batch_size = await _get_config(db, "batch_size") or "10"
    threshold = await _get_config(db, "alert_severity_threshold") or "7"
    return {
        "batch_size": int(batch_size),
        "alert_severity_threshold": int(threshold),
    }


@router.put("/processing")
async def update_processing_config(
    body: ProcessingConfigUpdate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
):
    """Update processing parameters."""
    changes = {}
    if body.batch_size is not None:
        val = max(1, min(body.batch_size, 100))
        await _upsert_config(db, "batch_size", str(val))
        changes["batch_size"] = val
    if body.alert_severity_threshold is not None:
        val = max(1, min(body.alert_severity_threshold, 10))
        await _upsert_config(db, "alert_severity_threshold", str(val))
        changes["alert_severity_threshold"] = val

    if changes:
        db.add(AuditLog(
            user_id=current_user.id if current_user else None,
            user_email=current_user.email if current_user else None,
            action="settings_update",
            resource_type="processing_config",
            details=changes,
            ip_address=request.client.host if request.client else None,
        ))
    await db.commit()
    return {"status": "updated"}


# ── Schedule Config ──────────────────────────────────────────────────────

@router.get("/schedule")
async def get_schedule_config(db: AsyncSession = Depends(get_db)):
    """Current schedule intervals and enabled states."""
    rss = await _get_config(db, "rss_interval") or "1800"
    newsapi = await _get_config(db, "newsapi_interval") or "3600"
    processing = await _get_config(db, "processing_interval") or "600"
    digest_hour = await _get_config(db, "digest_hour") or "6"
    rss_enabled = (await _get_config(db, "rss_enabled") or "true") == "true"
    newsapi_enabled = (await _get_config(db, "newsapi_enabled") or "true") == "true"
    processing_enabled = (await _get_config(db, "processing_enabled") or "true") == "true"
    digest_enabled = (await _get_config(db, "digest_enabled") or "true") == "true"
    return {
        "rss_interval": int(rss),
        "newsapi_interval": int(newsapi),
        "processing_interval": int(processing),
        "digest_hour": int(digest_hour),
        "rss_enabled": rss_enabled,
        "newsapi_enabled": newsapi_enabled,
        "processing_enabled": processing_enabled,
        "digest_enabled": digest_enabled,
    }


@router.put("/schedule")
async def update_schedule_config(
    body: ScheduleConfigUpdate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
):
    """Update schedule intervals. Changes take effect on next Celery beat cycle."""
    if body.rss_interval is not None:
        await _upsert_config(db, "rss_interval", str(max(300, body.rss_interval)))
    if body.newsapi_interval is not None:
        await _upsert_config(db, "newsapi_interval", str(max(300, body.newsapi_interval)))
    if body.processing_interval is not None:
        await _upsert_config(db, "processing_interval", str(max(60, body.processing_interval)))
    if body.digest_hour is not None:
        await _upsert_config(db, "digest_hour", str(max(0, min(23, body.digest_hour))))
    if body.rss_enabled is not None:
        await _upsert_config(db, "rss_enabled", str(body.rss_enabled).lower())
    if body.newsapi_enabled is not None:
        await _upsert_config(db, "newsapi_enabled", str(body.newsapi_enabled).lower())
    if body.processing_enabled is not None:
        await _upsert_config(db, "processing_enabled", str(body.processing_enabled).lower())
    if body.digest_enabled is not None:
        await _upsert_config(db, "digest_enabled", str(body.digest_enabled).lower())
    schedule_changes = {k: v for k, v in body.model_dump().items() if v is not None}
    if schedule_changes:
        db.add(AuditLog(
            user_id=current_user.id if current_user else None,
            user_email=current_user.email if current_user else None,
            action="settings_update",
            resource_type="schedule_config",
            details=schedule_changes,
            ip_address=request.client.host if request.client else None,
        ))
    await db.commit()
    return {"status": "updated", "note": "Changes take effect on next beat cycle"}


# ── System Health ────────────────────────────────────────────────────────

@router.get("/system-health")
async def system_health(db: AsyncSession = Depends(get_db)):
    """Extended system health including processing backlog and service status."""
    from datetime import datetime, timedelta, timezone

    # Service connectivity
    services = {}

    # PostgreSQL — if we got here, it's working
    services["postgresql"] = "connected"

    # Redis
    try:
        from app.core.redis import get_redis
        r = await get_redis()
        await r.ping()
        queue_depth = await r.llen("celery")
        services["redis"] = "connected"
    except Exception:
        queue_depth = -1
        services["redis"] = "disconnected"

    # Neo4j
    try:
        from app.graph.connection import get_neo4j_driver
        driver = await get_neo4j_driver()
        async with driver.session() as session:
            await session.run("RETURN 1")
        services["neo4j"] = "connected"
    except Exception:
        services["neo4j"] = "disconnected"

    # Qdrant
    try:
        from app.vector.client import get_qdrant_client
        client = get_qdrant_client()
        client.get_collections()
        services["qdrant"] = "connected"
    except Exception:
        services["qdrant"] = "disconnected"

    # Processing backlog
    total_signals = (await db.execute(select(func.count(RawSignal.id)))).scalar() or 0
    unprocessed = (await db.execute(
        select(func.count(RawSignal.id)).where(RawSignal.is_processed == False)  # noqa: E712
    )).scalar() or 0
    total_risks = (await db.execute(select(func.count(RiskItem.id)))).scalar() or 0
    total_alerts = (await db.execute(select(func.count(Alert.id)))).scalar() or 0

    # Recent job counts
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    running_jobs = (await db.execute(
        select(func.count(PipelineJob.id)).where(PipelineJob.status == JobStatus.running)
    )).scalar() or 0

    return {
        "services": services,
        "queue_depth": queue_depth,
        "processing_backlog": unprocessed,
        "total_signals": total_signals,
        "total_risks": total_risks,
        "total_alerts": total_alerts,
        "running_jobs": running_jobs,
    }

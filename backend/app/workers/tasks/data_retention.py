"""Scheduled task to enforce data retention policy."""

import structlog
from datetime import datetime, timedelta, timezone

from app.workers.celery_app import celery_app
from app.core.database import SyncSessionLocal
from app.config import get_settings

logger = structlog.get_logger()


@celery_app.task(name="app.workers.tasks.data_retention.enforce_retention_policy")
def enforce_retention_policy():
    """Remove old signals and risks beyond retention period.

    - Unprocessed signals older than MAX_SIGNAL_AGE_DAYS are deleted
    - Processed signals without a matching risk (orphans) older than 1 year are deleted
    - Risks older than 1 year are deleted along with their alerts
    """
    settings = get_settings()
    db = SyncSessionLocal()

    try:
        from sqlalchemy import delete, select, func
        from app.models.signal import RawSignal
        from app.models.risk import RiskItem
        from app.models.alert import Alert

        now = datetime.now(timezone.utc)
        signal_cutoff = now - timedelta(days=settings.MAX_SIGNAL_AGE_DAYS)
        risk_cutoff = now - timedelta(days=365)

        # 1. Delete stale unprocessed signals
        stale_signals = db.execute(
            delete(RawSignal).where(
                RawSignal.is_processed == False,
                RawSignal.published_at < signal_cutoff,
            )
        )
        stale_count = stale_signals.rowcount

        # 2. Delete old risks and their alerts
        old_risk_ids = db.execute(
            select(RiskItem.id).where(RiskItem.published_at < risk_cutoff)
        ).scalars().all()

        alerts_deleted = 0
        risks_deleted = 0
        if old_risk_ids:
            alerts_result = db.execute(
                delete(Alert).where(Alert.risk_item_id.in_(old_risk_ids))
            )
            alerts_deleted = alerts_result.rowcount

            risks_result = db.execute(
                delete(RiskItem).where(RiskItem.id.in_(old_risk_ids))
            )
            risks_deleted = risks_result.rowcount

        # 3. Delete orphaned processed signals (risk was already deleted)
        orphan_result = db.execute(
            delete(RawSignal).where(
                RawSignal.is_processed == True,
                RawSignal.published_at < risk_cutoff,
                ~RawSignal.id.in_(select(RiskItem.raw_signal_id)),
            )
        )
        orphans_deleted = orphan_result.rowcount

        db.commit()

        result = {
            "stale_signals_deleted": stale_count,
            "old_risks_deleted": risks_deleted,
            "old_alerts_deleted": alerts_deleted,
            "orphan_signals_deleted": orphans_deleted,
        }

        logger.info("retention_policy_enforced", **result)
        return result

    except Exception as e:
        logger.error("retention_policy_failed", error=str(e))
        db.rollback()
        raise
    finally:
        db.close()

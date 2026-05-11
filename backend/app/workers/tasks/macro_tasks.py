"""Celery tasks for the macro shock simulator.

Tasks:
    seed_macro_graph_task         - load YAML graph + variables (idempotent)
    seed_insurance_baselines_task - load Insurance domain + baselines + KRIs
    refresh_macro_series          - fetch latest values for all variables (daily)
    backfill_macro_history        - one-time deep backfill (10y daily, 5y monthly)
    fit_macro_links               - OLS-fit elasticities from real history
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

import structlog
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.core.database import SyncSessionLocal
from app.models.macro import MacroSeriesPoint, MacroVariable
from app.services.macro.fitter import fit_macro_links
from app.services.macro.seeder import (
    seed_insurance_baselines,
    seed_macro_graph,
)
from app.services.macro.sources import get_adapter
from app.workers.celery_app import celery_app

logger = structlog.get_logger()


# ---------------------------------------------------------------------------
# Seed tasks
# ---------------------------------------------------------------------------

@celery_app.task(name="app.workers.tasks.macro_tasks.seed_macro_graph_task")
def seed_macro_graph_task() -> dict:
    db = SyncSessionLocal()
    try:
        logger.info("seed_macro_graph_started")
        counts = seed_macro_graph(db)
        logger.info("seed_macro_graph_completed", **counts)
        return {"status": "success", **counts}
    except Exception as exc:
        db.rollback()
        logger.error("seed_macro_graph_failed", error=str(exc))
        return {"status": "error", "error": str(exc)}
    finally:
        db.close()


@celery_app.task(name="app.workers.tasks.macro_tasks.seed_insurance_baselines_task")
def seed_insurance_baselines_task() -> dict:
    db = SyncSessionLocal()
    try:
        logger.info("seed_insurance_baselines_started")
        counts = seed_insurance_baselines(db)
        logger.info("seed_insurance_baselines_completed", **counts)
        return {"status": "success", **counts}
    except Exception as exc:
        db.rollback()
        logger.error("seed_insurance_baselines_failed", error=str(exc))
        return {"status": "error", "error": str(exc)}
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Series ingestion
# ---------------------------------------------------------------------------

def _persist_points(db, variable_id, points) -> int:
    """Bulk-upsert observed points; ON CONFLICT ignores duplicates."""
    if not points:
        return 0
    rows = [
        {
            "variable_id": variable_id,
            "observed_at": p.observed_at,
            "value": float(p.value),
            "ingested_at": datetime.now(timezone.utc),
        }
        for p in points
    ]
    stmt = pg_insert(MacroSeriesPoint).values(rows)
    stmt = stmt.on_conflict_do_nothing(constraint="uq_macro_series_var_date")
    result = db.execute(stmt)
    return result.rowcount or 0


@celery_app.task(
    name="app.workers.tasks.macro_tasks.refresh_macro_series",
    bind=True,
    max_retries=3,
    default_retry_delay=60,
    retry_backoff=True,
    retry_backoff_max=600,
    retry_jitter=True,
)
def refresh_macro_series(self, lookback_days: int = 7) -> dict:
    """Daily incremental refresh: fetch the last N days for every variable."""
    db = SyncSessionLocal()
    try:
        since = date.today() - timedelta(days=lookback_days)
        variables = db.execute(select(MacroVariable)).scalars().all()
        per_var: dict[str, int] = {}
        total = 0
        for v in variables:
            try:
                adapter = get_adapter(v.source_adapter)
                pts = adapter.fetch(since)
                inserted = _persist_points(db, v.id, pts)
                db.commit()
                per_var[v.code] = inserted
                total += inserted
            except Exception as exc:
                db.rollback()
                logger.warning(
                    "refresh_var_failed", code=v.code, error=str(exc)
                )
                per_var[v.code] = -1

        logger.info("refresh_macro_series_completed", total_inserted=total, per_var=per_var)
        return {"status": "success", "total_inserted": total, "per_var": per_var}
    except Exception as exc:
        db.rollback()
        logger.error("refresh_macro_series_failed", error=str(exc))
        try:
            self.retry(exc=exc)
        except self.MaxRetriesExceededError:
            return {"status": "error", "error": str(exc)}
    finally:
        db.close()


@celery_app.task(name="app.workers.tasks.macro_tasks.fit_macro_links_task")
def fit_macro_links_task() -> dict:
    """OLS-fit every macro link from real historical data."""
    db = SyncSessionLocal()
    try:
        logger.info("fit_macro_links_started")
        counts = fit_macro_links(db)
        logger.info("fit_macro_links_completed", **counts)
        return {"status": "success", **counts}
    except Exception as exc:
        db.rollback()
        logger.error("fit_macro_links_failed", error=str(exc))
        return {"status": "error", "error": str(exc)}
    finally:
        db.close()


@celery_app.task(
    name="app.workers.tasks.macro_tasks.backfill_macro_history",
    bind=True,
    max_retries=1,
    default_retry_delay=120,
)
def backfill_macro_history(self, years: int = 10) -> dict:
    """One-time backfill of the historical series (default 10 years)."""
    db = SyncSessionLocal()
    try:
        since = date.today() - timedelta(days=int(years * 365.25))
        variables = db.execute(select(MacroVariable)).scalars().all()
        per_var: dict[str, int] = {}
        total = 0
        for v in variables:
            try:
                adapter = get_adapter(v.source_adapter)
                pts = adapter.fetch(since)
                inserted = _persist_points(db, v.id, pts)
                db.commit()
                per_var[v.code] = inserted
                total += inserted
                logger.info(
                    "backfill_var_complete", code=v.code, inserted=inserted, fetched=len(pts)
                )
            except Exception as exc:
                db.rollback()
                logger.warning("backfill_var_failed", code=v.code, error=str(exc))
                per_var[v.code] = -1

        logger.info("backfill_macro_history_completed", total_inserted=total, per_var=per_var)
        return {"status": "success", "total_inserted": total, "per_var": per_var}
    except Exception as exc:
        db.rollback()
        logger.error("backfill_macro_history_failed", error=str(exc))
        try:
            self.retry(exc=exc)
        except self.MaxRetriesExceededError:
            return {"status": "error", "error": str(exc)}
    finally:
        db.close()

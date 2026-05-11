"""Deduplicate risk_items that collide on raw_signal_id.

Background:
    The AI pipeline is supposed to produce AT MOST one risk_item per
    raw_signal. In practice, Celery retries and non-atomic `is_processed`
    checks have let the same raw_signal be processed more than once,
    inserting duplicate risk_items with identical raw_signal_id.

    These duplicates inflate cluster sizes, alert counts, and domain-impact
    scores downstream (briefings, dashboards, macro shock inputs).

Strategy (Tier-1, deterministic):
    For each raw_signal_id with >1 risk_item, keep the OLDEST
    (lowest created_at) — it's most likely to already have downstream
    references (alerts, cluster memberships, etc.). Delete the rest and
    their alerts; best-effort prune their Qdrant vectors.

NOT in scope:
    Cross-source narrative duplication (Reuters + BIS covering the same
    event) — those are legitimately separate signals and belong in the
    clustering layer (briefing_service._cluster_risks), not here.

Idempotent: second run on a clean DB is a no-op.
"""

from __future__ import annotations

import structlog
from sqlalchemy import delete, func, select

from app.core.database import SyncSessionLocal
from app.models.alert import Alert
from app.models.risk import RiskItem
from app.workers.celery_app import celery_app

logger = structlog.get_logger()


@celery_app.task(name="app.workers.tasks.dedupe_risks.cleanup_duplicate_risks")
def cleanup_duplicate_risks() -> dict:
    """Collapse duplicate risk_items keyed by raw_signal_id. Returns counts."""
    db = SyncSessionLocal()

    dupes_found = 0
    risks_deleted = 0
    alerts_deleted = 0
    vectors_deleted = 0

    try:
        # 1. Find (raw_signal_id, count, earliest_id) for every group with > 1 row.
        dup_groups = db.execute(
            select(
                RiskItem.raw_signal_id,
                func.count(RiskItem.id).label("n"),
                func.min(RiskItem.created_at).label("earliest_ts"),
            )
            .group_by(RiskItem.raw_signal_id)
            .having(func.count(RiskItem.id) > 1)
        ).all()

        if not dup_groups:
            logger.info("dedupe_risks_noop", message="no duplicate risk_items found")
            return {
                "dupes_found": 0,
                "risks_deleted": 0,
                "alerts_deleted": 0,
                "vectors_deleted": 0,
            }

        dupes_found = sum(g.n for g in dup_groups) - len(dup_groups)
        logger.info(
            "dedupe_risks_starting",
            groups=len(dup_groups),
            extras=dupes_found,
        )

        # 2. For each group, figure out which risk_item to keep (oldest) and
        #    which to delete. Collect the qdrant_point_ids of the losers so
        #    we can best-effort clean the vector store after the DB commits.
        losers_to_delete: list = []
        qdrant_points_to_delete: list[str] = []

        for group in dup_groups:
            rows = db.execute(
                select(RiskItem.id, RiskItem.created_at, RiskItem.qdrant_point_id)
                .where(RiskItem.raw_signal_id == group.raw_signal_id)
                .order_by(RiskItem.created_at.asc())
            ).all()
            # Keep rows[0] (oldest), mark the rest as losers.
            for row in rows[1:]:
                losers_to_delete.append(row.id)
                if row.qdrant_point_id:
                    qdrant_points_to_delete.append(row.qdrant_point_id)

        # 3. Cascade: delete alerts first (FK constraint), then risk_items.
        if losers_to_delete:
            # Chunk to keep single statements bounded; Postgres handles ~1k fine.
            chunk_size = 500
            for i in range(0, len(losers_to_delete), chunk_size):
                chunk = losers_to_delete[i : i + chunk_size]
                alert_res = db.execute(
                    delete(Alert).where(Alert.risk_item_id.in_(chunk))
                )
                alerts_deleted += alert_res.rowcount or 0
                risk_res = db.execute(
                    delete(RiskItem).where(RiskItem.id.in_(chunk))
                )
                risks_deleted += risk_res.rowcount or 0

        db.commit()

        # 4. Best-effort Qdrant cleanup — AFTER the DB commits, so a Qdrant
        #    outage can't roll back the authoritative work. Log-only on
        #    failure; orphaned vectors are a minor storage issue, not a
        #    correctness one.
        if qdrant_points_to_delete:
            vectors_deleted = _delete_qdrant_vectors(qdrant_points_to_delete)

        result = {
            "dupes_found": dupes_found,
            "risks_deleted": risks_deleted,
            "alerts_deleted": alerts_deleted,
            "vectors_deleted": vectors_deleted,
        }
        logger.info("dedupe_risks_complete", **result)
        return result

    except Exception as exc:
        logger.error("dedupe_risks_failed", error=str(exc))
        db.rollback()
        raise
    finally:
        db.close()


def _delete_qdrant_vectors(point_ids: list[str]) -> int:
    """Best-effort removal of orphaned vectors. Never raises."""
    try:
        from qdrant_client import QdrantClient
        from qdrant_client.http import models as qmodels

        from app.config import get_settings
        from app.vector.collections import RISK_SIGNALS_COLLECTION

        settings = get_settings()
        client = QdrantClient(host=settings.QDRANT_HOST, port=settings.QDRANT_PORT)
        client.delete(
            collection_name=RISK_SIGNALS_COLLECTION,
            points_selector=qmodels.PointIdsList(points=point_ids),
        )
        return len(point_ids)
    except Exception as exc:
        logger.warning(
            "dedupe_risks_qdrant_cleanup_failed",
            point_count=len(point_ids),
            error=str(exc),
        )
        return 0

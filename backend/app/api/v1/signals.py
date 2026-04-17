from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func, case
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.signal import RawSignal, SignalSource

router = APIRouter()


@router.get("/summary")
async def signal_summary(db: AsyncSession = Depends(get_db)):
    """Aggregated signal statistics for the data inventory view."""
    now = datetime.now(timezone.utc)
    day_ago = now - timedelta(hours=24)

    # Total count
    total_q = select(func.count(RawSignal.id))
    total = (await db.execute(total_q)).scalar() or 0

    # Processed vs pending
    processed_q = select(func.count(RawSignal.id)).where(RawSignal.is_processed == True)
    processed = (await db.execute(processed_q)).scalar() or 0
    pending = total - processed

    # Last 24h
    recent_q = select(func.count(RawSignal.id)).where(RawSignal.created_at >= day_ago)
    recent_24h = (await db.execute(recent_q)).scalar() or 0

    # By source
    source_q = (
        select(RawSignal.source, func.count(RawSignal.id).label("cnt"))
        .group_by(RawSignal.source)
    )
    source_rows = (await db.execute(source_q)).all()
    by_source = {row.source.value: row.cnt for row in source_rows}

    return {
        "total": total,
        "processed": processed,
        "pending": pending,
        "recent_24h": recent_24h,
        "by_source": by_source,
    }


@router.get("")
async def list_signals(
    source: SignalSource | None = None,
    is_processed: bool | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    query = select(RawSignal).order_by(RawSignal.created_at.desc())

    if source is not None:
        query = query.where(RawSignal.source == source)
    if is_processed is not None:
        query = query.where(RawSignal.is_processed == is_processed)

    # Count
    count_query = select(func.count()).select_from(query.subquery())
    total = (await db.execute(count_query)).scalar()

    # Paginate
    query = query.offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(query)
    signals = result.scalars().all()

    return {"items": signals, "total": total, "page": page, "page_size": page_size}


@router.get("/{signal_id}")
async def get_signal(signal_id: UUID, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(RawSignal).where(RawSignal.id == signal_id))
    signal = result.scalar_one_or_none()
    if not signal:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Signal not found")
    return signal


@router.post("/ingest/trigger")
async def trigger_ingestion():
    """Manually trigger RSS + NewsAPI ingestion."""
    from app.workers.tasks.ingest_rss import ingest_all_rss_feeds
    from app.workers.tasks.ingest_newsapi import ingest_newsapi

    ingest_all_rss_feeds.delay()
    ingest_newsapi.delay()

    return {"message": "Ingestion triggered"}


@router.post("/{signal_id}/process")
async def process_signal_direct(signal_id: UUID):
    """Process a single signal through the AI pipeline (sync, no Celery needed)."""
    from app.core.database import SyncSessionLocal
    from app.models.signal import RawSignal
    from app.agents.state import OrchestratorState
    from app.agents.orchestrator import orchestrator_app
    from app.services.signal_service import persist_orchestrator_result

    db = SyncSessionLocal()
    try:
        raw_signal = db.get(RawSignal, str(signal_id))
        if not raw_signal:
            from fastapi import HTTPException
            raise HTTPException(status_code=404, detail="Signal not found")

        state_input = OrchestratorState(
            raw_signal_id=str(raw_signal.id),
            signal_source=raw_signal.source.value if raw_signal.source else "unknown",
            signal_title=raw_signal.title or "",
            signal_content=raw_signal.content or "",
            signal_metadata=raw_signal.metadata_json or {},
            route_decision="",
            agent_results=[],
            final_risk_item=None,
            alert_decision=None,
            impact_assessment="",
            recommended_actions=[],
            urgency="monitor",
            error=None,
            domain_scores={},
            domain_impacts={},
        )

        result = orchestrator_app.invoke(state_input)

        final_risk = result.get("final_risk_item")
        if not final_risk:
            return {"status": "no_risk", "signal_id": str(signal_id)}

        persist_result = persist_orchestrator_result(
            db=db,
            raw_signal_id=str(raw_signal.id),
            final_risk_item=final_risk,
            alert_decision=result.get("alert_decision"),
            impact_assessment=result.get("impact_assessment", ""),
            recommended_actions=result.get("recommended_actions", []),
            urgency=result.get("urgency", "monitor"),
            domain_scores=result.get("domain_scores", {}),
            domain_impacts=result.get("domain_impacts", {}),
        )

        return {"status": "success", **persist_result}
    finally:
        db.close()


@router.post("/process-batch")
async def process_batch(
    limit: int = Query(10, ge=1, le=100),
    source: SignalSource | None = None,
):
    """Process a batch of unprocessed signals through the AI pipeline."""
    from app.core.database import SyncSessionLocal
    from app.agents.state import OrchestratorState
    from app.agents.orchestrator import orchestrator_app
    from app.services.signal_service import persist_orchestrator_result

    db = SyncSessionLocal()
    try:
        from sqlalchemy import select as sync_select, func as sql_func
        query = sync_select(RawSignal).where(RawSignal.is_processed == False).limit(limit)
        if source:
            query = query.where(RawSignal.source == source)
        query = query.order_by(
            sql_func.coalesce(RawSignal.published_at, RawSignal.created_at).desc()
        )

        signals = db.execute(query).scalars().all()
        results = []

        for raw_signal in signals:
            try:
                state_input = OrchestratorState(
                    raw_signal_id=str(raw_signal.id),
                    signal_source=raw_signal.source.value if raw_signal.source else "unknown",
                    signal_title=raw_signal.title or "",
                    signal_content=raw_signal.content or "",
                    signal_metadata=raw_signal.metadata_json or {},
                    route_decision="",
                    agent_results=[],
                    final_risk_item=None,
                    alert_decision=None,
                    impact_assessment="",
                    recommended_actions=[],
                    urgency="monitor",
                    error=None,
                    domain_scores={},
                    domain_impacts={},
                )

                result = orchestrator_app.invoke(state_input)

                final_risk = result.get("final_risk_item")
                if final_risk:
                    persist_result = persist_orchestrator_result(
                        db=db,
                        raw_signal_id=str(raw_signal.id),
                        final_risk_item=final_risk,
                        alert_decision=result.get("alert_decision"),
                        impact_assessment=result.get("impact_assessment", ""),
                        recommended_actions=result.get("recommended_actions", []),
                        urgency=result.get("urgency", "monitor"),
                        domain_scores=result.get("domain_scores", {}),
                        domain_impacts=result.get("domain_impacts", {}),
                    )
                    results.append({"signal_id": str(raw_signal.id), **persist_result})
                else:
                    raw_signal.is_processed = True
                    db.commit()
                    results.append({"signal_id": str(raw_signal.id), "status": "no_risk"})
            except Exception as e:
                results.append({"signal_id": str(raw_signal.id), "status": "error", "error": str(e)})

        return {"processed": len(results), "results": results}
    finally:
        db.close()

"""Process a raw signal through the LangGraph orchestrator pipeline."""

import structlog
from sqlalchemy import select

from app.workers.celery_app import celery_app
from app.core.database import SyncSessionLocal
from app.models.signal import RawSignal
from app.agents.state import OrchestratorState

logger = structlog.get_logger()


@celery_app.task(
    name="app.workers.tasks.process_signal.process_signal",
    bind=True,
    max_retries=3,
    default_retry_delay=30,
    retry_backoff=True,
    retry_backoff_max=300,
    retry_jitter=True,
)
def process_signal(self, signal_id: str):
    """Send a raw signal through the LangGraph orchestrator pipeline."""
    db = SyncSessionLocal()
    try:
        # 1. Load the raw signal
        raw_signal = db.get(RawSignal, signal_id)
        if not raw_signal:
            logger.error("signal_not_found", signal_id=signal_id)
            return {"status": "error", "error": "Signal not found"}

        if raw_signal.is_processed:
            logger.info("signal_already_processed", signal_id=signal_id)
            return {"status": "skipped", "reason": "already_processed"}

        # 2. Build orchestrator input
        metadata = raw_signal.metadata_json or {}
        published_at_str = raw_signal.published_at.isoformat() if raw_signal.published_at else None
        state_input = OrchestratorState(
            raw_signal_id=str(raw_signal.id),
            signal_source=raw_signal.source.value if raw_signal.source else "unknown",
            signal_title=raw_signal.title or "",
            signal_content=raw_signal.content or "",
            signal_metadata=metadata,
            signal_published_at=published_at_str,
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

        # 3. Run the LangGraph orchestrator
        from app.agents.orchestrator import orchestrator_app

        result = orchestrator_app.invoke(state_input)

        # 4. Persist results
        final_risk = result.get("final_risk_item")
        if not final_risk:
            logger.warning("no_risk_item_produced", signal_id=signal_id)
            raw_signal.is_processed = True
            db.commit()
            return {"status": "no_risk", "signal_id": signal_id}

        from app.services.signal_service import persist_orchestrator_result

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

        logger.info(
            "signal_processed",
            signal_id=signal_id,
            risk_id=persist_result.get("risk_item_id"),
            category=persist_result.get("category"),
            severity=persist_result.get("severity"),
        )

        return {"status": "success", **persist_result}

    except Exception as e:
        logger.error("signal_processing_failed", signal_id=signal_id, error=str(e))
        try:
            self.retry(exc=e)
        except self.MaxRetriesExceededError:
            return {"status": "error", "error": str(e)}
    finally:
        db.close()


@celery_app.task(
    name="app.workers.tasks.process_signal.process_unprocessed_batch",
    bind=True,
    max_retries=1,
    default_retry_delay=60,
)
def process_unprocessed_batch(self, batch_size: int = 10):
    """Auto-process unprocessed signals in configurable batch sizes.

    Called by Celery beat every 10 minutes and after ingestion runs.
    Processes newest-first so breaking news gets priority over older signals.
    """
    from datetime import datetime, timezone
    from app.models.pipeline_job import PipelineJob, JobType, JobStatus

    db = SyncSessionLocal()
    try:
        # Check if processing is enabled
        from app.models.system_config import SystemConfig
        enabled = db.execute(select(SystemConfig.value).where(SystemConfig.key == "processing_enabled")).scalar()
        if enabled == "false":
            logger.info("batch_processing_skipped", reason="disabled in settings")
            return {"status": "skipped", "reason": "disabled"}

        # Process newest signals first (by published_at), so breaking news
        # gets handled before older articles. Fall back to created_at for
        # signals without a published_at (e.g. CSV uploads).
        from sqlalchemy import func
        unprocessed = db.execute(
            select(RawSignal)
            .where(RawSignal.is_processed == False)  # noqa: E712
            .order_by(
                func.coalesce(RawSignal.published_at, RawSignal.created_at).desc()
            )
            .limit(batch_size)
        ).scalars().all()

        if not unprocessed:
            logger.info("batch_idle", message="No unprocessed signals")
            return {"status": "idle", "processed": 0}

        # Create a PipelineJob record for tracking
        job = PipelineJob(
            job_type=JobType.process_pipeline,
            status=JobStatus.running,
            trigger="scheduled",
            started_at=datetime.now(timezone.utc),
            progress=5,
            status_message=f"Processing {len(unprocessed)} signals (scheduled)...",
            params_json={"batch_size": batch_size, "trigger": "celery_beat"},
        )
        db.add(job)
        db.commit()
        db.refresh(job)
        job_id = str(job.id)

        logger.info("batch_starting", job_id=job_id, count=len(unprocessed), batch_size=batch_size)

        processed = 0
        errors = 0
        total_to_process = len(unprocessed)
        for i, signal in enumerate(unprocessed):
            # Brief pause between signals to avoid API rate limits
            if i > 0:
                import time
                time.sleep(1)

            try:
                result = process_signal(str(signal.id))
                if isinstance(result, dict) and result.get("status") == "success":
                    processed += 1
                elif isinstance(result, dict) and result.get("status") == "skipped":
                    processed += 1
                else:
                    errors += 1
            except Exception as e:
                errors += 1
                logger.warning(
                    "batch_signal_error",
                    signal_id=str(signal.id),
                    error=str(e),
                )

            # Update progress
            pct = 5 + int((i + 1) / total_to_process * 90)
            job.progress = pct
            job.status_message = f"Processed {i + 1}/{total_to_process} signals..."
            db.commit()

        # Complete the job
        job.status = JobStatus.completed
        job.progress = 100
        job.status_message = f"Processed {processed} signals ({errors} errors)"
        job.result_json = {"processed": processed, "errors": errors, "total": total_to_process}
        job.completed_at = datetime.now(timezone.utc)
        db.commit()

        logger.info("batch_complete", job_id=job_id, processed=processed, errors=errors)

        # Auto-recalculate KRI values if any signals were processed
        if processed > 0:
            try:
                from app.services.kri_service import compute_kri_values
                kri_db = SyncSessionLocal()
                try:
                    kri_result = compute_kri_values(kri_db, days=30)
                    logger.info("auto_kri_recalculate", **kri_result)
                finally:
                    kri_db.close()
            except Exception as e:
                logger.warning("auto_kri_recalculate_failed", error=str(e))

        return {"status": "success", "processed": processed, "errors": errors, "job_id": job_id}

    except Exception as e:
        logger.error("batch_processing_failed", error=str(e))
        try:
            self.retry(exc=e)
        except self.MaxRetriesExceededError:
            return {"status": "error", "error": str(e)}
    finally:
        db.close()

import structlog
from datetime import datetime, timezone

from app.workers.celery_app import celery_app
from app.core.database import SyncSessionLocal
from app.models.pipeline_job import PipelineJob, JobType, JobStatus

logger = structlog.get_logger()


@celery_app.task(name="app.workers.tasks.ingest_rss.ingest_all_rss_feeds")
def ingest_all_rss_feeds():
    """Fetch all configured RSS feeds and store raw signals."""
    from app.ingestion.rss_fetcher import fetch_all_feeds

    db = SyncSessionLocal()
    try:
        # Check if RSS ingestion is enabled
        from app.models.system_config import SystemConfig
        from sqlalchemy import select
        enabled = db.execute(select(SystemConfig.value).where(SystemConfig.key == "rss_enabled")).scalar()
        if enabled == "false":
            logger.info("rss_ingestion_skipped", reason="disabled in settings")
            return {"status": "skipped", "reason": "disabled"}

        # Create a PipelineJob record for tracking
        job = PipelineJob(
            job_type=JobType.ingest_signals,
            status=JobStatus.running,
            trigger="scheduled",
            started_at=datetime.now(timezone.utc),
            progress=10,
            status_message="Fetching RSS feeds (scheduled)...",
            params_json={"source": "rss", "trigger": "celery_beat"},
        )
        db.add(job)
        db.commit()
        db.refresh(job)
        job_id = str(job.id)

        total_new = fetch_all_feeds(db)

        # Update job as completed
        job.status = JobStatus.completed
        job.progress = 100
        job.status_message = f"Ingested {total_new} RSS signals"
        job.result_json = {"rss_signals": total_new, "total": total_new}
        job.completed_at = datetime.now(timezone.utc)
        db.commit()

        logger.info("rss_ingestion_complete", job_id=job_id, total_new=total_new)

        # Auto-trigger processing for newly ingested signals
        if total_new and total_new > 0:
            from app.workers.tasks.process_signal import process_unprocessed_batch
            process_unprocessed_batch.delay(batch_size=min(total_new, 10))
            logger.info("auto_processing_triggered", batch_size=min(total_new, 10))

        return {"status": "success", "new_signals": total_new, "job_id": job_id}

    except Exception as e:
        # Update job as failed
        try:
            job.status = JobStatus.failed
            job.progress = 0
            job.status_message = "RSS ingestion failed"
            job.error_message = str(e)[:500]
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
        except Exception:
            pass
        logger.error("rss_ingestion_failed", error=str(e))
        return {"status": "error", "error": str(e)}
    finally:
        db.close()

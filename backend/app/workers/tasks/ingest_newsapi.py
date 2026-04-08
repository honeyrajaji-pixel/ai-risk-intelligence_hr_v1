import structlog
from datetime import datetime, timezone

from app.workers.celery_app import celery_app
from app.core.database import SyncSessionLocal
from app.models.pipeline_job import PipelineJob, JobType, JobStatus

logger = structlog.get_logger()


@celery_app.task(name="app.workers.tasks.ingest_newsapi.ingest_newsapi")
def ingest_newsapi():
    """Fetch financial risk news from NewsAPI."""
    from app.ingestion.newsapi_fetcher import fetch_newsapi

    db = SyncSessionLocal()
    try:
        # Check if NewsAPI ingestion is enabled
        from app.models.system_config import SystemConfig
        from sqlalchemy import select
        enabled = db.execute(select(SystemConfig.value).where(SystemConfig.key == "newsapi_enabled")).scalar()
        if enabled == "false":
            logger.info("newsapi_ingestion_skipped", reason="disabled in settings")
            return {"status": "skipped", "reason": "disabled"}

        # Create a PipelineJob record for tracking
        job = PipelineJob(
            job_type=JobType.ingest_signals,
            status=JobStatus.running,
            trigger="scheduled",
            started_at=datetime.now(timezone.utc),
            progress=10,
            status_message="Fetching NewsAPI signals (scheduled)...",
            params_json={"source": "newsapi", "trigger": "celery_beat"},
        )
        db.add(job)
        db.commit()
        db.refresh(job)
        job_id = str(job.id)

        total_new = fetch_newsapi(db)

        job.status = JobStatus.completed
        job.progress = 100
        job.status_message = f"Ingested {total_new} NewsAPI signals"
        job.result_json = {"newsapi_signals": total_new, "total": total_new}
        job.completed_at = datetime.now(timezone.utc)
        db.commit()

        logger.info("newsapi_ingestion_complete", job_id=job_id, total_new=total_new)

        # Auto-trigger processing for newly ingested signals
        if total_new and total_new > 0:
            from app.workers.tasks.process_signal import process_unprocessed_batch
            process_unprocessed_batch.delay(batch_size=min(total_new, 10))
            logger.info("auto_processing_triggered", batch_size=min(total_new, 10))

        return {"status": "success", "new_signals": total_new, "job_id": job_id}

    except Exception as e:
        try:
            job.status = JobStatus.failed
            job.progress = 0
            job.status_message = "NewsAPI ingestion failed"
            job.error_message = str(e)[:500]
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
        except Exception:
            pass
        logger.error("newsapi_ingestion_failed", error=str(e))
        return {"status": "error", "error": str(e)}
    finally:
        db.close()

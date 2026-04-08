import structlog
from datetime import datetime, timezone

from app.workers.celery_app import celery_app
from app.core.database import SyncSessionLocal
from app.services.digest_service import generate_daily_digest
from app.models.pipeline_job import PipelineJob, JobType, JobStatus

logger = structlog.get_logger()


@celery_app.task(name="app.workers.tasks.generate_digest.generate_daily_digest_task")
def generate_daily_digest_task():
    """Generate the daily risk digest summary."""
    db = SyncSessionLocal()
    try:
        # Check if digest generation is enabled
        from app.models.system_config import SystemConfig
        from sqlalchemy import select
        enabled = db.execute(select(SystemConfig.value).where(SystemConfig.key == "digest_enabled")).scalar()
        if enabled == "false":
            logger.info("digest_generation_skipped", reason="disabled in settings")
            return {"status": "skipped", "reason": "disabled"}

        # Create a PipelineJob record for tracking
        job = PipelineJob(
            job_type=JobType.generate_digest,
            status=JobStatus.running,
            trigger="scheduled",
            started_at=datetime.now(timezone.utc),
            progress=10,
            status_message="Generating daily digest (scheduled)...",
            params_json={"trigger": "celery_beat"},
        )
        db.add(job)
        db.commit()
        db.refresh(job)
        job_id = str(job.id)

        result = generate_daily_digest(db)

        job.status = JobStatus.completed
        job.progress = 100
        job.status_message = "Daily digest generated successfully"
        job.result_json = result
        job.completed_at = datetime.now(timezone.utc)
        db.commit()

        logger.info("daily_digest_task_completed", job_id=job_id, **result)
        return result

    except Exception as e:
        try:
            job.status = JobStatus.failed
            job.progress = 0
            job.status_message = "Digest generation failed"
            job.error_message = str(e)[:500]
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
        except Exception:
            pass
        logger.error("daily_digest_task_failed", error=str(e))
        raise
    finally:
        db.close()

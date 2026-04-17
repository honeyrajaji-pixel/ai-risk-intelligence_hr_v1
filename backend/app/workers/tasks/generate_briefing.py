"""Scheduled task to generate daily intelligence briefing."""

import structlog
from datetime import datetime, timezone

from app.workers.celery_app import celery_app
from app.core.database import SyncSessionLocal
from app.models.pipeline_job import PipelineJob, JobType, JobStatus

logger = structlog.get_logger()


@celery_app.task(name="app.workers.tasks.generate_briefing.generate_daily_briefing_task")
def generate_daily_briefing_task():
    """Generate the daily intelligence briefing (threat clusters, trends, actions)."""
    db = SyncSessionLocal()
    try:
        from app.models.system_config import SystemConfig
        from sqlalchemy import select
        enabled = db.execute(select(SystemConfig.value).where(SystemConfig.key == "briefing_enabled")).scalar()
        if enabled == "false":
            logger.info("briefing_generation_skipped", reason="disabled in settings")
            return {"status": "skipped", "reason": "disabled"}

        job = PipelineJob(
            job_type=JobType.generate_digest,  # reuse type for tracking
            status=JobStatus.running,
            trigger="scheduled",
            started_at=datetime.now(timezone.utc),
            progress=10,
            status_message="Generating intelligence briefing (scheduled)...",
            params_json={"trigger": "celery_beat", "type": "briefing"},
        )
        db.add(job)
        db.commit()
        db.refresh(job)
        job_id = str(job.id)

        from app.services.briefing_service import generate_intelligence_brief
        result = generate_intelligence_brief(db, days=1)

        job.status = JobStatus.completed
        job.progress = 100
        job.status_message = "Intelligence briefing generated successfully"
        job.result_json = {"brief_id": result.get("brief_id"), "risk_count": result.get("risk_count", 0)}
        job.completed_at = datetime.now(timezone.utc)
        db.commit()

        # Notify
        try:
            from app.services.notification_service import create_notification_sync
            create_notification_sync(
                db, "briefing_ready",
                "Intelligence Briefing Ready",
                "A new intelligence briefing has been generated with the latest risk analysis.",
                link="/briefing", reference_id=job_id,
            )
            db.commit()
        except Exception:
            pass

        logger.info("daily_briefing_task_completed", job_id=job_id)
        return {"status": "success", **result}

    except Exception as e:
        try:
            job.status = JobStatus.failed
            job.progress = 0
            job.status_message = "Briefing generation failed"
            job.error_message = str(e)[:500]
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
        except Exception:
            pass
        logger.error("daily_briefing_task_failed", error=str(e))
        raise
    finally:
        db.close()

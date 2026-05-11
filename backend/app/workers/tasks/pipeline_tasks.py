"""Celery wrapper tasks that track pipeline job progress."""

import structlog
from datetime import datetime, timezone

from app.workers.celery_app import celery_app
from app.core.database import SyncSessionLocal
from app.models.pipeline_job import PipelineJob, JobStatus

logger = structlog.get_logger()


def _update_job(db, job_id: str, **kwargs):
    """Helper to update a PipelineJob row."""
    job = db.get(PipelineJob, job_id)
    if job:
        for k, v in kwargs.items():
            setattr(job, k, v)
        db.commit()


def _is_cancelled(db, job_id: str) -> bool:
    """Check if a job has been cancelled (cooperative cancellation)."""
    db.expire_all()
    job = db.get(PipelineJob, job_id)
    return job is not None and job.status == JobStatus.cancelled


@celery_app.task(name="app.workers.tasks.pipeline_tasks.run_pipeline_ingest")
def run_pipeline_ingest(job_id: str, params: dict | None = None):
    """Ingest signals from RSS/NewsAPI with progress tracking."""
    db = SyncSessionLocal()
    try:
        # Check cancellation before starting
        if _is_cancelled(db, job_id):
            logger.info("pipeline_ingest_cancelled_before_start", job_id=job_id)
            return {"status": "cancelled"}

        _update_job(
            db, job_id,
            status=JobStatus.running,
            started_at=datetime.now(timezone.utc),
            progress=5,
            status_message="Starting signal ingestion...",
        )

        # Parse params
        include_rss = True
        include_newsapi = True
        if params:
            include_rss = params.get("include_rss", True)
            include_newsapi = params.get("include_newsapi", True)

        rss_count = 0
        newsapi_count = 0

        # Stage 1: Fetch RSS feeds
        if include_rss:
            _update_job(db, job_id, progress=15, status_message="Fetching RSS feeds...")
            from app.ingestion.rss_fetcher import fetch_all_feeds
            rss_count = fetch_all_feeds(db)

            if _is_cancelled(db, job_id):
                logger.info("pipeline_ingest_cancelled_after_rss", job_id=job_id)
                return {"status": "cancelled"}
        else:
            _update_job(db, job_id, progress=15, status_message="RSS feeds skipped")

        # Stage 2: Fetch NewsAPI
        if include_newsapi:
            _update_job(db, job_id, progress=50, status_message="Fetching NewsAPI...")
            try:
                from app.ingestion.newsapi_fetcher import fetch_newsapi
                newsapi_count = fetch_newsapi(db)
            except Exception:
                newsapi_count = 0

            if _is_cancelled(db, job_id):
                logger.info("pipeline_ingest_cancelled_after_newsapi", job_id=job_id)
                return {"status": "cancelled"}
        else:
            _update_job(db, job_id, progress=50, status_message="NewsAPI skipped")

        # Stage 3: Complete
        _update_job(
            db, job_id,
            status=JobStatus.completed,
            progress=100,
            status_message=f"Ingested {rss_count + newsapi_count} signals",
            result_json={"rss_signals": rss_count, "newsapi_signals": newsapi_count, "total": rss_count + newsapi_count},
            completed_at=datetime.now(timezone.utc),
        )
        logger.info("pipeline_ingest_completed", job_id=job_id, total=rss_count + newsapi_count)
        return {"status": "success", "total": rss_count + newsapi_count}

    except Exception as e:
        # Don't overwrite cancelled status with failed
        if not _is_cancelled(db, job_id):
            _update_job(
                db, job_id,
                status=JobStatus.failed,
                progress=0,
                status_message="Ingestion failed",
                error_message=str(e),
                completed_at=datetime.now(timezone.utc),
            )
        logger.error("pipeline_ingest_failed", job_id=job_id, error=str(e))
        raise
    finally:
        db.close()


@celery_app.task(name="app.workers.tasks.pipeline_tasks.run_pipeline_process")
def run_pipeline_process(job_id: str, params: dict | None = None):
    """Process unprocessed signals through the LangGraph pipeline with progress tracking."""
    db = SyncSessionLocal()
    try:
        # Check cancellation before starting
        if _is_cancelled(db, job_id):
            logger.info("pipeline_process_cancelled_before_start", job_id=job_id)
            return {"status": "cancelled"}

        _update_job(
            db, job_id,
            status=JobStatus.running,
            started_at=datetime.now(timezone.utc),
            progress=5,
            status_message="Loading unprocessed signals...",
        )

        from app.models.signal import RawSignal
        from sqlalchemy import select

        unprocessed = db.execute(
            select(RawSignal).where(RawSignal.is_processed == False)
        ).scalars().all()

        total = len(unprocessed)

        # Apply limit from params
        limit = None
        if params:
            limit = params.get("limit")
            if limit is not None:
                limit = int(limit)

        if total == 0:
            _update_job(
                db, job_id,
                status=JobStatus.completed,
                progress=100,
                status_message="No unprocessed signals found",
                result_json={"processed": 0, "total": 0},
                completed_at=datetime.now(timezone.utc),
            )
            return {"status": "success", "processed": 0}

        # Apply limit
        if limit is not None and limit < total:
            unprocessed = unprocessed[:limit]
            total_to_process = limit
        else:
            total_to_process = total

        _update_job(db, job_id, progress=10, status_message=f"Processing {total_to_process} signals...")

        processed = 0
        errors = 0
        for i, signal in enumerate(unprocessed):
            # Cooperative cancellation check every 5 iterations
            if i % 5 == 0 and _is_cancelled(db, job_id):
                logger.info("pipeline_process_cancelled_mid_run", job_id=job_id, processed=processed)
                return {"status": "cancelled", "processed": processed}

            try:
                from app.workers.tasks.process_signal import process_signal
                process_signal(str(signal.id))
                processed += 1
            except Exception as e:
                errors += 1
                logger.warning("signal_process_error", signal_id=str(signal.id), error=str(e))

            # Update progress
            pct = 10 + int((i + 1) / total_to_process * 85)
            _update_job(
                db, job_id,
                progress=pct,
                status_message=f"Processed {i + 1}/{total_to_process} signals...",
            )

        _update_job(
            db, job_id,
            status=JobStatus.completed,
            progress=100,
            status_message=f"Processed {processed} signals ({errors} errors)",
            result_json={"processed": processed, "errors": errors, "total": total_to_process},
            completed_at=datetime.now(timezone.utc),
        )
        logger.info("pipeline_process_completed", job_id=job_id, processed=processed, errors=errors)

        # Auto-recalculate KRI values after processing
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

        return {"status": "success", "processed": processed, "errors": errors}

    except Exception as e:
        if not _is_cancelled(db, job_id):
            _update_job(
                db, job_id,
                status=JobStatus.failed,
                progress=0,
                status_message="Processing failed",
                error_message=str(e),
                completed_at=datetime.now(timezone.utc),
            )
            # Notify on failure
            try:
                from app.services.notification_service import create_notification_sync
                create_notification_sync(
                    db, "pipeline_failure",
                    "Pipeline Processing Failed",
                    f"Signal processing job failed: {str(e)[:200]}",
                    link="/pipeline", reference_id=job_id,
                )
                db.commit()
            except Exception:
                pass
        logger.error("pipeline_process_failed", job_id=job_id, error=str(e))
        raise
    finally:
        db.close()


@celery_app.task(name="app.workers.tasks.pipeline_tasks.run_pipeline_digest")
def run_pipeline_digest(job_id: str, params: dict | None = None):
    """Generate daily digest with progress tracking."""
    db = SyncSessionLocal()
    try:
        # Check cancellation before starting
        if _is_cancelled(db, job_id):
            logger.info("pipeline_digest_cancelled_before_start", job_id=job_id)
            return {"status": "cancelled"}

        _update_job(
            db, job_id,
            status=JobStatus.running,
            started_at=datetime.now(timezone.utc),
            progress=10,
            status_message="Gathering risk data...",
        )

        _update_job(db, job_id, progress=30, status_message="Analyzing risk trends...")

        # Check cancellation after analysis stage
        if _is_cancelled(db, job_id):
            logger.info("pipeline_digest_cancelled_mid_run", job_id=job_id)
            return {"status": "cancelled"}

        from app.services.digest_service import generate_daily_digest
        result = generate_daily_digest(db)

        _update_job(db, job_id, progress=80, status_message="Generating digest summary...")

        _update_job(
            db, job_id,
            status=JobStatus.completed,
            progress=100,
            status_message="Digest generated successfully",
            result_json=result,
            completed_at=datetime.now(timezone.utc),
        )
        logger.info("pipeline_digest_completed", job_id=job_id)

        # Notify on digest ready
        try:
            from app.services.notification_service import create_notification_sync
            digest_date = result.get("digest_date", "today")
            create_notification_sync(
                db, "digest_ready",
                "Daily Digest Ready",
                f"The risk intelligence digest for {digest_date} has been generated.",
                link="/digest", reference_id=job_id,
            )
            db.commit()
        except Exception:
            pass

        return {"status": "success", **result}

    except Exception as e:
        if not _is_cancelled(db, job_id):
            _update_job(
                db, job_id,
                status=JobStatus.failed,
                progress=0,
                status_message="Digest generation failed",
                error_message=str(e),
                completed_at=datetime.now(timezone.utc),
            )
            # Notify on failure
            try:
                from app.services.notification_service import create_notification_sync
                create_notification_sync(
                    db, "pipeline_failure",
                    "Digest Generation Failed",
                    f"Digest generation failed: {str(e)[:200]}",
                    link="/pipeline", reference_id=job_id,
                )
                db.commit()
            except Exception:
                pass
        logger.error("pipeline_digest_failed", job_id=job_id, error=str(e))
        raise
    finally:
        db.close()

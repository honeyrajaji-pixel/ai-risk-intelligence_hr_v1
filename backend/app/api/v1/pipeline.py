"""Pipeline job management API routes."""

import asyncio
import json
from datetime import datetime, timedelta, timezone
from uuid import UUID

import structlog
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func, case
from sqlalchemy.ext.asyncio import AsyncSession
from sse_starlette.sse import EventSourceResponse

from app.core.database import get_db
from app.models.pipeline_job import PipelineJob, JobStatus, JobType
from app.models.signal import RawSignal
from app.models.risk import RiskItem
from app.models.alert import Alert
from app.schemas.pipeline import (
    PipelineJobCreate,
    PipelineJobResponse,
    PipelineJobCancelResponse,
    PipelineJobList,
    PipelineHealthResponse,
)

logger = structlog.get_logger()
router = APIRouter()

# Map job types to their Celery wrapper tasks
TASK_MAP = {
    JobType.ingest_signals: "app.workers.tasks.pipeline_tasks.run_pipeline_ingest",
    JobType.process_pipeline: "app.workers.tasks.pipeline_tasks.run_pipeline_process",
    JobType.generate_digest: "app.workers.tasks.pipeline_tasks.run_pipeline_digest",
}


@router.post("/jobs", response_model=PipelineJobResponse)
async def create_job(body: PipelineJobCreate, db: AsyncSession = Depends(get_db)):
    """Create a new pipeline job and dispatch to Celery."""
    job = PipelineJob(
        job_type=body.job_type,
        status=JobStatus.pending,
        progress=0,
        status_message="Queued",
        params_json=body.params,
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)

    # Dispatch Celery task and store task ID
    from app.workers.celery_app import celery_app
    task_name = TASK_MAP[body.job_type]
    result = celery_app.send_task(task_name, args=[str(job.id), body.params])
    job.celery_task_id = result.id
    await db.commit()
    await db.refresh(job)

    logger.info("pipeline_job_created", job_id=str(job.id), job_type=body.job_type, celery_task_id=result.id)
    return job


@router.get("/jobs", response_model=PipelineJobList)
async def list_jobs(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    status: JobStatus | None = None,
    job_type: JobType | None = None,
    db: AsyncSession = Depends(get_db),
):
    """List pipeline jobs with optional filters."""
    query = select(PipelineJob)
    count_query = select(func.count(PipelineJob.id))

    if status:
        query = query.where(PipelineJob.status == status)
        count_query = count_query.where(PipelineJob.status == status)
    if job_type:
        query = query.where(PipelineJob.job_type == job_type)
        count_query = count_query.where(PipelineJob.job_type == job_type)

    total = (await db.execute(count_query)).scalar() or 0

    query = query.order_by(PipelineJob.created_at.desc())
    query = query.offset((page - 1) * page_size).limit(page_size)
    jobs = (await db.execute(query)).scalars().all()

    return PipelineJobList(jobs=jobs, total=total, page=page, page_size=page_size)


@router.get("/health", response_model=PipelineHealthResponse)
async def get_health(db: AsyncSession = Depends(get_db)):
    """Get pipeline health stats for last 24 hours."""
    since = datetime.now(timezone.utc) - timedelta(hours=24)

    result = await db.execute(
        select(
            func.count(PipelineJob.id).label("total"),
            func.count(case((PipelineJob.status == JobStatus.completed, 1))).label("completed"),
            func.count(case((PipelineJob.status == JobStatus.failed, 1))).label("failed"),
            func.count(case((PipelineJob.status == JobStatus.running, 1))).label("running"),
        ).where(PipelineJob.created_at >= since)
    )
    row = result.one()

    # Calculate average duration for completed jobs
    avg_result = await db.execute(
        select(
            func.avg(
                func.extract("epoch", PipelineJob.completed_at) -
                func.extract("epoch", PipelineJob.started_at)
            )
        ).where(
            PipelineJob.created_at >= since,
            PipelineJob.status == JobStatus.completed,
            PipelineJob.started_at.is_not(None),
            PipelineJob.completed_at.is_not(None),
        )
    )
    avg_duration = avg_result.scalar()

    return PipelineHealthResponse(
        total_jobs_24h=row.total,
        completed=row.completed,
        failed=row.failed,
        running=row.running,
        avg_duration_seconds=round(avg_duration, 1) if avg_duration else None,
    )


@router.get("/processing-stats")
async def processing_stats(db: AsyncSession = Depends(get_db)):
    """Real-time processing statistics across the pipeline."""
    total_signals = (await db.execute(select(func.count(RawSignal.id)))).scalar() or 0
    unprocessed = (await db.execute(
        select(func.count(RawSignal.id)).where(RawSignal.is_processed == False)  # noqa: E712
    )).scalar() or 0
    processed = total_signals - unprocessed
    total_risks = (await db.execute(select(func.count(RiskItem.id)))).scalar() or 0
    total_alerts = (await db.execute(select(func.count(Alert.id)))).scalar() or 0

    return {
        "total_signals": total_signals,
        "unprocessed_signals": unprocessed,
        "processed_signals": processed,
        "total_risks": total_risks,
        "total_alerts": total_alerts,
        "processing_percentage": round((processed / total_signals * 100), 1) if total_signals > 0 else 0,
    }


@router.get("/jobs/{job_id}", response_model=PipelineJobResponse)
async def get_job(job_id: UUID, db: AsyncSession = Depends(get_db)):
    """Get a single pipeline job."""
    job = await db.get(PipelineJob, job_id)
    if not job:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@router.post("/jobs/{job_id}/cancel", response_model=PipelineJobCancelResponse)
async def cancel_job(job_id: UUID, db: AsyncSession = Depends(get_db)):
    """Cancel a pending or running pipeline job."""
    from fastapi import HTTPException

    job = await db.get(PipelineJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if job.status not in (JobStatus.pending, JobStatus.running):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot cancel job with status '{job.status}'. Only pending or running jobs can be cancelled.",
        )

    job.status = JobStatus.cancelled
    job.completed_at = datetime.now(timezone.utc)
    job.status_message = "Cancelled by user"
    await db.commit()

    # Best-effort revoke from Celery queue (works for pending tasks)
    if job.celery_task_id:
        try:
            from app.workers.celery_app import celery_app
            celery_app.control.revoke(job.celery_task_id, terminate=False)
            logger.info("celery_task_revoked", task_id=job.celery_task_id, job_id=str(job_id))
        except Exception as e:
            logger.warning("celery_revoke_failed", task_id=job.celery_task_id, error=str(e))

    logger.info("pipeline_job_cancelled", job_id=str(job_id))
    return PipelineJobCancelResponse(
        id=job.id,
        status=job.status,
        message="Job cancelled successfully",
    )


@router.delete("/jobs/{job_id}", status_code=204)
async def delete_job(job_id: UUID, db: AsyncSession = Depends(get_db)):
    """Delete a pipeline job. Cannot delete running jobs."""
    from fastapi import HTTPException

    job = await db.get(PipelineJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if job.status == JobStatus.running:
        raise HTTPException(
            status_code=400,
            detail="Cannot delete a running job. Cancel it first.",
        )

    await db.delete(job)
    await db.commit()
    logger.info("pipeline_job_deleted", job_id=str(job_id))
    return None


@router.get("/jobs/{job_id}/stream")
async def stream_job(job_id: UUID, db: AsyncSession = Depends(get_db)):
    """SSE stream for real-time job progress updates."""

    async def event_generator():
        terminal_statuses = {JobStatus.completed, JobStatus.failed, JobStatus.cancelled}
        while True:
            # Refresh the session to get latest data
            await db.expire_all()
            job = await db.get(PipelineJob, job_id)
            if not job:
                yield {"event": "error", "data": json.dumps({"error": "Job not found"})}
                return

            data = {
                "id": str(job.id),
                "job_type": job.job_type,
                "status": job.status,
                "progress": job.progress,
                "status_message": job.status_message,
                "result_json": job.result_json,
                "error_message": job.error_message,
                "started_at": job.started_at.isoformat() if job.started_at else None,
                "completed_at": job.completed_at.isoformat() if job.completed_at else None,
            }
            yield {"event": "job_update", "data": json.dumps(data)}

            if job.status in terminal_statuses:
                return

            await asyncio.sleep(1)

    return EventSourceResponse(event_generator())

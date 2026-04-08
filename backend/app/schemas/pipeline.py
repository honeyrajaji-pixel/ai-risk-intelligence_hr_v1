"""Pydantic schemas for pipeline job API."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel

from app.models.pipeline_job import JobStatus, JobType


class PipelineJobCreate(BaseModel):
    job_type: JobType
    params: dict | None = None


class PipelineJobResponse(BaseModel):
    id: UUID
    job_type: JobType
    status: JobStatus
    progress: int
    trigger: str = "manual"
    status_message: str | None = None
    params_json: dict | None = None
    result_json: dict | None = None
    error_message: str | None = None
    celery_task_id: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class PipelineJobCancelResponse(BaseModel):
    id: UUID
    status: JobStatus
    message: str


class PipelineJobList(BaseModel):
    jobs: list[PipelineJobResponse]
    total: int
    page: int
    page_size: int


class PipelineHealthResponse(BaseModel):
    total_jobs_24h: int
    completed: int
    failed: int
    running: int
    avg_duration_seconds: float | None = None

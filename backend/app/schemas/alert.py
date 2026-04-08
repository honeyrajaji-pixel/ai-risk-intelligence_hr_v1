"""Pydantic schemas for alert API responses."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class AlertResponse(BaseModel):
    id: UUID
    risk_item_id: UUID
    level: str
    status: str
    title: str
    description: str
    acknowledged_by: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class AlertCountResponse(BaseModel):
    critical: int = 0
    warning: int = 0
    info: int = 0
    total: int = 0


class AlertUpdateRequest(BaseModel):
    status: str | None = None
    acknowledged_by: str | None = None

"""Pydantic schemas for data source API."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class DataSourceCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=128)
    source_type: str = Field(..., min_length=1, max_length=32)
    url: str | None = Field(None, max_length=2048)
    is_active: bool = True
    fetch_interval_minutes: int = Field(30, ge=1, le=1440)
    config_json: dict | None = None


class DataSourceUpdate(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=128)
    source_type: str | None = Field(None, min_length=1, max_length=32)
    url: str | None = Field(None, max_length=2048)
    is_active: bool | None = None
    fetch_interval_minutes: int | None = Field(None, ge=1, le=1440)
    config_json: dict | None = None


class DataSourceResponse(BaseModel):
    id: UUID
    name: str
    source_type: str
    url: str | None = None
    is_active: bool
    fetch_interval_minutes: int
    last_fetched_at: datetime | None = None
    config_json: dict | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class DataSourceList(BaseModel):
    sources: list[DataSourceResponse]
    total: int

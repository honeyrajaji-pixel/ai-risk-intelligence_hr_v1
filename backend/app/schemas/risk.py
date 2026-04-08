"""Pydantic schemas for risk API responses."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class EntitySchema(BaseModel):
    name: str
    type: str
    relevance: float


class RiskItemResponse(BaseModel):
    id: UUID
    raw_signal_id: UUID
    category: str
    severity: int
    confidence: float
    title: str
    summary: str
    entities_json: list[dict] | None = None
    regions_json: list[str] | None = None
    sentiment: float | None = None
    alert_level: str | None = None
    agent_used: str
    qdrant_point_id: str | None = None
    neo4j_node_id: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class RiskListResponse(BaseModel):
    items: list[RiskItemResponse]
    total: int
    page: int
    page_size: int


class TrendingRisk(BaseModel):
    category: str
    count: int
    avg_severity: float
    max_severity: int
    latest_title: str


class RiskSearchResult(BaseModel):
    risk_item_id: str
    title: str
    category: str
    severity: int
    score: float  # similarity score

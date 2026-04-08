"""Pydantic schemas for dashboard API responses."""

from pydantic import BaseModel


class DashboardSummary(BaseModel):
    total_signals: int
    total_risks: int
    total_alerts: int
    critical_alerts: int
    avg_severity: float
    signals_today: int
    risks_today: int


class RadarDataPoint(BaseModel):
    category: str
    count: int
    avg_severity: float


class HeatmapDataPoint(BaseModel):
    category: str
    severity_bucket: str  # "low", "medium", "high", "critical"
    count: int


class TrendDataPoint(BaseModel):
    date: str
    category: str
    count: int
    avg_severity: float

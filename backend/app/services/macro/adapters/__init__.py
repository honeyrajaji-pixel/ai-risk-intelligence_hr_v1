"""Historical data adapters — one per source (StatsSA, SARB, NCR, etc).

Each adapter implements HistoricalAdapter.fetch() to return a list of
SeriesPoint objects with proper provenance metadata. The seed orchestrator
in scripts/seed_phase5_history.py invokes them in priority order.
"""
from app.services.macro.adapters.base import (
    HistoricalAdapter,
    SeriesPoint,
)

__all__ = ["HistoricalAdapter", "SeriesPoint"]

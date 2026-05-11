"""Historical data adapters — one per source."""
from app.services.macro.adapters.base import HistoricalAdapter, SeriesPoint
from app.services.macro.adapters.sarb import SARBAdapter
from app.services.macro.adapters.statssa import StatsSAAdapter

__all__ = ["HistoricalAdapter", "SARBAdapter", "SeriesPoint", "StatsSAAdapter"]

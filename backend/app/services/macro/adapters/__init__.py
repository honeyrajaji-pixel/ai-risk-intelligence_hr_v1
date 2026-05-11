"""Historical data adapters — one per source."""
from app.services.macro.adapters.base import HistoricalAdapter, SeriesPoint
from app.services.macro.adapters.ncr_aggregate import NCRAggregateAdapter
from app.services.macro.adapters.sarb import SARBAdapter
from app.services.macro.adapters.statssa import StatsSAAdapter
from app.services.macro.adapters.synthetic_anchored import SyntheticAnchoredAdapter

__all__ = [
    "HistoricalAdapter",
    "NCRAggregateAdapter",
    "SARBAdapter",
    "SeriesPoint",
    "StatsSAAdapter",
    "SyntheticAnchoredAdapter",
]

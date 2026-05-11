"""StatsSA adapter — CPI (P0141) and Unemployment (QLFS).

StatsSA publishes CSVs but the formats change. For Sprint 1 we use the
hand-curated CSV at `backend/data/seeds/history/statssa_<variable>.csv`,
which the seed_phase5_history.py orchestrator downloads + commits as part
of the one-time backfill. Future versions can swap in a live HTTP fetch.
"""
from __future__ import annotations

import csv
from datetime import date, datetime
from pathlib import Path

from app.services.macro.adapters.base import HistoricalAdapter, SeriesPoint

_SEED_DIR = (
    Path(__file__).parent.parent.parent.parent.parent
    / "data" / "seeds" / "history"
)

_STATSSA_VARIABLES = {
    "sa_cpi_yoy": {
        "csv": "statssa_cpi_yoy.csv",
        "source_doc": "StatsSA CPI release P0141",
        "source_url": "https://www.statssa.gov.za/?page_id=1854&PPN=P0141",
    },
    "sa_unemployment": {
        "csv": "statssa_unemployment.csv",
        "source_doc": "StatsSA QLFS",
        "source_url": "https://www.statssa.gov.za/?page_id=1854&PPN=P0211",
    },
}


class StatsSAAdapter(HistoricalAdapter):
    source_type = "statssa"
    cadence = "monthly"  # CPI monthly; QLFS quarterly → resampled by orchestrator

    async def fetch(
        self,
        variable_code: str,
        start_date: date,
        end_date: date,
    ) -> list[SeriesPoint]:
        meta = _STATSSA_VARIABLES.get(variable_code)
        if meta is None:
            return []
        csv_path = _SEED_DIR / meta["csv"]
        if not csv_path.exists():
            return []
        out: list[SeriesPoint] = []
        with csv_path.open(newline="", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                obs = datetime.strptime(row["date"], "%Y-%m-%d").date()
                if not (start_date <= obs <= end_date):
                    continue
                out.append(
                    SeriesPoint(
                        observed_at=obs,
                        value=float(row["value"]),
                        source_type=self.source_type,
                        source_doc=meta["source_doc"],
                        source_url=meta["source_url"],
                    )
                )
        # QLFS is quarterly — caller decides whether to resample
        self.cadence = "monthly" if variable_code == "sa_cpi_yoy" else "quarterly"
        return out

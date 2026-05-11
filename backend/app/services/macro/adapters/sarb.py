"""SARB adapter — repo rate, 10y bond yield, USD/ZAR.

Same CSV-from-seeds pattern as StatsSA. SARB's actual Web Service API
(SARB Online) requires registration; for Sprint 1 we ship curated CSVs.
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

_SARB_VARIABLES = {
    "sa_repo_rate": {
        "csv": "sarb_repo_rate.csv",
        "source_doc": "SARB MMR001",
        "source_url": "https://www.resbank.co.za/en/home/what-we-do/statistics/key-statistics/selected-historical-rates",
    },
    "sa_10y_bond_yield": {
        "csv": "sarb_bond_10y.csv",
        "source_doc": "SARB 10-year government bond yield",
        "source_url": "https://www.resbank.co.za/en/home/what-we-do/statistics",
    },
    "usd_zar": {
        "csv": "sarb_usd_zar.csv",
        "source_doc": "SARB official USD/ZAR daily fixing (month-end)",
        "source_url": "https://www.resbank.co.za/en/home/what-we-do/statistics",
    },
}


class SARBAdapter(HistoricalAdapter):
    source_type = "sarb"
    cadence = "monthly"

    async def fetch(
        self,
        variable_code: str,
        start_date: date,
        end_date: date,
    ) -> list[SeriesPoint]:
        meta = _SARB_VARIABLES.get(variable_code)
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
        return out

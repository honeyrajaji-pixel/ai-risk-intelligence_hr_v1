"""NCR Aggregate adapter — Consumer Credit aggregates (quarterly → monthly).

Anchors the synthetic-anchored series in §5.3. The NCR publishes
Consumer Credit Reports quarterly; we ship a curated CSV per anchor.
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

_NCR_ANCHORS = {
    "ncr_consumer_credit_health": {
        "csv": "ncr_consumer_credit_health.csv",
        "source_doc": "NCR Consumer Credit Report (aggregate health index, derived)",
        "source_url": "https://www.ncr.org.za/index.php/statistics/consumer-credit-market-report",
    },
    "ncr_unsecured_book_size": {
        "csv": "ncr_unsecured_book_size.csv",
        "source_doc": "NCR Consumer Credit Report — unsecured book ZAR (aggregate)",
        "source_url": "https://www.ncr.org.za/index.php/statistics/consumer-credit-market-report",
    },
    "ncr_mortgage_book_size": {
        "csv": "ncr_mortgage_book_size.csv",
        "source_doc": "NCR Consumer Credit Report — mortgage book ZAR (aggregate)",
        "source_url": "https://www.ncr.org.za/index.php/statistics/consumer-credit-market-report",
    },
}


class NCRAggregateAdapter(HistoricalAdapter):
    source_type = "ncr"
    cadence = "quarterly"

    async def fetch(
        self,
        variable_code: str,
        start_date: date,
        end_date: date,
    ) -> list[SeriesPoint]:
        meta = _NCR_ANCHORS.get(variable_code)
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

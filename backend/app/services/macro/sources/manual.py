"""Manual JSON-file adapter for series that have no programmatic API.

Used for: SARB repo rate (changes 6-8x/year, easy to maintain), SA
unemployment (StatsSA QLFS quarterly), SA fuel pump price (DMRE monthly),
SA CPI YoY (StatsSA monthly), Guy Carpenter reinsurance index (quarterly),
Caldara-Iacoviello GPR index (monthly).

Data files live in `backend/data/manual_series/<spec>.json` and contain a
real source citation in the file header. To update, append new entries —
the seed task is idempotent and writes only new (variable, date) pairs.

File format:
{
    "code": "sa_repo_rate",
    "source": "South African Reserve Bank — Selected Statistics",
    "source_url": "https://www.resbank.co.za/en/home/what-we-do/statistics/key-statistics/selected-historical-rates",
    "last_updated": "2026-04-15",
    "points": [
        {"date": "2024-01-01", "value": 8.25},
        {"date": "2024-03-27", "value": 8.25},
        ...
    ]
}
"""

from __future__ import annotations

import json
import logging
from datetime import date, datetime
from pathlib import Path

from app.services.macro.sources.base import MacroDataSource, MacroPoint

logger = logging.getLogger(__name__)


# Project-relative path to the manual series store.
MANUAL_DIR = (Path(__file__).resolve().parents[4] / "data" / "manual_series").resolve()


class ManualAdapter(MacroDataSource):
    name = "manual"

    def _path(self) -> Path:
        return MANUAL_DIR / f"{self.spec}.json"

    def fetch(self, since: date) -> list[MacroPoint]:
        path = self._path()
        if not path.exists():
            logger.warning("manual_file_missing", extra={"spec": self.spec, "path": str(path)})
            return []

        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            logger.error("manual_file_invalid", extra={"spec": self.spec, "error": str(exc)})
            return []

        out: list[MacroPoint] = []
        for entry in doc.get("points", []):
            try:
                d = datetime.strptime(entry["date"], "%Y-%m-%d").date()
                if d < since:
                    continue
                v = float(entry["value"])
            except (KeyError, TypeError, ValueError):
                continue
            out.append(MacroPoint(observed_at=d, value=v))

        return out

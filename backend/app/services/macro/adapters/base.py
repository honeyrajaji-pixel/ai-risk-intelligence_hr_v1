from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import date


@dataclass
class SeriesPoint:
    """One observation, with full provenance.

    Maps 1-1 to a row inserted into `macro_series_points` (plus the
    extra source_* columns the existing schema already supports).
    """

    observed_at: date
    value: float
    source_type: str          # "statssa" | "sarb" | "ncr" | "yahoo" | "synthetic_anchored"
    source_doc: str           # human-readable citation
    source_url: str           # link to the anchor / publication
    anchor_code: str | None = None  # set when source_type == synthetic_anchored


class HistoricalAdapter(ABC):
    """Abstract base for source-tier adapters.

    Subclasses declare which `source_type` they own and implement `fetch`.
    """

    source_type: str  # one of the SeriesPoint.source_type strings
    cadence: str      # "monthly" | "quarterly" | "daily"

    @abstractmethod
    async def fetch(
        self,
        variable_code: str,
        start_date: date,
        end_date: date,
    ) -> list[SeriesPoint]:
        """Pull observations for `variable_code` in [start_date, end_date]."""

    def to_monthly(
        self,
        points: list[SeriesPoint],
        method: str = "forward_fill",
    ) -> list[SeriesPoint]:
        """Resample to month-end if cadence != monthly.

        method = "forward_fill" (default — honest for reported KRIs) or
                 "linear" (smoother but assumes continuous movement).
        """
        if self.cadence == "monthly":
            return points
        if not points:
            return points

        from calendar import monthrange

        points_sorted = sorted(points, key=lambda p: p.observed_at)
        first = points_sorted[0].observed_at.replace(day=1)
        last = points_sorted[-1].observed_at
        last_eom = date(
            last.year, last.month, monthrange(last.year, last.month)[1]
        )

        # Build a month grid (end-of-month dates) from first to last_eom
        cur = first
        months: list[date] = []
        while cur <= last_eom:
            eom = date(cur.year, cur.month, monthrange(cur.year, cur.month)[1])
            months.append(eom)
            cur = date(
                cur.year + (1 if cur.month == 12 else 0),
                1 if cur.month == 12 else cur.month + 1,
                1,
            )

        out: list[SeriesPoint] = []
        idx = 0
        last_value: float | None = None
        for eom in months:
            while (
                idx < len(points_sorted)
                and points_sorted[idx].observed_at <= eom
            ):
                last_value = points_sorted[idx].value
                idx += 1
            if last_value is None:
                continue
            src = points_sorted[min(idx - 1, len(points_sorted) - 1)]
            if method == "linear" and idx < len(points_sorted) and idx > 0:
                prev = points_sorted[idx - 1]
                nxt = points_sorted[idx]
                span = (nxt.observed_at - prev.observed_at).days or 1
                pos = (eom - prev.observed_at).days
                weight = max(0.0, min(1.0, pos / span))
                v = prev.value + (nxt.value - prev.value) * weight
            else:
                v = last_value
            out.append(
                SeriesPoint(
                    observed_at=eom,
                    value=v,
                    source_type=src.source_type,
                    source_doc=src.source_doc,
                    source_url=src.source_url,
                    anchor_code=src.anchor_code,
                )
            )
        return out

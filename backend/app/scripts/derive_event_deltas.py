"""Derive macro deltas for each historic event from macro_series_points.

For every event in `data/seeds/historic_events.yaml`, look at every macro
variable's actual observed time-series over the event window, and compute:

  baseline_value : value at window start (or closest prior obs)
  peak_value     : highest value within the window
  trough_value   : lowest value within the window
  end_value      : value at window end (or closest later obs)

Then derive signed % deltas:

  peak_pct       : (peak  - baseline) / baseline × 100   (always positive)
  trough_pct     : (trough - baseline) / baseline × 100  (always negative)
  end_pct        : (end   - baseline) / baseline × 100   (signed, "net" move)
  amplitude_pct  : max(|peak_pct|, |trough_pct|) signed by which dominates
  days_to_peak   : days from window start to peak observation
  days_to_trough : days from window start to trough observation

These deltas feed the analogical layer of Prism: when a current cluster
matches a historic event, this is the empirical macro evidence we
project from.

Persists results back into the YAML so the file is self-documenting.
Idempotent: re-running on the same window + data produces the same
deltas. Safe to re-run after macro_series_points are refreshed.

Usage:
    python -m app.scripts.derive_event_deltas
    python -m app.scripts.derive_event_deltas --only covid_q1_2020,gfc_lehman_2008
    python -m app.scripts.derive_event_deltas --dry-run    # print, don't write
"""
from __future__ import annotations

import argparse
import asyncio
from datetime import date, datetime
from pathlib import Path
from typing import Any

import yaml
from sqlalchemy import select, and_, asc

from app.core.database import AsyncSessionLocal
from app.models.macro import MacroVariable, MacroSeriesPoint


_EVENTS_PATH = Path(__file__).resolve().parents[2] / "data" / "seeds" / "historic_events.yaml"


def _parse_date(s: Any) -> date | None:
    """Accept either a date object or an ISO date string."""
    if isinstance(s, date) and not isinstance(s, datetime):
        return s
    if isinstance(s, datetime):
        return s.date()
    if isinstance(s, str):
        try:
            return date.fromisoformat(s)
        except ValueError:
            return None
    return None


async def _fetch_window(
    db, macro_id, start: date, end: date,
) -> list[tuple[date, float]]:
    """Return observations within [start, end] inclusive."""
    rows = (await db.execute(
        select(MacroSeriesPoint.observed_at, MacroSeriesPoint.value)
        .where(and_(
            MacroSeriesPoint.variable_id == macro_id,
            MacroSeriesPoint.observed_at >= start,
            MacroSeriesPoint.observed_at <= end,
        ))
        .order_by(asc(MacroSeriesPoint.observed_at))
    )).all()
    return [(r.observed_at, float(r.value)) for r in rows]


async def _fetch_baseline(db, macro_id, target: date) -> tuple[date, float] | None:
    """Return the latest observation at or before `target`.

    Used to anchor the event's pre-shock baseline value even when no
    point exists exactly on the window start date.
    """
    row = (await db.execute(
        select(MacroSeriesPoint.observed_at, MacroSeriesPoint.value)
        .where(and_(
            MacroSeriesPoint.variable_id == macro_id,
            MacroSeriesPoint.observed_at <= target,
        ))
        .order_by(MacroSeriesPoint.observed_at.desc())
        .limit(1)
    )).first()
    if row is None:
        return None
    return row.observed_at, float(row.value)


def _compute_deltas(
    baseline: tuple[date, float] | None,
    window_rows: list[tuple[date, float]],
    start: date,
) -> dict | None:
    """Compute peak / trough / end deltas + days-to-extremum.

    Returns None when there's no usable data (no baseline, or empty window).
    """
    if not baseline or not window_rows:
        return None
    base_date, base_value = baseline
    if base_value == 0:
        return None  # division by zero — skip
    peak_value = max(v for _, v in window_rows)
    trough_value = min(v for _, v in window_rows)
    end_value = window_rows[-1][1]
    peak_date = next(d for d, v in window_rows if v == peak_value)
    trough_date = next(d for d, v in window_rows if v == trough_value)
    peak_pct = (peak_value - base_value) / abs(base_value) * 100.0
    trough_pct = (trough_value - base_value) / abs(base_value) * 100.0
    end_pct = (end_value - base_value) / abs(base_value) * 100.0
    # Amplitude = the bigger swing, signed by direction
    amplitude_pct = peak_pct if abs(peak_pct) >= abs(trough_pct) else trough_pct
    return {
        "baseline_value": round(base_value, 4),
        "baseline_date": base_date.isoformat(),
        "peak_value": round(peak_value, 4),
        "peak_pct": round(peak_pct, 2),
        "trough_value": round(trough_value, 4),
        "trough_pct": round(trough_pct, 2),
        "end_value": round(end_value, 4),
        "end_pct": round(end_pct, 2),
        "amplitude_pct": round(amplitude_pct, 2),
        "days_to_peak": (peak_date - start).days,
        "days_to_trough": (trough_date - start).days,
        "n_obs_in_window": len(window_rows),
    }


async def derive_one_event(
    db, event: dict, all_macros: list[MacroVariable],
) -> dict[str, dict]:
    """Compute per-macro deltas for one event window."""
    win = event.get("window") or {}
    start = _parse_date(win.get("start"))
    end = _parse_date(win.get("end"))
    if not start or not end:
        return {}
    result: dict[str, dict] = {}
    for m in all_macros:
        baseline = await _fetch_baseline(db, m.id, start)
        rows = await _fetch_window(db, m.id, start, end)
        deltas = _compute_deltas(baseline, rows, start)
        if deltas is not None:
            result[m.code] = deltas
    return result


def _load_events() -> dict:
    if not _EVENTS_PATH.exists():
        raise FileNotFoundError(f"historic_events.yaml not found at {_EVENTS_PATH}")
    with _EVENTS_PATH.open("r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def _save_events(doc: dict) -> None:
    """Write the YAML back. Preserves comments only on the top of file —
    PyYAML doesn't roundtrip comments, but the macro_deltas section is
    machine-generated anyway.
    """
    with _EVENTS_PATH.open("w", encoding="utf-8") as f:
        # Header comment to make the file self-documenting after a regen.
        f.write(
            "# Prism — historic event library (auto-regen via "
            "derive_event_deltas.py).\n"
            "# Hand-edit fields above macro_deltas; macro_deltas is "
            "computed from\n"
            "# macro_series_points and overwritten on re-run.\n\n"
        )
        yaml.safe_dump(doc, f, sort_keys=False, default_flow_style=False)


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--only", type=str, default=None,
        help="Comma-separated event IDs to derive (e.g. 'covid_q1_2020,gfc_lehman_2008').",
    )
    parser.add_argument(
        "--dry-run", action="store_true",
        help="Print derived deltas; do not write back to YAML.",
    )
    args = parser.parse_args()

    only_ids = (
        {tok.strip() for tok in args.only.split(",") if tok.strip()}
        if args.only else None
    )

    print("=" * 72)
    print(f"derive_event_deltas — computing macro deltas from "
          f"macro_series_points")
    print("=" * 72)

    doc = _load_events()
    events = doc.get("events", []) or []

    updated = 0
    skipped = 0
    async with AsyncSessionLocal() as db:
        all_macros = (await db.execute(select(MacroVariable))).scalars().all()
        for event in events:
            ev_id = event.get("id", "")
            if only_ids and ev_id not in only_ids:
                continue
            try:
                deltas = await derive_one_event(db, event, all_macros)
            except Exception as exc:
                print(f"  [{ev_id:28s}] FAIL: {exc}")
                skipped += 1
                continue
            if not deltas:
                print(f"  [{ev_id:28s}] skip (no observations in window)")
                skipped += 1
                continue
            event["macro_deltas"] = deltas
            updated += 1
            # Print a one-line summary of what we found
            summary = ", ".join(
                f"{code}={d['amplitude_pct']:+.1f}%"
                for code, d in deltas.items()
                if abs(d["amplitude_pct"]) >= 5
            ) or "(no large moves)"
            print(f"  [{ev_id:28s}] ok   {summary}")

    if args.dry_run:
        print("\n(dry-run; not writing)")
    else:
        _save_events(doc)
        print(f"\nWrote {updated} events back to {_EVENTS_PATH}")
    print(f"Updated {updated}, skipped {skipped}.")
    print("=" * 72)


if __name__ == "__main__":
    asyncio.run(main())

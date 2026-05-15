"""Severity-regime conditioned MEV anchors for the macro shock simulator.

Methodology (4 steps):
  1. Pull every RiskItem.severity into a single monthly series (mean per month).
  2. Bin those monthly severities into quintiles 1-5 (5 = highest).
  3. For each MEV: pull its series, resample to monthly (linear interp if
     coarser-than-monthly), bin its values into quintiles 1-5.
  4. The "regime-anchored baseline" for an MEV is the simple average of MEV
     observations whose MEV-quintile equals the current severity quintile.

The current severity bin is the 30-day-trailing mean severity placed into
the same quintile cut-points from step 2.

Per-MEV quintiles are computed independently, since GDP, CPI, repo rate
etc. have totally different distributions.

All heavy lifting is pandas — no DB writes from this module; it's a
read-only inference layer that the simulator calls at period-0 setup.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

import numpy as np
import pandas as pd
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.macro import MacroSeriesPoint, MacroVariable
from app.models.risk import RiskItem

logger = logging.getLogger(__name__)

N_BINS = 5
TRAILING_WINDOW_DAYS = 30


@dataclass(frozen=True)
class RegimeSnapshot:
    """Result of one regime computation, suitable for API serialization."""

    current_bin: int                  # 1..5
    trailing_mean_severity: float
    severity_cut_points: list[float]  # length 4: q20, q40, q60, q80
    n_severity_obs: int               # months used to fit bins
    as_of: date


@dataclass(frozen=True)
class MEVAnchor:
    """Per-MEV regime-anchored baseline."""

    mev_code: str
    current_bin: int
    anchored_value: float | None      # None if no observations in this bin
    latest_value: float | None        # for comparison/debug
    n_matched: int                    # how many MEV obs sat in current_bin


# ---------------------------------------------------------------------------
# Step 1+2 — severity series → monthly quintile bins
# ---------------------------------------------------------------------------

async def _load_severity_monthly(db: AsyncSession) -> pd.Series:
    """Return a pd.Series indexed by month-start with the mean severity."""
    rows = (
        await db.execute(
            select(RiskItem.severity, RiskItem.published_at, RiskItem.created_at)
        )
    ).all()
    if not rows:
        return pd.Series(dtype=float)

    df = pd.DataFrame(
        [{"sev": r[0], "ts": r[1] or r[2]} for r in rows]
    )
    df["ts"] = pd.to_datetime(df["ts"], utc=True)
    df = df.set_index("ts")
    monthly = df["sev"].resample("MS").mean().dropna()
    return monthly


def _quintile_cut_points(values: pd.Series) -> list[float]:
    """Return the 4 internal cut-points that partition `values` into 5 bins."""
    if values.empty:
        return []
    qs = np.quantile(values.values, [0.2, 0.4, 0.6, 0.8])
    return [float(x) for x in qs]


def _assign_bin(value: float, cuts: list[float]) -> int:
    """Place `value` into bin 1..N_BINS using `cuts` (length N_BINS-1)."""
    if not cuts:
        return 0
    return int(np.digitize([value], cuts, right=False)[0]) + 1


async def compute_severity_regime(
    db: AsyncSession, as_of: date | None = None
) -> RegimeSnapshot | None:
    """Compute current severity bin from trailing-30-day mean."""
    monthly = await _load_severity_monthly(db)
    if monthly.empty:
        return None

    cuts = _quintile_cut_points(monthly)

    end = datetime.combine(
        as_of or date.today(), datetime.min.time(), tzinfo=timezone.utc
    )
    start = end - timedelta(days=TRAILING_WINDOW_DAYS)

    raw = (
        await db.execute(
            select(RiskItem.severity, RiskItem.published_at, RiskItem.created_at).where(
                (RiskItem.published_at >= start) | (RiskItem.created_at >= start)
            )
        )
    ).all()
    sevs = [
        r[0]
        for r in raw
        if (r[1] or r[2]) is not None and start <= (r[1] or r[2]) <= end
    ]
    if not sevs:
        # Fall back to the most recent monthly mean
        trailing = float(monthly.iloc[-1])
    else:
        trailing = float(np.mean(sevs))

    current_bin = _assign_bin(trailing, cuts)
    return RegimeSnapshot(
        current_bin=current_bin,
        trailing_mean_severity=round(trailing, 3),
        severity_cut_points=[round(x, 3) for x in cuts],
        n_severity_obs=int(monthly.shape[0]),
        as_of=as_of or date.today(),
    )


# ---------------------------------------------------------------------------
# Step 3+4 — per-MEV monthly quintiles + anchored baseline
# ---------------------------------------------------------------------------

async def _load_mev_monthly(
    db: AsyncSession, mev: MacroVariable
) -> pd.Series:
    """Return a monthly pd.Series for one MEV, linearly interpolated when coarser."""
    rows = (
        await db.execute(
            select(MacroSeriesPoint.observed_at, MacroSeriesPoint.value)
            .where(MacroSeriesPoint.variable_id == mev.id)
            .order_by(MacroSeriesPoint.observed_at)
        )
    ).all()
    if not rows:
        return pd.Series(dtype=float)

    df = pd.DataFrame(rows, columns=["date", "value"])
    df["date"] = pd.to_datetime(df["date"])
    df = df.set_index("date").sort_index()
    # Resample to month-start, mean for daily series, linear interp for sparse.
    monthly = df["value"].resample("MS").mean()
    monthly = monthly.interpolate(method="linear")
    return monthly.dropna()


async def get_anchored_baseline(
    db: AsyncSession,
    mev_code: str,
    regime: RegimeSnapshot,
) -> MEVAnchor:
    """Step 4: simple avg of MEV values whose own quintile matches `regime.current_bin`."""
    mev = (
        await db.execute(select(MacroVariable).where(MacroVariable.code == mev_code))
    ).scalar_one_or_none()
    if mev is None:
        return MEVAnchor(
            mev_code=mev_code, current_bin=regime.current_bin,
            anchored_value=None, latest_value=None, n_matched=0,
        )

    monthly = await _load_mev_monthly(db, mev)
    if monthly.empty:
        return MEVAnchor(
            mev_code=mev_code, current_bin=regime.current_bin,
            anchored_value=None, latest_value=None, n_matched=0,
        )

    cuts = _quintile_cut_points(monthly)
    bins = pd.Series(
        [_assign_bin(v, cuts) for v in monthly.values], index=monthly.index
    )
    matched = monthly[bins == regime.current_bin]
    anchor = float(matched.mean()) if not matched.empty else None
    return MEVAnchor(
        mev_code=mev_code,
        current_bin=regime.current_bin,
        anchored_value=round(anchor, 6) if anchor is not None else None,
        latest_value=round(float(monthly.iloc[-1]), 6),
        n_matched=int(matched.shape[0]),
    )


async def get_all_anchors(
    db: AsyncSession, regime: RegimeSnapshot
) -> list[MEVAnchor]:
    """Convenience: compute anchored baseline for every MEV that has data."""
    macros = (await db.execute(select(MacroVariable))).scalars().all()
    return [await get_anchored_baseline(db, m.code, regime) for m in macros]

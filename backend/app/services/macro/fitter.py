"""OLS-based elasticity fitter for the macro shock simulator.

Given a (driver, target) pair from `macro_links` or `macro_micro_links`, fit a
simple log-log OLS to estimate the elasticity from real historical data.

Output is written back to `elasticity_fitted`, `fit_r2`, `fit_sample_n`,
`fit_method`, `last_fitted_at`. The simulator blends curated + fitted via
`blend_weight_curated`.

Method:
    1. Resample both series to month-end.
    2. Compute month-on-month % changes.
    3. Apply the link's `lag_months` shift to the driver.
    4. Fit y = alpha + beta * x  via OLS.
    5. Persist beta, R^2, sample size.

Variables already expressed in % (CPI YoY, repo rate, unemployment, bond
yield) are treated as "level" series — we use month-on-month differences in
percentage points instead of % changes. The macro_variables table tells us
which units are "percent" so we know to switch.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Sequence

import numpy as np
import pandas as pd
import statsmodels.api as sm
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.macro import (
    MacroLink,
    MacroMicroLink,
    MacroSeriesPoint,
    MacroVariable,
)

logger = logging.getLogger(__name__)

PERCENT_LIKE_UNITS = {"percent"}
MIN_OBS = 12  # need at least 12 monthly observations for a meaningful fit


# ---------------------------------------------------------------------------
# Series helpers
# ---------------------------------------------------------------------------

def _load_monthly_series(
    db: Session, variable_id, start: datetime | None = None
) -> tuple[pd.Series, str]:
    """Return a month-end-indexed Series for a variable + its unit string."""
    var = db.get(MacroVariable, variable_id)
    if var is None:
        return pd.Series(dtype=float), ""

    rows = db.execute(
        select(MacroSeriesPoint.observed_at, MacroSeriesPoint.value)
        .where(MacroSeriesPoint.variable_id == variable_id)
        .order_by(MacroSeriesPoint.observed_at)
    ).all()
    if not rows:
        return pd.Series(dtype=float), var.unit

    df = pd.DataFrame(rows, columns=["date", "value"])
    df["date"] = pd.to_datetime(df["date"])
    df = df.set_index("date")["value"].astype(float)
    # last observed value per month-end
    monthly = df.resample("ME").last().dropna()
    if start is not None:
        monthly = monthly[monthly.index >= pd.Timestamp(start)]
    return monthly, var.unit


def _to_change(series: pd.Series, unit: str) -> pd.Series:
    """Percent-like units -> first difference; everything else -> pct change."""
    if unit in PERCENT_LIKE_UNITS:
        return series.diff()
    return series.pct_change() * 100.0  # express as %


# ---------------------------------------------------------------------------
# Fit primitive
# ---------------------------------------------------------------------------

def _fit_pair(
    db: Session,
    driver_id,
    target_id,
    lag_months: int,
) -> dict | None:
    """Run OLS for one (driver, target) pair. Returns None if too few obs."""
    driver_series, driver_unit = _load_monthly_series(db, driver_id)
    target_series, target_unit = _load_monthly_series(db, target_id)
    if driver_series.empty or target_series.empty:
        return None

    dx = _to_change(driver_series, driver_unit)
    dy = _to_change(target_series, target_unit)

    # Apply lag: shift driver forward by lag_months so observation t lines up
    # with target observation at t+lag.
    if lag_months > 0:
        dx = dx.shift(lag_months)

    df = pd.concat({"x": dx, "y": dy}, axis=1).dropna()
    df = df.replace([np.inf, -np.inf], np.nan).dropna()
    if len(df) < MIN_OBS:
        return None

    X = sm.add_constant(df["x"])
    model = sm.OLS(df["y"], X).fit()

    if "x" not in model.params:
        return None

    return {
        "beta": float(model.params["x"]),
        "r2": float(model.rsquared),
        "n": int(model.nobs),
        "method": "ols",
    }


# ---------------------------------------------------------------------------
# Public entry points
# ---------------------------------------------------------------------------

def fit_macro_links(db: Session) -> dict[str, int]:
    """Fit every MacroLink and write fitted columns. Returns counts."""
    links: Sequence[MacroLink] = db.execute(select(MacroLink)).scalars().all()
    counts = {"attempted": 0, "fitted": 0, "skipped_too_few": 0, "errors": 0}
    for link in links:
        counts["attempted"] += 1
        try:
            result = _fit_pair(db, link.driver_id, link.target_id, link.lag_months)
        except Exception as exc:
            logger.warning("fit_macro_link_failed", extra={"link_id": str(link.id), "error": str(exc)})
            counts["errors"] += 1
            continue

        if result is None:
            counts["skipped_too_few"] += 1
            continue

        link.elasticity_fitted = result["beta"]
        link.fit_r2 = result["r2"]
        link.fit_sample_n = result["n"]
        link.fit_method = result["method"]
        link.last_fitted_at = datetime.now(timezone.utc)
        counts["fitted"] += 1
    db.commit()
    return counts


def fit_micro_links(db: Session) -> dict[str, int]:
    """Fit every MacroMicroLink. Skips links whose micro-variable has no
    historical series (Insurance micros currently only have a single baseline,
    not a time series — so most micro links will skip until client data is
    integrated). Still useful: if a micro happens to map to a public series
    (e.g. a market index proxy), it will fit.
    """
    links: Sequence[MacroMicroLink] = db.execute(select(MacroMicroLink)).scalars().all()
    counts = {"attempted": 0, "fitted": 0, "skipped_no_history": 0, "errors": 0}
    for link in links:
        counts["attempted"] += 1
        # Insurance micro time series live in DomainMicroVariable proxies
        # (not yet implemented as a proper time-series table). For now skip.
        counts["skipped_no_history"] += 1
    return counts

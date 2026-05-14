"""Phase 5 — Global → SA macro regression layer.

For every `macro_links` edge where `driver.scope='global'` and
`target.scope='local'`, fit an OLS regression of the target on the
driver with lag selection and a log-difference transform option,
then persist `elasticity_fitted`, `fit_r2`, `fit_sample_n`,
`fit_method`, `last_fitted_at` back on the row.

Audit-friendly: every fitted row gets a human-readable equation
string written to `fit_method`, e.g.:

    usd_zar = 18.45 + 0.0421 * gpr_index(t-3)
    [ols_levels_lag3 | n=24 | adj_R2=0.314]

The Phase 7 simulator toggle ("Curated ↔ Fitted") then reads
`elasticity_fitted` instead of `elasticity_curated` when Fitted mode
is on. R² is exposed in the FE tooltip so the analyst can challenge
weak fits.

NB: this is a v1 single-driver-per-target regression. Multivariate
regression (e.g. usd_zar ~ brent + gpr + fed_rate) is a v2 upgrade
when more global macros land in the catalogue.

Public surface:
    fit_all_global_to_local(db) -> list[dict]   one summary per edge
"""
from __future__ import annotations

import logging
import math
from dataclasses import dataclass, asdict
from datetime import date, datetime, timezone
from typing import Iterable

import numpy as np
import pandas as pd
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.models.macro import MacroLink, MacroSeriesPoint, MacroVariable

logger = logging.getLogger(__name__)


@dataclass
class FitResult:
    driver_code: str
    target_code: str
    method: str               # e.g. "ols_levels_lag3" or "ols_logdiff_lag1"
    lag_months: int
    elasticity_fitted: float
    intercept: float
    r2: float                 # adjusted R²
    n_obs: int
    equation_str: str         # human-readable
    skipped: bool = False
    reason: str = ""

    def to_dict(self) -> dict:
        return asdict(self)


# Candidate lags (months) — credit/macro transmission usually lands
# within 6 months. Adding 9-12 isn't useful when we have <30 obs.
_CANDIDATE_LAGS = (0, 1, 3, 6)

# Minimum sample size required for a fit. Fewer than this and we
# skip rather than report a meaningless coefficient.
_MIN_SAMPLE = 12


def _series_to_monthly(rows: list[tuple[date, float]]) -> pd.Series:
    """Convert a list of (date, value) into an end-of-month indexed Series.

    Daily series → take the last observation in each calendar month.
    Monthly series → pass through.
    Quarterly series → linear interpolation to monthly.

    Returns a Series indexed by Period[M] (PeriodIndex).
    """
    if not rows:
        return pd.Series([], dtype=float, index=pd.PeriodIndex([], freq="M"))
    s = pd.Series(
        [v for _, v in rows],
        index=pd.DatetimeIndex([d for d, _ in rows]),
    ).sort_index()
    # Detect cadence from median gap
    gaps_days = s.index.to_series().diff().dt.days.dropna()
    median_gap = gaps_days.median() if len(gaps_days) else 30
    monthly = s.resample("ME").last()  # ME = month-end
    if median_gap > 60:  # quarterly or sparser
        monthly = monthly.reindex(
            pd.date_range(s.index.min(), s.index.max(), freq="ME")
        ).interpolate(method="linear", limit=6)
    return monthly.to_period("M")


def _fit_one_specification(
    driver: pd.Series,
    target: pd.Series,
    *,
    lag: int,
    log_diff: bool,
) -> tuple[float, float, float, int, np.ndarray, np.ndarray] | None:
    """Run one OLS spec. Returns (beta, alpha, adj_r2, n, y, y_hat) or
    None if degenerate."""
    if log_diff:
        # Need positive values for log; skip negatives
        if (driver <= 0).any() or (target <= 0).any():
            return None
        d = np.log(driver).diff()
        t = np.log(target).diff()
    else:
        d, t = driver.astype(float), target.astype(float)

    # Apply lag
    if lag > 0:
        d = d.shift(lag)

    aligned = pd.concat([d, t], axis=1, keys=["x", "y"]).dropna()
    if len(aligned) < _MIN_SAMPLE:
        return None
    x = aligned["x"].to_numpy()
    y = aligned["y"].to_numpy()

    # Skip if x has zero variance (constant series)
    if np.std(x) < 1e-9 or np.std(y) < 1e-9:
        return None

    # OLS via normal equations: [β α] = (X'X)^-1 X'y where X = [x  1]
    X = np.column_stack([x, np.ones_like(x)])
    try:
        coef, *_ = np.linalg.lstsq(X, y, rcond=None)
    except np.linalg.LinAlgError:
        return None
    beta, alpha = float(coef[0]), float(coef[1])
    y_hat = X @ coef
    resid = y - y_hat
    ss_tot = float(np.sum((y - y.mean()) ** 2))
    ss_res = float(np.sum(resid ** 2))
    if ss_tot <= 0:
        return None
    r2 = 1.0 - ss_res / ss_tot
    # Adjusted R²: 1 - (1-R²)(n-1)/(n-p-1)
    n, p = len(y), 1
    adj_r2 = 1.0 - (1.0 - r2) * (n - 1) / max(1, (n - p - 1))
    return beta, alpha, adj_r2, n, y, y_hat


def _format_equation(
    *, target: str, driver: str, beta: float, alpha: float,
    lag: int, log_diff: bool, r2: float, n: int, method: str,
) -> str:
    lag_part = f"(t-{lag})" if lag > 0 else "(t)"
    if log_diff:
        return (
            f"Δlog({target}) = {alpha:+.4f} {beta:+.4f}·Δlog({driver}){lag_part} "
            f"[{method} | n={n} | adj_R²={r2:.3f}]"
        )
    return (
        f"{target} = {alpha:.3f} {beta:+.4f}·{driver}{lag_part} "
        f"[{method} | n={n} | adj_R²={r2:.3f}]"
    )


def _fit_pair(
    driver_code: str,
    target_code: str,
    driver_rows: list[tuple[date, float]],
    target_rows: list[tuple[date, float]],
) -> FitResult:
    """Try every (lag, transform) spec; pick the one with highest adj R²."""
    if len(driver_rows) < _MIN_SAMPLE or len(target_rows) < _MIN_SAMPLE:
        return FitResult(
            driver_code=driver_code, target_code=target_code,
            method="skipped", lag_months=0, elasticity_fitted=0.0,
            intercept=0.0, r2=0.0, n_obs=0, equation_str="",
            skipped=True,
            reason=f"insufficient series: driver={len(driver_rows)}, target={len(target_rows)}",
        )

    driver = _series_to_monthly(driver_rows)
    target = _series_to_monthly(target_rows)

    best: tuple[float, dict] | None = None
    for log_diff in (False, True):
        for lag in _CANDIDATE_LAGS:
            res = _fit_one_specification(driver, target, lag=lag, log_diff=log_diff)
            if res is None:
                continue
            beta, alpha, adj_r2, n, _, _ = res
            if best is None or adj_r2 > best[0]:
                method = f"ols_{'logdiff' if log_diff else 'levels'}_lag{lag}"
                best = (adj_r2, dict(
                    beta=beta, alpha=alpha, n=n, lag=lag,
                    log_diff=log_diff, method=method,
                ))

    if best is None:
        return FitResult(
            driver_code=driver_code, target_code=target_code,
            method="skipped", lag_months=0, elasticity_fitted=0.0,
            intercept=0.0, r2=0.0, n_obs=0, equation_str="",
            skipped=True,
            reason="no specification produced a usable regression",
        )

    adj_r2, fit = best
    eq = _format_equation(
        target=target_code, driver=driver_code,
        beta=fit["beta"], alpha=fit["alpha"], lag=fit["lag"],
        log_diff=fit["log_diff"], r2=adj_r2, n=fit["n"],
        method=fit["method"],
    )
    return FitResult(
        driver_code=driver_code, target_code=target_code,
        method=fit["method"], lag_months=fit["lag"],
        elasticity_fitted=fit["beta"], intercept=fit["alpha"],
        r2=round(adj_r2, 4), n_obs=fit["n"],
        equation_str=eq,
    )


def fit_all_global_to_local(db: Session) -> list[dict]:
    """Fit every macro_links edge where driver=global and target=local,
    persist the fitted columns, return one summary dict per edge."""
    # Pull all global -> local edges with their endpoint codes.
    edges = db.execute(text(
        """
        SELECT ml.id, mv_d.code as driver, mv_d.id as driver_id,
               mv_t.code as target, mv_t.id as target_id
        FROM macro_links ml
        JOIN macro_variables mv_d ON mv_d.id = ml.driver_id
        JOIN macro_variables mv_t ON mv_t.id = ml.target_id
        WHERE mv_d.scope = 'global' AND mv_t.scope = 'local'
        ORDER BY mv_d.code, mv_t.code
        """
    )).all()

    out: list[dict] = []
    now = datetime.now(timezone.utc)

    for e in edges:
        d_rows = db.execute(text(
            "SELECT observed_at, value FROM macro_series_points "
            "WHERE variable_id = :id ORDER BY observed_at"
        ), {"id": e.driver_id}).all()
        t_rows = db.execute(text(
            "SELECT observed_at, value FROM macro_series_points "
            "WHERE variable_id = :id ORDER BY observed_at"
        ), {"id": e.target_id}).all()

        result = _fit_pair(
            e.driver, e.target,
            [(r.observed_at, float(r.value)) for r in d_rows],
            [(r.observed_at, float(r.value)) for r in t_rows],
        )

        if not result.skipped:
            db.execute(text(
                """
                UPDATE macro_links
                SET elasticity_fitted = :beta,
                    fit_r2            = :r2,
                    fit_sample_n      = :n,
                    fit_method        = :method,
                    last_fitted_at    = :ts,
                    updated_at        = :ts
                WHERE id = :id
                """
            ), {
                "beta": result.elasticity_fitted,
                "r2": result.r2,
                "n": result.n_obs,
                "method": result.equation_str,
                "ts": now,
                "id": e.id,
            })
        out.append(result.to_dict())

    db.commit()
    return out

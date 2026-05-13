"""Macro forecast service — per-macro baseline projection.

Reads `macro_forecast_config.yaml` to decide WHICH model AND AT WHAT
TIME RESOLUTION each macro is forecast, fits against
`macro_series_points` history, and persists to `macro_forecast_points`
(one row per horizon date per source).

Credibility design choices:
  • Model is picked per-macro, not one-size — see config notes.
  • Forecast cadence (daily / monthly / quarterly) matches the macro's
    natural publication cadence — we don't fake intra-period detail
    for slow-moving series, and we don't squash daily-trading macros
    into 12 monthly stubs.
  • CI band (80% by default) is always returned so the UI can show
    honest uncertainty alongside the central path.
  • `source` and `source_ref` are persisted so the UI can attribute
    every forecast to "ARIMA(1,1,1) v1" / "SARB MPC Mar-2026" / etc.
  • `manual` model = no auto-generation, only analyst paste via
    macro_forecast_manual.yaml. Used when official external sources
    publish a forecast we trust more than our own model.

Public entry points:
  generate_for_macro(code, db)        — one macro, returns inserted rows
  generate_all(db)                    — every macro in the config
  load_config()                       — parsed YAML

A note on the column name `horizon_month` — kept for backward
compatibility (no schema change), but it now holds any forecast-horizon
date (business day, month-end, or quarter-end depending on cadence).
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Iterable
from uuid import uuid4

import numpy as np
import pandas as pd
import yaml
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.macro import MacroForecastPoint, MacroSeriesPoint, MacroVariable

logger = logging.getLogger(__name__)

# Suppress noisy statsmodels warnings during fitting — they're informative
# but not actionable from this layer.
import warnings  # noqa: E402

warnings.filterwarnings("ignore", module="statsmodels")

_CONFIG_PATH = Path(__file__).resolve().parents[3] / "data" / "seeds" / "macro_forecast_config.yaml"


# ──────────────────────────────────────────────────────────────────────
# Config loading
# ──────────────────────────────────────────────────────────────────────


def load_config() -> dict:
    """Load and return the parsed forecast config YAML."""
    with _CONFIG_PATH.open("r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def config_for(code: str) -> dict | None:
    """Return the per-macro entry for `code`, or None if not configured."""
    doc = load_config()
    for entry in doc.get("forecasts", []):
        if entry.get("code") == code:
            return entry
    return None


# ──────────────────────────────────────────────────────────────────────
# History loader — pulls observed points and aggregates to monthly
# ──────────────────────────────────────────────────────────────────────


async def _load_history(
    db: AsyncSession, variable_id, cadence: str
) -> pd.Series:
    """Pull observed points + regularise onto the chosen forecast cadence.

    cadence:
      "daily"     → resample to business days, forward-fill weekends
      "weekly"    → resample to weeks (Fri close), mean
      "monthly"   → resample to month-end, mean
      "quarterly" → resample to quarter-end, mean

    Daily-cadence forecasts for non-daily underlying data (e.g. trying
    to forecast CPI daily) would be dishonest — the config should
    prevent that, but we don't error out here. The model just sees a
    flat forward-fill which gives a flat central path.
    """
    rows = (await db.execute(
        select(MacroSeriesPoint.observed_at, MacroSeriesPoint.value)
        .where(MacroSeriesPoint.variable_id == variable_id)
        .order_by(MacroSeriesPoint.observed_at)
    )).all()
    if not rows:
        return pd.Series(dtype="float64")
    s = pd.Series(
        [v for _, v in rows],
        index=pd.to_datetime([d for d, _ in rows]),
        dtype="float64",
    ).sort_index()

    if cadence == "daily":
        # Business-day frequency: ARIMA sees Mon-Fri with weekend gaps
        # forward-filled (so day-over-day diffs over weekends are 0).
        # This preserves the daily volatility structure during weekdays.
        s = s.resample("B").last().ffill()
    elif cadence == "weekly":
        s = s.resample("W-FRI").last().ffill()
    elif cadence == "quarterly":
        s = s.resample("QE").mean().interpolate()
    else:  # monthly (default)
        s = s.resample("ME").mean().interpolate()
    return s.dropna()


# Backward-compat alias (older callers expected monthly-only loader)
async def _load_monthly_history(db: AsyncSession, variable_id) -> pd.Series:
    return await _load_history(db, variable_id, "monthly")


# ──────────────────────────────────────────────────────────────────────
# Model adapters — each returns (central, lo_80, hi_80) numpy arrays of
# length `horizon` and an integer "min history" requirement.
# ──────────────────────────────────────────────────────────────────────


def _fit_arima(history: pd.Series, order: tuple[int, int, int], horizon: int, alpha: float):
    """Fit ARIMA and return (central, lo, hi)."""
    from statsmodels.tsa.arima.model import ARIMA

    model = ARIMA(history, order=order).fit()
    fc = model.get_forecast(steps=horizon)
    central = fc.predicted_mean.to_numpy()
    ci = fc.conf_int(alpha=alpha)
    lo = ci.iloc[:, 0].to_numpy()
    hi = ci.iloc[:, 1].to_numpy()
    return central, lo, hi, f"ARIMA({order[0]},{order[1]},{order[2]}) v1"


def _fit_sarima(
    history: pd.Series,
    order: tuple[int, int, int],
    seasonal_order: tuple[int, int, int, int],
    horizon: int,
    alpha: float,
):
    """Fit SARIMAX with seasonal component (used for inflation, etc.)."""
    from statsmodels.tsa.statespace.sarimax import SARIMAX

    model = SARIMAX(
        history,
        order=order,
        seasonal_order=seasonal_order,
        enforce_stationarity=False,
        enforce_invertibility=False,
    ).fit(disp=False)
    fc = model.get_forecast(steps=horizon)
    central = fc.predicted_mean.to_numpy()
    ci = fc.conf_int(alpha=alpha)
    lo = ci.iloc[:, 0].to_numpy()
    hi = ci.iloc[:, 1].to_numpy()
    ref = f"SARIMA{order}x{seasonal_order} v1"
    return central, lo, hi, ref


def _fit_random_walk_drift(
    history: pd.Series, horizon: int, alpha: float, drift_override: float | None = None
):
    """Random-walk-with-drift: central = last + drift × t.

    Drift estimated as mean of monthly diffs; CI widens as sqrt(t) × sd(diffs).
    The right model for step-function macros (repo rate) and unforecastable
    indices (GPR) where pretending we can do better than naive is dishonest.
    """
    diffs = history.diff().dropna()
    drift = float(diffs.mean()) if drift_override is None else float(drift_override)
    sigma = float(diffs.std(ddof=1)) if len(diffs) > 1 else 0.0
    last = float(history.iloc[-1])

    # 80% z-score = 1.282 (two-tailed alpha=0.20 → z = 1.2816)
    z = 1.2816 if abs(alpha - 0.20) < 1e-6 else float(
        np.abs(np.percentile(np.random.standard_normal(10000), 100 * (1 - alpha / 2)))
    )

    central = np.array([last + drift * (t + 1) for t in range(horizon)])
    se = np.array([sigma * np.sqrt(t + 1) for t in range(horizon)])
    lo = central - z * se
    hi = central + z * se
    return central, lo, hi, f"RandomWalkDrift(drift={drift:.4f}, sd={sigma:.4f})"


# ──────────────────────────────────────────────────────────────────────
# Dispatcher
# ──────────────────────────────────────────────────────────────────────


def _next_horizon_dates(
    last_obs_date: date, horizon: int, cadence: str
) -> list[date]:
    """Return future dates after `last_obs_date`, length `horizon`,
    spaced according to `cadence`.

    - daily     → next `horizon` business days
    - weekly    → next `horizon` Fridays
    - monthly   → first-of-month for the next `horizon` months
    - quarterly → first-day of each of the next `horizon` quarters

    The first-of-month / first-of-quarter convention is preserved for
    backward compatibility with the existing `horizon_month` column —
    the column name is now slightly misleading but no schema change is
    needed.
    """
    last_ts = pd.Timestamp(last_obs_date)
    if cadence == "daily":
        # Next `horizon` business days strictly after last_obs_date
        next_bd = pd.bdate_range(
            start=last_ts + pd.offsets.BDay(1), periods=horizon, freq="B"
        )
        return [d.date() for d in next_bd]
    if cadence == "weekly":
        next_fri = pd.date_range(
            start=last_ts + pd.Timedelta(days=1), periods=horizon, freq="W-FRI"
        )
        return [d.date() for d in next_fri]
    if cadence == "quarterly":
        out: list[date] = []
        y, m = last_obs_date.year, last_obs_date.month
        # Snap to start of NEXT quarter
        next_q_month = ((m - 1) // 3 + 1) * 3 + 1
        if next_q_month > 12:
            next_q_month -= 12
            y += 1
        for _ in range(horizon):
            out.append(date(y, next_q_month, 1))
            next_q_month += 3
            if next_q_month > 12:
                next_q_month -= 12
                y += 1
        return out
    # monthly default
    out2: list[date] = []
    y, m = last_obs_date.year, last_obs_date.month
    for _ in range(horizon):
        m += 1
        if m > 12:
            m = 1
            y += 1
        out2.append(date(y, m, 1))
    return out2


def _monthly_anchors_after(last_obs_date: date, n: int = 12) -> list[date]:
    """Return `n` first-of-month dates immediately after `last_obs_date`.

    Used to align the simulator's monthly shocked trajectory onto a
    forecast that may itself be daily or quarterly. The shocked
    trajectory is always 12 monthly points (t=1..12), so we hand the
    frontend a parallel array of 12 dates to plot it against.
    """
    return _next_horizon_dates(last_obs_date, n, "monthly")


def _build_points(
    *,
    variable_id,
    horizon_dates: list[date],
    central: np.ndarray,
    lo: np.ndarray,
    hi: np.ndarray,
    source: str,
    source_ref: str,
    now: datetime,
) -> list[MacroForecastPoint]:
    return [
        MacroForecastPoint(
            id=uuid4(),
            variable_id=variable_id,
            horizon_month=d,
            central=float(c),
            lo_80=float(lo_i),
            hi_80=float(hi_i),
            source=source,
            source_ref=source_ref,
            generated_at=now,
        )
        for d, c, lo_i, hi_i in zip(horizon_dates, central, lo, hi)
    ]


async def generate_for_macro(code: str, db: AsyncSession) -> dict:
    """Generate + persist forecast points for one macro.

    Idempotent: existing rows for the same (variable, source) are deleted
    before re-insertion so re-running picks up the latest history without
    accumulating stale forecasts.

    Returns: {"code": ..., "model": ..., "n_points": ..., "ref": ...}
    or {"code": ..., "skipped": "<reason>"} on skip.
    """
    cfg_entry = config_for(code)
    if not cfg_entry:
        return {"code": code, "skipped": "no config entry"}

    var = (await db.execute(
        select(MacroVariable).where(MacroVariable.code == code)
    )).scalar_one_or_none()
    if not var:
        return {"code": code, "skipped": "macro variable not found"}

    defaults = load_config().get("defaults", {})
    # New cadence-aware config; fall back to legacy monthly defaults so
    # an older YAML still works.
    cadence = cfg_entry.get(
        "horizon_cadence", defaults.get("horizon_cadence", "monthly")
    )
    horizon = int(
        cfg_entry.get(
            "horizon_periods",
            cfg_entry.get("horizon_months", defaults.get("horizon_periods", 12)),
        )
    )
    alpha = float(cfg_entry.get("confidence", defaults.get("confidence", 0.20)))
    model_kind = cfg_entry.get("model", "arima")

    if model_kind == "manual":
        # Manual entries are loaded elsewhere; this dispatcher doesn't
        # auto-generate them.
        return {"code": code, "skipped": "manual model — analyst paste only"}

    history = await _load_history(db, var.id, cadence)
    # Minimum observations vary by cadence: daily ARIMA wants a lot more
    # history than monthly because each day is a separate observation.
    if cadence == "daily":
        min_obs = {
            "arima": 200,             # ~10 months of trading days
            "sarima": 500,            # 2 years for any seasonal structure
            "random_walk_drift": 30,  # ~6 weeks
        }.get(model_kind, 200)
    elif cadence == "weekly":
        min_obs = {"arima": 50, "sarima": 104, "random_walk_drift": 8}.get(model_kind, 50)
    elif cadence == "quarterly":
        min_obs = {"arima": 8, "sarima": 16, "random_walk_drift": 4}.get(model_kind, 8)
    else:
        min_obs = {"arima": 12, "sarima": 24, "random_walk_drift": 4}.get(model_kind, 12)
    if len(history) < min_obs:
        return {
            "code": code,
            "skipped": f"insufficient {cadence} history ({len(history)} obs, need {min_obs})",
        }

    last_date = history.index[-1].date()
    today = date.today()

    # Compute the gap (in cadence periods) between the last observation
    # and today. The model emits a continuous chain of predictions; we
    # then label the first `gap` of them as nowcast (model-filled bridge
    # over stale data) and the next `horizon` as forecast (forward-
    # looking projection from today).
    candidate_dates = _next_horizon_dates(last_date, 365, cadence)
    gap = sum(1 for d in candidate_dates if d <= today)
    total_steps = gap + horizon
    all_dates = _next_horizon_dates(last_date, total_steps, cadence)
    nowcast_dates = all_dates[:gap]
    forecast_dates = all_dates[gap:gap + horizon]

    try:
        if model_kind == "arima":
            order = tuple(cfg_entry.get("order", [1, 1, 1]))
            central, lo, hi, ref = _fit_arima(history, order, total_steps, alpha)
            source = "arima"
        elif model_kind == "sarima":
            order = tuple(cfg_entry.get("order", [1, 1, 1]))
            seasonal_order = tuple(cfg_entry.get("seasonal_order", [1, 0, 1, 12]))
            central, lo, hi, ref = _fit_sarima(history, order, seasonal_order, total_steps, alpha)
            source = "sarima"
        elif model_kind == "random_walk_drift":
            drift_override = cfg_entry.get("drift")
            central, lo, hi, ref = _fit_random_walk_drift(
                history, total_steps, alpha, drift_override=drift_override
            )
            source = "random_walk_drift"
        else:
            return {"code": code, "skipped": f"unknown model: {model_kind}"}
    except Exception as exc:
        logger.exception("forecast fit failed for %s", code)
        return {"code": code, "skipped": f"fit failed: {exc}"}

    # Split the predictions: first `gap` → nowcast, rest → forecast.
    # Both share the same fitted model and source_ref; the `source`
    # column distinguishes them so the API can split the response.
    nowcast_source = f"nowcast_{source}"
    now = datetime.now(timezone.utc)

    # Wipe existing rows for BOTH the forecast and nowcast sources of
    # this variable so re-runs don't accumulate stale predictions.
    await db.execute(
        delete(MacroForecastPoint).where(
            MacroForecastPoint.variable_id == var.id,
            MacroForecastPoint.source.in_([source, nowcast_source]),
        )
    )

    nowcast_points = _build_points(
        variable_id=var.id,
        horizon_dates=nowcast_dates,
        central=central[:gap],
        lo=lo[:gap],
        hi=hi[:gap],
        source=nowcast_source,
        source_ref=ref,
        now=now,
    ) if gap > 0 else []

    forecast_points = _build_points(
        variable_id=var.id,
        horizon_dates=forecast_dates,
        central=central[gap:gap + horizon],
        lo=lo[gap:gap + horizon],
        hi=hi[gap:gap + horizon],
        source=source,
        source_ref=ref,
        now=now,
    )

    db.add_all(nowcast_points + forecast_points)
    await db.commit()

    return {
        "code": code,
        "model": model_kind,
        "source": source,
        "ref": ref,
        "cadence": cadence,
        "n_points": len(forecast_points),
        "n_nowcast": len(nowcast_points),
        "history_obs": len(history),
        "last_history_date": str(last_date),
        "first_horizon": str(forecast_dates[0]) if forecast_dates else None,
        "last_horizon": str(forecast_dates[-1]) if forecast_dates else None,
    }


async def generate_all(db: AsyncSession) -> list[dict]:
    """Generate forecasts for every macro listed in the config."""
    doc = load_config()
    out: list[dict] = []
    for entry in doc.get("forecasts", []):
        code = entry.get("code")
        if not code:
            continue
        result = await generate_for_macro(code, db)
        out.append(result)
    return out

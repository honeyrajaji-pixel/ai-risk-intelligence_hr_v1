"""Phase 6 — SA macro → KPI regression layer.

For every `macro_kpi_links` edge, fits an OLS regression of the KPI
on the macro driver (with lag selection + log-difference option) and
persists `elasticity_fitted`, `fit_r2`, `fit_sample_n`, `fit_method`
(full equation string), `last_fitted_at` back on the row.

The KPI time-series comes from the Phase-4 synthesised
`retail_kpi_observations` rows (source_type='synthetic_event_anchored'),
averaged across products per month so we get one KPI value per
(slug, month) — matching the (macro, kpi_slug) granularity of
macro_kpi_links.

The Phase 7 simulator toggle reads `elasticity_fitted` when Fitted
mode is on. R² is exposed on the FE so the analyst can challenge
weak fits.

Public surface:
    fit_all_macro_to_kpi(db) -> list[dict]   one summary per edge
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, asdict
from datetime import date, datetime, timezone

import numpy as np
import pandas as pd
from sqlalchemy import text
from sqlalchemy.orm import Session

# Reuse the OLS specification-search machinery from Phase 5.
from app.services.macro.transmission_fit import (
    _CANDIDATE_LAGS,
    _MIN_SAMPLE,
    _fit_one_specification,
    _format_equation,
    _series_to_monthly,
)

logger = logging.getLogger(__name__)


@dataclass
class KpiFitResult:
    macro_code: str
    kpi_slug: str
    method: str
    lag_months: int
    elasticity_fitted: float
    intercept: float
    r2: float
    n_obs: int
    equation_str: str
    skipped: bool = False
    reason: str = ""

    def to_dict(self) -> dict:
        return asdict(self)


def _load_kpi_monthly(db: Session, kpi_slug: str) -> list[tuple[date, float]]:
    """Average synthesised KPI observations across products into one
    monthly series. Uses source_type='synthetic_event_anchored' (the
    Phase 4 series); falls back to 'synthetic_anchored' if not present."""
    rows = db.execute(text(
        """
        SELECT observed_at, AVG(value) as v
        FROM retail_kpi_observations
        WHERE kpi_slug = :slug
          AND source_type IN ('synthetic_event_anchored', 'synthetic_anchored')
        GROUP BY observed_at
        ORDER BY observed_at
        """
    ), {"slug": kpi_slug}).all()
    return [(r.observed_at, float(r.v)) for r in rows]


def _fit_macro_kpi_pair(
    macro_code: str,
    kpi_slug: str,
    macro_rows: list[tuple[date, float]],
    kpi_rows: list[tuple[date, float]],
) -> KpiFitResult:
    if len(macro_rows) < _MIN_SAMPLE or len(kpi_rows) < _MIN_SAMPLE:
        return KpiFitResult(
            macro_code=macro_code, kpi_slug=kpi_slug,
            method="skipped", lag_months=0, elasticity_fitted=0.0,
            intercept=0.0, r2=0.0, n_obs=0, equation_str="",
            skipped=True,
            reason=f"insufficient series: macro={len(macro_rows)}, kpi={len(kpi_rows)}",
        )
    driver = _series_to_monthly(macro_rows)
    target = _series_to_monthly(kpi_rows)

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
        return KpiFitResult(
            macro_code=macro_code, kpi_slug=kpi_slug,
            method="skipped", lag_months=0, elasticity_fitted=0.0,
            intercept=0.0, r2=0.0, n_obs=0, equation_str="",
            skipped=True,
            reason="no specification produced a usable regression",
        )
    adj_r2, fit = best
    eq = _format_equation(
        target=kpi_slug, driver=macro_code,
        beta=fit["beta"], alpha=fit["alpha"], lag=fit["lag"],
        log_diff=fit["log_diff"], r2=adj_r2, n=fit["n"],
        method=fit["method"],
    )
    return KpiFitResult(
        macro_code=macro_code, kpi_slug=kpi_slug,
        method=fit["method"], lag_months=fit["lag"],
        elasticity_fitted=fit["beta"], intercept=fit["alpha"],
        r2=round(adj_r2, 4), n_obs=fit["n"],
        equation_str=eq,
    )


def fit_all_macro_to_kpi(db: Session) -> list[dict]:
    """Fit every macro_kpi_links row, persist back."""
    edges = db.execute(text(
        """
        SELECT mkl.id, mv.code as macro, mv.id as macro_id, mkl.kpi_slug
        FROM macro_kpi_links mkl
        JOIN macro_variables mv ON mv.id = mkl.macro_id
        ORDER BY mv.code, mkl.kpi_slug
        """
    )).all()

    out: list[dict] = []
    now = datetime.now(timezone.utc)

    # Cache per-macro and per-kpi series to avoid n×m DB hits.
    macro_cache: dict[str, list[tuple[date, float]]] = {}
    kpi_cache: dict[str, list[tuple[date, float]]] = {}

    for e in edges:
        if e.macro not in macro_cache:
            macro_cache[e.macro] = [
                (r.observed_at, float(r.value)) for r in db.execute(text(
                    "SELECT observed_at, value FROM macro_series_points "
                    "WHERE variable_id = :id ORDER BY observed_at"
                ), {"id": e.macro_id}).all()
            ]
        if e.kpi_slug not in kpi_cache:
            kpi_cache[e.kpi_slug] = _load_kpi_monthly(db, e.kpi_slug)

        result = _fit_macro_kpi_pair(
            e.macro, e.kpi_slug,
            macro_cache[e.macro], kpi_cache[e.kpi_slug],
        )
        if not result.skipped:
            # NB: macro_kpi_links lacks a `last_fitted_at` column (unlike
            # macro_links / macro_micro_links). We use the standard
            # `updated_at` timestamp as the "fitted at" marker.
            db.execute(text(
                """
                UPDATE macro_kpi_links
                SET elasticity_fitted = :beta,
                    fit_r2            = :r2,
                    fit_sample_n      = :n,
                    fit_method        = :method,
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

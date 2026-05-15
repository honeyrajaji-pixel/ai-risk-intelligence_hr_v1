"""Macro shock simulator API.

Read endpoints (anyone):
    GET  /macro/variables                       — list with current value
    GET  /macro/variables/{code}/series         — historical timeseries
    GET  /macro/links                           — full causal graph
    GET  /insurance/micro-variables             — insurance micros + baselines
    GET  /shock/scenarios                       — saved scenario templates

Mutation endpoints:
    POST /shock/run                             — run a shock synchronously
    POST /shock/scenarios                       — save a scenario template
    GET  /shock/runs/{run_id}                   — fetch a stored run
"""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.domain import Domain, DomainMicroVariable
from app.models.vertical_shockable import VerticalUserShockable
from app.models.kri_threshold import KRIThreshold
from app.models.macro import (
    MacroForecastPoint,
    MacroLink,
    MacroMicroLink,
    MacroSeriesPoint,
    MacroVariable,
    MicroVariableBaseline,
    ShockRun,
    ShockScenario,
)


# Two distinct routers — mounted at /macro and /shock by router.py.
macro_router = APIRouter()
shock_router = APIRouter()
insurance_router = APIRouter()


# ---------------------------------------------------------------------------
# Pydantic schemas
# ---------------------------------------------------------------------------

class MacroVarOut(BaseModel):
    code: str
    name: str
    tier: int
    scope: str = "local"   # "global" | "local"  (Phase 8)
    unit: str
    cadence: str
    is_user_shockable: bool
    description: str | None = None
    latest_value: float | None = None
    latest_date: str | None = None


class SeriesPointOut(BaseModel):
    date: str
    value: float


class ForecastPointOut(BaseModel):
    """One forecast horizon point: central path + 80% confidence band.

    `horizon_month` is kept as the field name for back-compat with the
    DB column, but now holds any forecast-horizon date (business day,
    month-end, or quarter-end) depending on `forecast_cadence` on the
    parent response.
    """
    horizon_month: str          # yyyy-mm-dd
    central: float
    lo_80: float
    hi_80: float


class MacroForecastOut(BaseModel):
    """Bundled response for the Macro Forecast & Shock Trajectory panel.

    Three layers of values, chronologically:
      - `history`           — real observed points up to last_obs_date
      - `nowcast`           — model-fitted points from last_obs+1 to today
                              (bridges the gap when data is stale; empty
                              when history is current)
      - `baseline_forecast` — model-projected points from today forward

    Both nowcast and baseline_forecast share the same fitted model;
    they're labelled differently so the UI can draw nowcast as a
    distinct dashed segment (grey, no CI band) and reserve the dotted
    forecast styling for the future.

    `monthly_anchors` is a 12-element array of yyyy-mm-01 dates aligned
    to the simulator's t=1..12 monthly shock periods — used to overlay
    the shocked trajectory on top.
    """
    code: str
    name: str
    unit: str
    cadence: str                  # observed-data cadence (daily/monthly/quarterly)
    forecast_cadence: str         # forecast time-resolution (matches horizon_month spacing)
    history: list[SeriesPointOut]
    nowcast: list[ForecastPointOut]
    baseline_forecast: list[ForecastPointOut]
    monthly_anchors: list[str]    # 12 dates for shocked-trajectory alignment
    source: str | None            # 'arima' | 'sarima' | 'random_walk_drift' | …
    source_ref: str | None        # 'ARIMA(1,1,1) v1' | 'SARB MPC Mar-2026' | …
    forecast_generated_at: str | None


class MacroLinkOut(BaseModel):
    driver_code: str
    target_code: str
    elasticity_curated: float
    elasticity_fitted: float | None
    fit_r2: float | None
    fit_sample_n: int | None
    blend_weight_curated: float
    lag_months: int
    rationale: str
    literature_ref: str | None = None


class MacroMicroLinkOut(BaseModel):
    driver_code: str
    micro_slug: str
    micro_name: str
    business_line: str | None
    elasticity_curated: float
    elasticity_fitted: float | None
    fit_r2: float | None
    fit_sample_n: int | None
    blend_weight_curated: float
    lag_months: int
    rationale: str
    literature_ref: str | None = None


class MicroVarOut(BaseModel):
    slug: str
    name: str
    category: str | None
    description: str | None = None
    baseline_value: float | None = None
    baseline_unit: str | None = None
    baseline_as_of: str | None = None
    source_doc: str | None = None
    source_url: str | None = None
    source_page: int | None = None
    source_type: str | None = None
    kri_green_max: float | None = None
    kri_amber_max: float | None = None
    kri_direction: str | None = None
    kri_status_now: str | None = None  # "green" | "amber" | "red" against baseline


class ShockSpec(BaseModel):
    delta_pct: float | None = None
    delta_abs: float | None = None


class ShockRunRequest(BaseModel):
    shocks: dict[str, ShockSpec] = Field(..., description="{macro_code: {delta_pct: ...}}")
    horizon_months: int = Field(12, ge=3, le=36)
    domain_slug: str = "insurance"
    scenario_id: UUID | None = None
    # Provenance — set by callers like Prism when a run originates from
    # a threat cluster. source_type in {"threat_cluster","manual"}. The snapshot
    # is stored verbatim so the UI can render a "Simulated from: …" breadcrumb
    # on historical runs, even if the source cluster regenerates later.
    source_type: str | None = None
    source_snapshot_json: dict | None = None
    # Phase 7 — Curated/Fitted toggle. "auto" keeps the per-edge
    # blend_weight_curated; "curated" forces the cascade to use curated
    # elasticities only; "fitted" forces fitted (with curated fall-back
    # where fitted is NULL).
    elasticity_mode: str = Field(
        "auto", pattern="^(auto|curated|fitted)$",
        description="Phase 7 toggle: auto | curated | fitted",
    )


class ShockScenarioOut(BaseModel):
    id: UUID
    name: str
    description: str | None
    shocks_json: dict
    horizon_months: int
    is_template: bool


class ShockScenarioCreate(BaseModel):
    name: str
    description: str | None = None
    shocks: dict[str, ShockSpec]
    horizon_months: int = 12


class ShockRunOut(BaseModel):
    id: UUID
    scenario_id: UUID | None
    run_at: str
    horizon_months: int
    shocks_json: dict
    macro_results_json: dict
    micro_results_json: dict
    kpi_results_json: dict | None = None
    summary_json: dict
    narrative: str | None = None
    source_type: str | None = None
    source_snapshot_json: dict | None = None


# ---------------------------------------------------------------------------
# /macro endpoints
# ---------------------------------------------------------------------------

@macro_router.get("/variables", response_model=list[MacroVarOut])
async def list_macro_variables(
    vertical: str | None = Query(None, description="Filter is_user_shockable to this vertical's join rows"),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(MacroVariable).order_by(MacroVariable.tier, MacroVariable.code))).scalars().all()

    shockable_macro_ids: set | None = None
    if vertical:
        vrow = (
            await db.execute(select(Domain).where(Domain.slug == vertical))
        ).scalar_one_or_none()
        if vrow is not None:
            shockable_macro_ids = set(
                (
                    await db.execute(
                        select(VerticalUserShockable.macro_id).where(
                            VerticalUserShockable.vertical_id == vrow.id
                        )
                    )
                ).scalars().all()
            )

    out: list[MacroVarOut] = []
    for r in rows:
        latest = (
            await db.execute(
                select(MacroSeriesPoint)
                .where(MacroSeriesPoint.variable_id == r.id)
                .order_by(MacroSeriesPoint.observed_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        shockable_flag = (
            (r.id in shockable_macro_ids)
            if shockable_macro_ids is not None
            else r.is_user_shockable
        )
        out.append(
            MacroVarOut(
                code=r.code,
                name=r.name,
                tier=r.tier,
                scope=getattr(r, "scope", "local"),
                unit=r.unit,
                cadence=r.cadence,
                is_user_shockable=shockable_flag,
                description=r.description,
                latest_value=float(latest.value) if latest else None,
                latest_date=latest.observed_at.isoformat() if latest else None,
            )
        )
    return out


@macro_router.get("/variables/{code}/series", response_model=list[SeriesPointOut])
async def get_macro_series(
    code: str,
    years: int = Query(10, ge=1, le=20),
    db: AsyncSession = Depends(get_db),
):
    var = (
        await db.execute(select(MacroVariable).where(MacroVariable.code == code))
    ).scalar_one_or_none()
    if var is None:
        raise HTTPException(status_code=404, detail=f"Macro variable not found: {code}")

    rows = (
        await db.execute(
            select(MacroSeriesPoint.observed_at, MacroSeriesPoint.value)
            .where(MacroSeriesPoint.variable_id == var.id)
            .order_by(MacroSeriesPoint.observed_at)
        )
    ).all()
    return [SeriesPointOut(date=r.observed_at.isoformat(), value=float(r.value)) for r in rows]


@macro_router.get("/variables/{code}/forecast", response_model=MacroForecastOut)
async def get_macro_forecast(
    code: str,
    history_months: int = Query(
        12, ge=3, le=120,
        description="How many trailing months of observed history to include "
                    "in the response. Default = 12 so the forecast section "
                    "gets ~50% of the chart visually.",
    ),
    source: str | None = Query(
        None,
        description="Preferred forecast source (arima / sarima / "
                    "random_walk_drift / sarb_mpc / etc.). If multiple sources "
                    "exist for this macro and none is specified, picks the "
                    "most recently generated one.",
    ),
    db: AsyncSession = Depends(get_db),
):
    """Bundle history + baseline forecast for one macro.

    Powers the new "S2 — Macro Forecast & Shock Trajectory" panel.
    Shocked trajectory is overlaid on the frontend from the existing
    `result.macro_results_json[code]` already populated by /shock/run —
    no shock-cascade logic lives in this endpoint.
    """
    var = (
        await db.execute(select(MacroVariable).where(MacroVariable.code == code))
    ).scalar_one_or_none()
    if var is None:
        raise HTTPException(status_code=404, detail=f"Macro variable not found: {code}")

    # History — scale the window by data cadence so the chart has enough
    # points to look balanced. 12 months of daily data = 244 points
    # (great); 12 months of quarterly data = 4 points (terrible — chart
    # looks like a stub). We multiply the requested window by a cadence-
    # specific factor: quarterly 3×, monthly 1.25×, daily 1× (already
    # rich), so the rendered chart always has at least ~12 history points.
    cadence_factor = {
        "daily": 1.0,
        "weekly": 1.5,
        "monthly": 1.25,
        "quarterly": 3.0,
    }.get(var.cadence, 1.0)
    effective_months = max(history_months, int(history_months * cadence_factor))
    from datetime import date as _date, timedelta as _td
    cutoff = _date.today() - _td(days=effective_months * 31)
    hist_rows = (
        await db.execute(
            select(MacroSeriesPoint.observed_at, MacroSeriesPoint.value)
            .where(
                MacroSeriesPoint.variable_id == var.id,
                MacroSeriesPoint.observed_at >= cutoff,
            )
            .order_by(MacroSeriesPoint.observed_at)
        )
    ).all()
    history = [
        SeriesPointOut(date=r.observed_at.isoformat(), value=float(r.value))
        for r in hist_rows
    ]

    # Pull every forecast row for this variable; we'll split them into
    # nowcast (source startswith 'nowcast_') and baseline_forecast (else)
    # below. The most-recent generated_at source pair is preferred when
    # multiple model versions coexist (e.g. arima + sarb_mpc).
    fc_query = (
        select(MacroForecastPoint)
        .where(MacroForecastPoint.variable_id == var.id)
        .order_by(MacroForecastPoint.horizon_month)
    )
    if source:
        fc_query = fc_query.where(
            MacroForecastPoint.source.in_([source, f"nowcast_{source}"])
        )
    fc_rows = (await db.execute(fc_query)).scalars().all()

    # Filter to the freshest source-pair (forecast + matching nowcast)
    # when multiple sources coexist for this macro.
    if fc_rows and not source:
        # Strip 'nowcast_' prefix to find the matching forecast source.
        canonical_sources = {
            p.source[len("nowcast_"):] if p.source.startswith("nowcast_") else p.source
            for p in fc_rows
        }
        # Within each canonical source, latest generated_at wins.
        canon_gen: dict[str, datetime] = {}
        for p in fc_rows:
            canon = (
                p.source[len("nowcast_"):]
                if p.source.startswith("nowcast_") else p.source
            )
            if canon not in canon_gen or p.generated_at > canon_gen[canon]:
                canon_gen[canon] = p.generated_at
        latest_canonical = max(canon_gen, key=canon_gen.get)
        fc_rows = [
            p for p in fc_rows
            if p.source == latest_canonical
            or p.source == f"nowcast_{latest_canonical}"
        ]

    # Split into nowcast and baseline_forecast.
    nowcast_rows = [p for p in fc_rows if p.source.startswith("nowcast_")]
    forecast_rows = [p for p in fc_rows if not p.source.startswith("nowcast_")]

    nowcast = [
        ForecastPointOut(
            horizon_month=p.horizon_month.isoformat(),
            central=float(p.central),
            lo_80=float(p.lo_80),
            hi_80=float(p.hi_80),
        )
        for p in nowcast_rows
    ]
    baseline_forecast = [
        ForecastPointOut(
            horizon_month=p.horizon_month.isoformat(),
            central=float(p.central),
            lo_80=float(p.lo_80),
            hi_80=float(p.hi_80),
        )
        for p in forecast_rows
    ]

    # Source attribution prefers forecast rows over nowcast rows (they
    # share a fitted model and source_ref, so this is just cosmetic).
    attribution_rows = forecast_rows or nowcast_rows
    chosen_source = (
        attribution_rows[0].source[len("nowcast_"):]
        if attribution_rows and attribution_rows[0].source.startswith("nowcast_")
        else (attribution_rows[0].source if attribution_rows else None)
    )
    chosen_ref = attribution_rows[0].source_ref if attribution_rows else None
    chosen_gen_at = attribution_rows[0].generated_at.isoformat() if attribution_rows else None

    # Detect forecast cadence from row spacing — robust to config drift.
    forecast_cadence = "monthly"
    if len(forecast_rows) >= 2:
        gap_d = (forecast_rows[1].horizon_month - forecast_rows[0].horizon_month).days
        if gap_d <= 3:
            forecast_cadence = "daily"
        elif gap_d <= 10:
            forecast_cadence = "weekly"
        elif gap_d <= 45:
            forecast_cadence = "monthly"
        else:
            forecast_cadence = "quarterly"

    # Monthly anchors for shock alignment — 12 first-of-month dates
    # strictly after TODAY (not last_obs). A user-applied shock takes
    # effect from "now"; anchoring at last_obs would propagate the
    # shocked trajectory backwards into the nowcast/history window for
    # stale macros (e.g. SARB Repo, where last_obs is months old) which
    # is conceptually wrong — shocks don't time-travel. The simulator's
    # t=1..12 are months-since-shock-applied; today is when the shock
    # was applied, so today + t months is the correct calendar position.
    from app.services.macro.forecast_service import _monthly_anchors_after
    anchor_dates = _monthly_anchors_after(_date.today(), 12)
    monthly_anchors = [d.isoformat() for d in anchor_dates]

    return MacroForecastOut(
        code=var.code,
        name=var.name,
        unit=var.unit,
        cadence=var.cadence,
        forecast_cadence=forecast_cadence,
        history=history,
        nowcast=nowcast,
        baseline_forecast=baseline_forecast,
        monthly_anchors=monthly_anchors,
        source=chosen_source,
        source_ref=chosen_ref,
        forecast_generated_at=chosen_gen_at,
    )


@macro_router.get("/links", response_model=list[MacroLinkOut])
async def list_macro_links(
    vertical: str | None = Query(None, description="Filter macro→macro edges to those relevant to the vertical's cascade"),
    db: AsyncSession = Depends(get_db),
):
    """Macro→Macro elasticity edges.

    When `vertical` is provided, returns only edges that participate in the
    vertical's cascade story. "Relevant" macros for a vertical = its T1
    shockables (default_t1_codes_json) ∪ the drivers used by its
    macro_micro_links ∪ all transitive targets reachable from those macros
    via the macro DAG. An edge is included iff BOTH endpoints are relevant.
    """
    rows = (await db.execute(select(MacroLink))).scalars().all()

    if vertical:
        vrow = (
            await db.execute(select(Domain).where(Domain.slug == vertical))
        ).scalar_one_or_none()
        if vrow is None:
            rows = []
        else:
            # Relevant macros for this vertical (TIGHT — no transitive walk,
            # to keep SD2.1 visually differentiated when switching verticals):
            #   1) T1 codes from default_t1_codes_json
            #   2) Direct drivers of this vertical's macro→micro edges
            # An edge is included iff BOTH endpoints are in this set. This
            # honestly reveals where the macro DAG is sparse for a vertical
            # (e.g. retail's sarb_repo has no outgoing macro_link yet) and
            # invites future seed work rather than papering over the gap.
            t1_codes: set[str] = set(vrow.default_t1_codes_json or [])

            vertical_micro_ids = (
                await db.execute(
                    select(DomainMicroVariable.id).where(
                        DomainMicroVariable.domain_id == vrow.id
                    )
                )
            ).scalars().all()
            driver_ids: list = []
            if vertical_micro_ids:
                driver_ids = (
                    await db.execute(
                        select(MacroMicroLink.macro_id.distinct()).where(
                            MacroMicroLink.micro_id.in_(vertical_micro_ids)
                        )
                    )
                ).scalars().all()
            driver_codes = set(
                (
                    await db.execute(
                        select(MacroVariable.code).where(
                            MacroVariable.id.in_(driver_ids)
                        )
                    )
                ).scalars().all()
            ) if driver_ids else set()

            relevant_codes: set[str] = t1_codes | driver_codes
            relevant_ids: set = set(
                (
                    await db.execute(
                        select(MacroVariable.id).where(
                            MacroVariable.code.in_(relevant_codes)
                        )
                    )
                ).scalars().all()
            )

            rows = [
                l for l in rows
                if l.driver_id in relevant_ids and l.target_id in relevant_ids
            ]

    macro_ids = {l.driver_id for l in rows} | {l.target_id for l in rows}
    macros = (
        await db.execute(select(MacroVariable).where(MacroVariable.id.in_(macro_ids)))
    ).scalars().all() if macro_ids else []
    by_id = {m.id: m for m in macros}
    return [
        MacroLinkOut(
            driver_code=by_id[l.driver_id].code,
            target_code=by_id[l.target_id].code,
            elasticity_curated=l.elasticity_curated,
            elasticity_fitted=l.elasticity_fitted,
            fit_r2=l.fit_r2,
            fit_sample_n=l.fit_sample_n,
            blend_weight_curated=l.blend_weight_curated,
            lag_months=l.lag_months,
            rationale=l.rationale,
            literature_ref=l.literature_ref,
        )
        for l in rows
    ]


@macro_router.get("/micro-links", response_model=list[MacroMicroLinkOut])
async def list_macro_micro_links(
    vertical: str | None = Query(None, description="Filter edges to a specific vertical's micros"),
    db: AsyncSession = Depends(get_db),
):
    """Macro→Domain-micro elasticity edges with full provenance.

    Powers SD2.2 — Methodology — Macro to Micro Elasticity Matrix on the
    Macro Shock page. Same shape as /macro/links but the target is a domain
    micro-variable (slug + name + business line) rather than another macro.

    When `vertical` is provided, only edges whose target micro belongs to that
    Domain (slug match) are returned. Without vertical, returns all edges.
    """
    target_micro_ids: set | None = None
    if vertical:
        vrow = (
            await db.execute(select(Domain).where(Domain.slug == vertical))
        ).scalar_one_or_none()
        if vrow is not None:
            target_micro_ids = set(
                (
                    await db.execute(
                        select(DomainMicroVariable.id).where(
                            DomainMicroVariable.domain_id == vrow.id
                        )
                    )
                ).scalars().all()
            )
        else:
            target_micro_ids = set()

    all_rows = (await db.execute(select(MacroMicroLink))).scalars().all()
    rows = (
        [l for l in all_rows if l.micro_id in target_micro_ids]
        if target_micro_ids is not None
        else all_rows
    )
    macro_ids = {l.macro_id for l in rows}
    micro_ids = {l.micro_id for l in rows}
    macros = (
        await db.execute(select(MacroVariable).where(MacroVariable.id.in_(macro_ids)))
    ).scalars().all()
    micros = (
        await db.execute(
            select(DomainMicroVariable).where(DomainMicroVariable.id.in_(micro_ids))
        )
    ).scalars().all()
    macro_by_id = {m.id: m for m in macros}
    micro_by_id = {m.id: m for m in micros}
    return [
        MacroMicroLinkOut(
            driver_code=macro_by_id[l.macro_id].code,
            micro_slug=micro_by_id[l.micro_id].slug,
            micro_name=micro_by_id[l.micro_id].name,
            business_line=l.business_line,
            elasticity_curated=l.elasticity_curated,
            elasticity_fitted=l.elasticity_fitted,
            fit_r2=l.fit_r2,
            fit_sample_n=l.fit_sample_n,
            blend_weight_curated=l.blend_weight_curated,
            lag_months=l.lag_months,
            rationale=l.rationale,
            literature_ref=l.literature_ref,
        )
        for l in rows
    ]


# ---------------------------------------------------------------------------
# /insurance endpoints
# ---------------------------------------------------------------------------

@insurance_router.get("/micro-variables", response_model=list[MicroVarOut])
async def list_insurance_micros(
    vertical: str | None = Query(None, description="Override the default 'insurance' domain — pass any Domain.slug"),
    db: AsyncSession = Depends(get_db),
):
    """List a domain's micro variables with baselines + KRI thresholds.

    The endpoint path retains the legacy '/insurance' prefix for backwards
    compatibility, but the underlying query is now vertical-aware. Pass
    ?vertical=retail_banking to load retail micros instead. Without the
    query param, defaults to insurance (existing behaviour).
    """
    domain_slug = vertical or "insurance"
    domain = (
        await db.execute(select(Domain).where(Domain.slug == domain_slug))
    ).scalar_one_or_none()
    if domain is None:
        return []

    micros = (
        await db.execute(
            select(DomainMicroVariable).where(DomainMicroVariable.domain_id == domain.id)
        )
    ).scalars().all()
    micro_ids = [m.id for m in micros]
    if not micro_ids:
        return []

    baselines_rows = (
        await db.execute(
            select(MicroVariableBaseline).where(MicroVariableBaseline.micro_id.in_(micro_ids))
        )
    ).scalars().all()
    baselines = {b.micro_id: b for b in baselines_rows}

    krilist = (
        await db.execute(select(KRIThreshold).where(KRIThreshold.domain_id == domain.id))
    ).scalars().all()
    kris = {k.variable_slug: k for k in krilist}

    from app.services.macro.kri_eval import evaluate_kri_status

    out: list[MicroVarOut] = []
    for m in micros:
        b = baselines.get(m.id)
        k = kris.get(m.slug)
        # KRI fields: prefer KRIThreshold (canonical for insurance) but fall
        # back to baseline.kri_* (used by the Phase 5 retail seeder which
        # populates KRI directly on the baseline rather than a separate row).
        kri_green = (k.green_max if k else None) or (getattr(b, "kri_green_max", None) if b else None)
        kri_amber = (k.amber_max if k else None) or (getattr(b, "kri_amber_max", None) if b else None)
        kri_direction = (k.direction if k else None) or (getattr(b, "kri_direction", None) if b else None)
        status_now = (
            evaluate_kri_status(b.value, kri_green, kri_amber, kri_direction)
            if (b is not None and kri_green is not None and kri_amber is not None and kri_direction is not None)
            else None
        )
        out.append(
            MicroVarOut(
                slug=m.slug,
                name=m.name,
                category=m.category,
                description=m.description,
                baseline_value=b.value if b else None,
                baseline_unit=b.unit if b else None,
                baseline_as_of=b.as_of_date.isoformat() if b else None,
                source_doc=b.source_doc if b else None,
                source_url=b.source_url if b else None,
                source_page=b.source_page if b else None,
                source_type=b.source_type if b else None,
                kri_green_max=kri_green,
                kri_amber_max=kri_amber,
                kri_direction=kri_direction,
                kri_status_now=status_now,
            )
        )
    return out


class MicroSeriesOut(BaseModel):
    """One micro-variable history point with the anchor metadata.

    The macro x micro overlay in SD1 needs both the synthetic micro
    series and a pointer to which macro anchor it rides, so the analyst
    can read the dual-line chart without leaving the panel.
    """
    date: str
    value: float
    anchor_code: str
    anchor_value: float


@insurance_router.get(
    "/micro-variables/{slug}/series",
    response_model=list[MicroSeriesOut],
)
async def get_micro_series(
    slug: str,
    vertical: str | None = Query(None),
    years: int = Query(10, ge=1, le=20),
    db: AsyncSession = Depends(get_db),
):
    """Return the synthetic-anchored history for a micro variable.

    The series is generated on demand from the persisted anchor macro's
    `macro_series_points` rows. Result is deterministic (seed=42) so
    repeated calls yield the same noise pattern.

    Works for both insurance and retail_banking — pass `?vertical=` to
    pick the domain. The micro slug must appear in
    `synthetic_anchored._TARGET_TO_ANCHOR`.
    """
    from datetime import date, timedelta
    from app.services.macro.adapters.base import SeriesPoint
    from app.services.macro.adapters.synthetic_anchored import (
        SyntheticAnchoredAdapter,
        _TARGET_TO_ANCHOR,
    )

    domain_slug = vertical or "insurance"
    domain = (
        await db.execute(select(Domain).where(Domain.slug == domain_slug))
    ).scalar_one_or_none()
    if domain is None:
        raise HTTPException(404, f"Domain not found: {domain_slug}")

    micro = (
        await db.execute(
            select(DomainMicroVariable).where(
                DomainMicroVariable.domain_id == domain.id,
                DomainMicroVariable.slug == slug,
            )
        )
    ).scalar_one_or_none()
    if micro is None:
        raise HTTPException(404, f"Micro variable not found: {slug}")

    meta = _TARGET_TO_ANCHOR.get(slug)
    if meta is None:
        raise HTTPException(
            404,
            f"No synthetic anchor mapping for micro '{slug}'. "
            f"Add an entry to synthetic_anchored._TARGET_TO_ANCHOR.",
        )
    anchor_code = meta["anchor"]

    anchor_var = (
        await db.execute(
            select(MacroVariable).where(MacroVariable.code == anchor_code)
        )
    ).scalar_one_or_none()
    if anchor_var is None:
        # The anchor macro isn't a persisted variable (e.g. NCR-only proxy
        # used by some retail micros). Return empty rather than 500 — the
        # frontend just hides the micro overlay for these.
        return []

    end = date.today()
    start = end - timedelta(days=365 * years)

    rows = (
        await db.execute(
            select(MacroSeriesPoint.observed_at, MacroSeriesPoint.value)
            .where(
                MacroSeriesPoint.variable_id == anchor_var.id,
                MacroSeriesPoint.observed_at >= start,
            )
            .order_by(MacroSeriesPoint.observed_at)
        )
    ).all()
    if not rows:
        return []

    # Decimate to one point per (year, month) so daily-cadence anchors
    # (usd_zar, jse_allshare) collapse to ~120 points instead of 2500 —
    # keeps the SD1 chart responsive and the two lines on a shared x-grid.
    by_month: dict[tuple[int, int], tuple] = {}
    for r in rows:
        by_month[(r.observed_at.year, r.observed_at.month)] = (
            r.observed_at,
            float(r.value),
        )
    anchor_points = [
        SeriesPoint(
            observed_at=obs,
            value=val,
            source_type="db",
            source_doc="",
            source_url="",
        )
        for (obs, val) in sorted(by_month.values(), key=lambda x: x[0])
    ]

    async def _provider(code: str, _s, _e):  # noqa: ARG001
        return anchor_points if code == anchor_code else []

    adapter = SyntheticAnchoredAdapter(anchor_provider=_provider, seed=42)
    synth = await adapter.fetch(slug, start, end)

    # Index synth points by date to pair them with the anchor's raw value
    anchor_by_date = {p.observed_at: p.value for p in anchor_points}
    return [
        MicroSeriesOut(
            date=p.observed_at.isoformat(),
            value=p.value,
            anchor_code=anchor_code,
            anchor_value=anchor_by_date.get(p.observed_at, 0.0),
        )
        for p in synth
    ]


# ---------------------------------------------------------------------------
# /shock endpoints
# ---------------------------------------------------------------------------

@shock_router.get("/scenarios", response_model=list[ShockScenarioOut])
async def list_shock_scenarios(db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(ShockScenario).order_by(ShockScenario.is_template.desc(), ShockScenario.name)
        )
    ).scalars().all()
    return [
        ShockScenarioOut(
            id=r.id,
            name=r.name,
            description=r.description,
            shocks_json=r.shocks_json,
            horizon_months=r.horizon_months,
            is_template=r.is_template,
        )
        for r in rows
    ]


@shock_router.post("/scenarios", response_model=ShockScenarioOut)
async def create_shock_scenario(
    payload: ShockScenarioCreate,
    db: AsyncSession = Depends(get_db),
):
    shocks_dict = {k: v.model_dump(exclude_none=True) for k, v in payload.shocks.items()}
    row = ShockScenario(
        name=payload.name,
        description=payload.description,
        shocks_json=shocks_dict,
        horizon_months=payload.horizon_months,
        is_template=False,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return ShockScenarioOut(
        id=row.id,
        name=row.name,
        description=row.description,
        shocks_json=row.shocks_json,
        horizon_months=row.horizon_months,
        is_template=row.is_template,
    )


class ShockRunRequestExtended(ShockRunRequest):
    generate_narrative: bool = True
    # When true, pre-seed the simulator with a "regime anchor" delta for every
    # MEV: shift its t=0 value to the historical avg of observations whose own
    # quintile matches the current news-severity quintile. User-specified
    # shocks on a given MEV take precedence over the regime pre-shock.
    apply_regime_anchor: bool = False


@shock_router.post("/run", response_model=ShockRunOut)
async def run_shock_endpoint(
    payload: ShockRunRequestExtended,
    db: AsyncSession = Depends(get_db),
):
    """Execute a shock synchronously, persist the run, and (optionally)
    generate an LLM narrative.

    The simulator is fast (<200ms typical) so we run inline. The narrative
    call adds ~2-4s and is wrapped in run_in_threadpool — if it fails (auth,
    quota, etc) we still return the run.
    """
    from fastapi.concurrency import run_in_threadpool

    from app.core.database import SyncSessionLocal
    from app.services.macro.narrator import generate_narrative
    from app.services.macro.simulator import run_shock
    from app.services.macro.severity_regime import (
        compute_severity_regime,
        get_all_anchors,
    )

    shocks_dict = {k: v.model_dump(exclude_none=True) for k, v in payload.shocks.items()}

    if payload.apply_regime_anchor:
        regime = await compute_severity_regime(db)
        if regime is not None:
            anchors = await get_all_anchors(db, regime)
            for a in anchors:
                if a.mev_code in shocks_dict:
                    continue  # user shock wins
                if a.anchored_value is None or a.latest_value in (None, 0):
                    continue
                delta_pct = (a.anchored_value - a.latest_value) / a.latest_value * 100.0
                if abs(delta_pct) < 1e-3:
                    continue
                shocks_dict[a.mev_code] = {"delta_pct": round(delta_pct, 4)}

    def _run() -> dict:
        sdb = SyncSessionLocal()
        try:
            return run_shock(
                sdb,
                shocks=shocks_dict,
                horizon_months=payload.horizon_months,
                domain_slug=payload.domain_slug,
                elasticity_mode=payload.elasticity_mode,
            )
        finally:
            sdb.close()

    result = await run_in_threadpool(_run)

    narrative_dict = None
    if payload.generate_narrative:
        narrative_dict = await run_in_threadpool(generate_narrative, result)

    run = ShockRun(
        scenario_id=payload.scenario_id,
        run_at=datetime.now(timezone.utc),
        horizon_months=payload.horizon_months,
        shocks_json=shocks_dict,
        macro_results_json=result["macro_results"],
        micro_results_json=result["micro_results"],
        kpi_results_json=result.get("kpi_results") or None,
        summary_json=result["summary"],
        narrative=json.dumps(narrative_dict) if narrative_dict else None,
        elasticity_snapshot_json=result.get("elasticity_snapshot"),
        source_type=payload.source_type,
        source_snapshot_json=payload.source_snapshot_json,
    )
    db.add(run)
    await db.commit()
    await db.refresh(run)

    return ShockRunOut(
        id=run.id,
        scenario_id=run.scenario_id,
        run_at=run.run_at.isoformat(),
        horizon_months=run.horizon_months,
        shocks_json=run.shocks_json,
        macro_results_json=run.macro_results_json,
        micro_results_json=run.micro_results_json,
        kpi_results_json=run.kpi_results_json,
        summary_json=run.summary_json,
        narrative=run.narrative,
        source_type=run.source_type,
        source_snapshot_json=run.source_snapshot_json,
    )


# ---------------------------------------------------------------------------
# Run history + comparison + sankey
# ---------------------------------------------------------------------------

class ShockRunSummaryOut(BaseModel):
    id: UUID
    scenario_id: UUID | None
    run_at: str
    horizon_months: int
    shock_count: int
    breach_red: int = 0
    breach_amber: int = 0
    breach_green: int = 0
    headline_motor_combined: float | None = None
    headline_scr: float | None = None


@shock_router.get("/runs", response_model=list[ShockRunSummaryOut])
async def list_shock_runs(
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(ShockRun).order_by(ShockRun.run_at.desc()).limit(limit)
        )
    ).scalars().all()
    out: list[ShockRunSummaryOut] = []
    for r in rows:
        breach = (r.summary_json or {}).get("breach_count", {})
        headlines = (r.summary_json or {}).get("headlines", {})
        out.append(
            ShockRunSummaryOut(
                id=r.id,
                scenario_id=r.scenario_id,
                run_at=r.run_at.isoformat(),
                horizon_months=r.horizon_months,
                shock_count=len(r.shocks_json or {}),
                breach_red=breach.get("red", 0),
                breach_amber=breach.get("amber", 0),
                breach_green=breach.get("green", 0),
                headline_motor_combined=(
                    headlines.get("motor_combined_ratio", {}).get("v")
                    if isinstance(headlines, dict) else None
                ),
                headline_scr=(
                    headlines.get("life_solvency_capital_ratio", {}).get("v")
                    if isinstance(headlines, dict) else None
                ),
            )
        )
    return out


class ShockCompareOut(BaseModel):
    run_a: ShockRunOut
    run_b: ShockRunOut
    micro_diff: dict[str, dict]   # {slug: {a_v, b_v, delta_v, a_kri, b_kri}}
    macro_diff: dict[str, dict]


@shock_router.get("/compare", response_model=ShockCompareOut)
async def compare_shock_runs(
    a: UUID,
    b: UUID,
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(select(ShockRun).where(ShockRun.id.in_([a, b])))
    ).scalars().all()
    by_id = {r.id: r for r in rows}
    if a not in by_id or b not in by_id:
        raise HTTPException(status_code=404, detail="One or both runs not found")
    ra, rb = by_id[a], by_id[b]

    def _last(rows: list[dict]) -> dict:
        return rows[-1] if rows else {}

    micro_diff: dict[str, dict] = {}
    micro_keys = set(ra.micro_results_json) | set(rb.micro_results_json)
    for k in micro_keys:
        a_last = _last(ra.micro_results_json.get(k, []))
        b_last = _last(rb.micro_results_json.get(k, []))
        a_v = a_last.get("v")
        b_v = b_last.get("v")
        micro_diff[k] = {
            "a_v": a_v,
            "b_v": b_v,
            "delta_v": (b_v - a_v) if (a_v is not None and b_v is not None) else None,
            "a_kri": a_last.get("kri_status"),
            "b_kri": b_last.get("kri_status"),
            "category": a_last.get("category") or b_last.get("category"),
        }

    macro_diff: dict[str, dict] = {}
    macro_keys = set(ra.macro_results_json) | set(rb.macro_results_json)
    for k in macro_keys:
        a_last = _last(ra.macro_results_json.get(k, []))
        b_last = _last(rb.macro_results_json.get(k, []))
        macro_diff[k] = {
            "a_v": a_last.get("v"),
            "b_v": b_last.get("v"),
            "a_delta_pct": a_last.get("delta_pct"),
            "b_delta_pct": b_last.get("delta_pct"),
        }

    def _to_out(r: ShockRun) -> ShockRunOut:
        return ShockRunOut(
            id=r.id, scenario_id=r.scenario_id, run_at=r.run_at.isoformat(),
            horizon_months=r.horizon_months, shocks_json=r.shocks_json,
            macro_results_json=r.macro_results_json,
            micro_results_json=r.micro_results_json,
            kpi_results_json=r.kpi_results_json,
            summary_json=r.summary_json, narrative=r.narrative,
            source_type=r.source_type, source_snapshot_json=r.source_snapshot_json,
        )

    return ShockCompareOut(
        run_a=_to_out(ra), run_b=_to_out(rb),
        micro_diff=micro_diff, macro_diff=macro_diff,
    )


class SankeyNode(BaseModel):
    name: str
    tier: int  # 0=shock root, 1=tier1 macro, 2=tier2 macro, 3=insurance micro
    delta_pct: float | None = None
    kri_status: str | None = None


class SankeyLink(BaseModel):
    source: int  # index into nodes
    target: int
    value: float  # absolute magnitude of contribution (% delta)
    elasticity: float
    lag_months: int
    rationale: str | None = None


class SankeyOut(BaseModel):
    nodes: list[SankeyNode]
    links: list[SankeyLink]


@shock_router.get("/runs/{run_id}/sankey", response_model=SankeyOut)
async def get_run_sankey(run_id: UUID, db: AsyncSession = Depends(get_db)):
    """Build the cascade flow visualisation from a real shock-run + the
    real macro/micro link graph stored in DB.
    """
    run = (await db.execute(select(ShockRun).where(ShockRun.id == run_id))).scalar_one_or_none()
    if run is None:
        raise HTTPException(status_code=404, detail="Run not found")

    # Load graph
    macros = (await db.execute(select(MacroVariable))).scalars().all()
    macro_by_code = {m.code: m for m in macros}
    macro_by_id = {m.id: m for m in macros}

    macro_links_rows = (await db.execute(select(MacroLink))).scalars().all()
    micro_links_rows = (await db.execute(select(MacroMicroLink))).scalars().all()

    # Domain micros — load whichever domain(s) actually appear in this
    # run's micro_results_json. Pre-Phase-F we hardcoded `insurance`, which
    # silently broke retail shock-traces (the retail slugs were never added
    # to the node index and the trace endpoint 500'd with "target not found").
    result_slugs = list((run.micro_results_json or {}).keys())
    micros = (await db.execute(
        select(DomainMicroVariable).where(DomainMicroVariable.slug.in_(result_slugs))
    )).scalars().all() if result_slugs else []
    micro_by_id = {m.id: m for m in micros}
    micro_by_slug = {m.slug: m for m in micros}

    # Pull the deltas at horizon for every node
    macro_results = run.macro_results_json or {}
    micro_results = run.micro_results_json or {}

    def _macro_horizon_delta(code: str) -> float:
        rows = macro_results.get(code, [])
        return rows[-1]["delta_pct"] if rows else 0.0

    def _micro_horizon_delta(slug: str) -> float:
        rows = micro_results.get(slug, [])
        return rows[-1]["delta_pct"] if rows else 0.0

    def _micro_horizon_kri(slug: str) -> str | None:
        rows = micro_results.get(slug, [])
        return rows[-1].get("kri_status") if rows else None

    # --- Build nodes ---
    # Order: shocked Tier-1, then Tier-2, then Insurance micros
    nodes: list[SankeyNode] = []
    node_index: dict[str, int] = {}

    def _add_node(name: str, tier: int, delta_pct: float | None = None,
                  kri_status: str | None = None) -> int:
        if name in node_index:
            return node_index[name]
        node_index[name] = len(nodes)
        nodes.append(SankeyNode(
            name=name, tier=tier, delta_pct=delta_pct, kri_status=kri_status
        ))
        return node_index[name]

    # Tier 1 (only those with non-zero delta at any period — keeps diagram clean)
    tier1_codes = [c for c, m in macro_by_code.items() if m.tier == 1]
    for code in tier1_codes:
        d = _macro_horizon_delta(code)
        if abs(d) > 0.01:
            _add_node(code, tier=1, delta_pct=d)

    # Tier 2
    tier2_codes = [c for c, m in macro_by_code.items() if m.tier == 2]
    for code in tier2_codes:
        d = _macro_horizon_delta(code)
        if abs(d) > 0.05:
            _add_node(code, tier=2, delta_pct=d)

    # Insurance micros
    for m in micros:
        d = _micro_horizon_delta(m.slug)
        kri = _micro_horizon_kri(m.slug)
        if abs(d) > 0.05 or kri in {"amber", "red"}:
            _add_node(m.slug, tier=3, delta_pct=d, kri_status=kri)

    # --- Build links — only those whose driver and target are present ---
    links: list[SankeyLink] = []

    for ml in macro_links_rows:
        driver = macro_by_id.get(ml.driver_id)
        target = macro_by_id.get(ml.target_id)
        if not driver or not target:
            continue
        if driver.code not in node_index or target.code not in node_index:
            continue
        elasticity = ml.elasticity_curated if ml.elasticity_fitted is None else (
            ml.blend_weight_curated * ml.elasticity_curated
            + (1 - ml.blend_weight_curated) * ml.elasticity_fitted
        )
        driver_d = _macro_horizon_delta(driver.code)
        # Magnitude of contribution this edge made to the target
        magnitude = abs(driver_d * elasticity)
        if magnitude < 0.01:
            continue
        links.append(SankeyLink(
            source=node_index[driver.code],
            target=node_index[target.code],
            value=round(magnitude, 3),
            elasticity=round(elasticity, 3),
            lag_months=ml.lag_months,
            rationale=ml.rationale,
        ))

    for ml in micro_links_rows:
        macro = macro_by_id.get(ml.macro_id)
        micro = micro_by_id.get(ml.micro_id)
        if not macro or not micro:
            continue
        if macro.code not in node_index or micro.slug not in node_index:
            continue
        elasticity = ml.elasticity_curated if ml.elasticity_fitted is None else (
            ml.blend_weight_curated * ml.elasticity_curated
            + (1 - ml.blend_weight_curated) * ml.elasticity_fitted
        )
        driver_d = _macro_horizon_delta(macro.code)
        magnitude = abs(driver_d * elasticity)
        if magnitude < 0.01:
            continue
        links.append(SankeyLink(
            source=node_index[macro.code],
            target=node_index[micro.slug],
            value=round(magnitude, 3),
            elasticity=round(elasticity, 3),
            lag_months=ml.lag_months,
            rationale=ml.rationale,
        ))

    # Phase F: composite-derivation edges from the (now retired)
    # COMPOSITE_RULES dict have been removed — the 3 retail composites
    # were duplicates of KPIs (loan_loss_ratio, ecl_coverage, rorc) and
    # are no longer in the micro catalogue. Per-product KRIs that compose
    # into a KPI are surfaced via the KPI catalogue's `constituent_kris`
    # field (see /api/v1/retail-kpi/catalogue), not via sankey edges.

    return SankeyOut(nodes=nodes, links=links)


@shock_router.get("/runs/{run_id}/trace", response_model=SankeyOut)
async def get_run_trace(
    run_id: UUID,
    target: str = Query(..., description="node name (macro code or micro slug) to trace"),
    direction: str = Query("upstream", pattern="^(upstream|downstream)$"),
    db: AsyncSession = Depends(get_db),
):
    """Return only the sub-graph that flows INTO (or OUT OF) a specific node.

    Used by the inline trace view in the Impact Analysis panel — much cleaner
    than rendering the full cascade because it's only the relevant chain.
    """
    full = await get_run_sankey(run_id, db)

    target_idx = next((i for i, n in enumerate(full.nodes) if n.name == target), None)
    if target_idx is None:
        raise HTTPException(404, detail=f"Target node not found in run: {target}")

    visited: set[int] = {target_idx}
    queue = [target_idx]
    while queue:
        cur = queue.pop(0)
        for link in full.links:
            if direction == "upstream" and link.target == cur and link.source not in visited:
                visited.add(link.source)
                queue.append(link.source)
            elif direction == "downstream" and link.source == cur and link.target not in visited:
                visited.add(link.target)
                queue.append(link.target)

    old_to_new = {old: new for new, old in enumerate(sorted(visited))}
    new_nodes = [full.nodes[i] for i in sorted(visited)]
    new_links = [
        SankeyLink(
            source=old_to_new[l.source],
            target=old_to_new[l.target],
            value=l.value,
            elasticity=l.elasticity,
            lag_months=l.lag_months,
            rationale=l.rationale,
        )
        for l in full.links
        if l.source in visited and l.target in visited
    ]
    return SankeyOut(nodes=new_nodes, links=new_links)


@shock_router.post("/runs/{run_id}/narrate", response_model=ShockRunOut)
async def narrate_existing_run(run_id: UUID, db: AsyncSession = Depends(get_db)):
    """Generate (or regenerate) the LLM narrative for a previously-run shock."""
    from fastapi.concurrency import run_in_threadpool
    from app.services.macro.narrator import generate_narrative

    run = (await db.execute(select(ShockRun).where(ShockRun.id == run_id))).scalar_one_or_none()
    if run is None:
        raise HTTPException(status_code=404, detail="Run not found")

    payload = {
        "shocks": run.shocks_json,
        "horizon_months": run.horizon_months,
        "macro_results": run.macro_results_json,
        "micro_results": run.micro_results_json,
        "summary": run.summary_json,
    }
    narrative = await run_in_threadpool(generate_narrative, payload)
    if narrative is None:
        raise HTTPException(status_code=502, detail="LLM narrative generation failed")

    run.narrative = json.dumps(narrative)
    await db.commit()
    await db.refresh(run)

    return ShockRunOut(
        id=run.id, scenario_id=run.scenario_id, run_at=run.run_at.isoformat(),
        horizon_months=run.horizon_months, shocks_json=run.shocks_json,
        macro_results_json=run.macro_results_json,
        micro_results_json=run.micro_results_json,
        kpi_results_json=run.kpi_results_json,
        summary_json=run.summary_json, narrative=run.narrative,
        source_type=run.source_type, source_snapshot_json=run.source_snapshot_json,
    )


@shock_router.get("/runs/{run_id}", response_model=ShockRunOut)
async def get_shock_run(run_id: UUID, db: AsyncSession = Depends(get_db)):
    row = (
        await db.execute(select(ShockRun).where(ShockRun.id == run_id))
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="Shock run not found")
    return ShockRunOut(
        id=row.id,
        scenario_id=row.scenario_id,
        run_at=row.run_at.isoformat(),
        horizon_months=row.horizon_months,
        shocks_json=row.shocks_json,
        macro_results_json=row.macro_results_json,
        micro_results_json=row.micro_results_json,
        kpi_results_json=row.kpi_results_json,
        summary_json=row.summary_json,
        narrative=row.narrative,
        source_type=row.source_type,
        source_snapshot_json=row.source_snapshot_json,
    )


# ---------------------------------------------------------------------------
# Severity-regime conditioned MEV anchors
# ---------------------------------------------------------------------------

class SeverityRegimeOut(BaseModel):
    current_bin: int
    trailing_mean_severity: float
    severity_cut_points: list[float]
    n_severity_obs: int
    as_of: str


class MEVAnchorOut(BaseModel):
    mev_code: str
    current_bin: int
    anchored_value: float | None
    latest_value: float | None
    delta_pct: float | None
    n_matched: int


@macro_router.get("/regime", response_model=SeverityRegimeOut)
async def get_severity_regime_endpoint(db: AsyncSession = Depends(get_db)):
    """Current news-severity quintile (1=calm, 5=stressed) derived from the
    trailing-30-day mean of `risk_items.severity` placed into the quintile
    cut-points fitted over the full monthly severity history."""
    from app.services.macro.severity_regime import compute_severity_regime

    regime = await compute_severity_regime(db)
    if regime is None:
        raise HTTPException(404, "No severity history yet — ingest signals first.")
    return SeverityRegimeOut(
        current_bin=regime.current_bin,
        trailing_mean_severity=regime.trailing_mean_severity,
        severity_cut_points=regime.severity_cut_points,
        n_severity_obs=regime.n_severity_obs,
        as_of=regime.as_of.isoformat(),
    )


@macro_router.get("/regime/anchors", response_model=list[MEVAnchorOut])
async def get_regime_anchors_endpoint(db: AsyncSession = Depends(get_db)):
    """Per-MEV regime-anchored baseline: simple avg of historical observations
    whose own quintile equals the current severity quintile. Used as the t=0
    starting point when `POST /shock/run` is called with
    `apply_regime_anchor: true`."""
    from app.services.macro.severity_regime import (
        compute_severity_regime,
        get_all_anchors,
    )

    regime = await compute_severity_regime(db)
    if regime is None:
        raise HTTPException(404, "No severity history yet — ingest signals first.")
    anchors = await get_all_anchors(db, regime)
    out = []
    for a in anchors:
        dpct = None
        if a.anchored_value is not None and a.latest_value not in (None, 0):
            dpct = round((a.anchored_value - a.latest_value) / a.latest_value * 100.0, 3)
        out.append(MEVAnchorOut(
            mev_code=a.mev_code, current_bin=a.current_bin,
            anchored_value=a.anchored_value, latest_value=a.latest_value,
            delta_pct=dpct, n_matched=a.n_matched,
        ))
    return out

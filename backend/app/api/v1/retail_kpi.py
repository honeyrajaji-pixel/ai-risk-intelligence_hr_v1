"""Retail-banking KPI API — catalogue + observations + composite roll-ups.

Endpoints:
    GET  /retail-kpi/catalogue
        List all 15 KPIs grouped by category, with their min/max bands.

    GET  /retail-kpi/{slug}/observations?product=&portfolio2=&customer_type=&since=&until=
        Time-series for one KPI matching the segment filter. Pass no
        segment params for the aggregate series.

    GET  /retail-kpi/{slug}/latest?product=&...
        Most recent observation + band classification (green/amber/red).

    GET  /retail-kpi/{slug}/composite
        Portfolio-weighted aggregate across products. Useful when the
        aggregate series isn't enough and you want product-mix-aware
        roll-up.

    POST /retail-kpi/{slug}/observations
        Ingest a single KPI observation. Used by manual entry / CSV upload.

    GET  /retail-kpi/elasticities/{slug}
        All macro elasticities pointing at this KPI (mirror of macro_kpi_links
        for the dashboard "what drives this KPI" panel).
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timezone
from uuid import UUID, uuid4

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import SyncSessionLocal, get_db
from app.models.macro import MacroVariable
from app.models.retail_kpi import (
    MacroKPILink,
    RetailKPI,
    RetailKPIObservation,
)
from app.services.retail_kpi_composite import (
    composite_across_products,
    fetch_observations,
    latest_value,
)

router = APIRouter()


# ─── Pydantic schemas ────────────────────────────────────────────────


class KPIOut(BaseModel):
    slug: str
    name: str
    category_group: str
    description: str | None
    unit: str
    direction: str
    min_acceptable: float
    max_acceptable: float
    product_applicability: list[str] | None
    display_order: int
    composition_kind: str = "direct_signal"
    constituent_kris: list[dict] = []   # filled by GET /catalogue from domain_micro_variables


class CatalogueOut(BaseModel):
    kpis: list[KPIOut]
    by_category: dict[str, list[str]]


class ObservationIn(BaseModel):
    value: float
    observed_at: date
    segment: dict[str, str] = Field(default_factory=dict)
    source_type: str = "manual"
    source_doc: str | None = None


class ElasticityRow(BaseModel):
    macro_code: str
    macro_name: str
    elasticity_curated: float
    lag_months: int
    rationale: str
    literature_ref: str | None


# ─── Catalogue ──────────────────────────────────────────────────────


@router.get("/catalogue", response_model=CatalogueOut)
async def get_catalogue(db: AsyncSession = Depends(get_db)):
    """All 15 KPIs grouped by category. Cached aggressively client-side.

    Phase F: each KPI now carries `composition_kind` and (for
    `aggregate_of_micros`) a list of its constituent KRI slugs/names
    pulled from `domain_micro_variables.composes_kpi_slug`.
    """
    from app.models.domain import DomainMicroVariable

    rows = (await db.execute(
        select(RetailKPI).order_by(RetailKPI.display_order)
    )).scalars().all()

    # Build a {kpi_slug → [{slug, name, category}]} map from the micros
    # tagged with composes_kpi_slug. One DB hit per call — acceptable for a
    # client-cached catalogue endpoint.
    micros_by_kpi: dict[str, list[dict]] = defaultdict(list)
    micros = (await db.execute(
        select(DomainMicroVariable).where(
            DomainMicroVariable.composes_kpi_slug.is_not(None)
        )
    )).scalars().all()
    for m in micros:
        micros_by_kpi[m.composes_kpi_slug].append({
            "slug": m.slug,
            "name": m.name,
            "category": m.category,
        })

    by_cat: dict[str, list[str]] = defaultdict(list)
    out: list[KPIOut] = []
    for k in rows:
        out.append(KPIOut(
            slug=k.slug,
            name=k.name,
            category_group=k.category_group,
            description=k.description,
            unit=k.unit,
            direction=k.direction,
            min_acceptable=k.min_acceptable,
            max_acceptable=k.max_acceptable,
            product_applicability=k.product_applicability or [],
            display_order=k.display_order,
            composition_kind=k.composition_kind,
            constituent_kris=sorted(
                micros_by_kpi.get(k.slug, []),
                key=lambda d: d["slug"],
            ),
        ))
        by_cat[k.category_group].append(k.slug)
    return CatalogueOut(kpis=out, by_category=dict(by_cat))


# ─── Observations ───────────────────────────────────────────────────


def _segment_from_query(
    product: str | None,
    portfolio: str | None,
    portfolio2: str | None,
    customer_type: str | None,
    mob_bucket: str | None,
    rc_bucket: str | None,
) -> dict[str, str]:
    """Assemble a segment filter dict from query params, dropping nulls."""
    seg: dict[str, str] = {}
    if product:
        seg["product"] = product
    if portfolio:
        seg["portfolio"] = portfolio
    if portfolio2:
        seg["portfolio2"] = portfolio2
    if customer_type:
        seg["customer_type"] = customer_type
    if mob_bucket:
        seg["mob_bucket"] = mob_bucket
    if rc_bucket:
        seg["rc_bucket"] = rc_bucket
    return seg


@router.get("/{kpi_slug}/observations")
async def get_observations(
    kpi_slug: str,
    product: str | None = Query(None),
    portfolio: str | None = Query(None),
    portfolio2: str | None = Query(None),
    customer_type: str | None = Query(None),
    mob_bucket: str | None = Query(None),
    rc_bucket: str | None = Query(None),
    since: date | None = Query(None),
    until: date | None = Query(None),
):
    """Time-series for one KPI matching the segment filter (JSONB containment)."""
    # Service is sync — use a sync session
    with SyncSessionLocal() as db:
        kpi = db.get(RetailKPI, kpi_slug)
        if kpi is None:
            raise HTTPException(404, f"KPI not found: {kpi_slug}")
        seg = _segment_from_query(product, portfolio, portfolio2, customer_type, mob_bucket, rc_bucket)
        obs = fetch_observations(db, kpi_slug=kpi_slug, segment_filter=seg, since=since, until=until)
    return {
        "kpi_slug": kpi_slug,
        "segment_filter": seg,
        "unit": kpi.unit,
        "min_acceptable": kpi.min_acceptable,
        "max_acceptable": kpi.max_acceptable,
        "direction": kpi.direction,
        "observations": obs,
    }


@router.get("/{kpi_slug}/latest")
async def get_latest(
    kpi_slug: str,
    product: str | None = Query(None),
    portfolio: str | None = Query(None),
    portfolio2: str | None = Query(None),
    customer_type: str | None = Query(None),
    mob_bucket: str | None = Query(None),
    rc_bucket: str | None = Query(None),
):
    """Most recent value + traffic-light classification against the band."""
    with SyncSessionLocal() as db:
        seg = _segment_from_query(product, portfolio, portfolio2, customer_type, mob_bucket, rc_bucket)
        out = latest_value(db, kpi_slug=kpi_slug, segment_filter=seg)
        if out is None:
            raise HTTPException(404, f"No observations for {kpi_slug} with segment {seg}")
    return out


@router.get("/{kpi_slug}/composite")
async def get_composite(
    kpi_slug: str,
    products: str | None = Query(None, description="Comma-separated product slugs; defaults to all four"),
):
    """Portfolio-weighted aggregate across products from per-product slices."""
    products_list = [p.strip() for p in products.split(",")] if products else None
    with SyncSessionLocal() as db:
        kpi = db.get(RetailKPI, kpi_slug)
        if kpi is None:
            raise HTTPException(404, f"KPI not found: {kpi_slug}")
        comp = composite_across_products(db, kpi_slug=kpi_slug, products=products_list)
    return {"kpi_slug": kpi_slug, "unit": kpi.unit, "composite": comp}


@router.post("/{kpi_slug}/observations")
async def post_observation(
    kpi_slug: str,
    payload: ObservationIn = Body(...),
    db: AsyncSession = Depends(get_db),
):
    """Ingest a single observation. Idempotent on (kpi_slug, segment, observed_at)
    — re-posting the same triple overwrites the value."""
    kpi = (await db.execute(
        select(RetailKPI).where(RetailKPI.slug == kpi_slug)
    )).scalar_one_or_none()
    if kpi is None:
        raise HTTPException(404, f"KPI not found: {kpi_slug}")

    # Upsert by (kpi_slug, segment_jsonb, observed_at)
    existing = (await db.execute(
        select(RetailKPIObservation).where(
            RetailKPIObservation.kpi_slug == kpi_slug,
            RetailKPIObservation.observed_at == payload.observed_at,
            RetailKPIObservation.segment_jsonb == payload.segment,
        )
    )).scalar_one_or_none()
    if existing is not None:
        existing.value = payload.value
        existing.source_type = payload.source_type
        existing.source_doc = payload.source_doc
    else:
        db.add(RetailKPIObservation(
            id=uuid4(),
            kpi_slug=kpi_slug,
            value=payload.value,
            observed_at=payload.observed_at,
            segment_jsonb=payload.segment,
            source_type=payload.source_type,
            source_doc=payload.source_doc,
            created_at=datetime.now(timezone.utc),
        ))
    await db.commit()
    return {"kpi_slug": kpi_slug, "observed_at": payload.observed_at.isoformat(), "stored": True}


# ─── Elasticities ───────────────────────────────────────────────────


@router.get("/elasticities/{kpi_slug}", response_model=list[ElasticityRow])
async def get_elasticities(
    kpi_slug: str,
    db: AsyncSession = Depends(get_db),
):
    """List the macro drivers and their curated elasticities for one KPI."""
    rows = (await db.execute(
        select(MacroKPILink, MacroVariable)
        .join(MacroVariable, MacroKPILink.macro_id == MacroVariable.id)
        .where(MacroKPILink.kpi_slug == kpi_slug)
        .order_by(MacroKPILink.elasticity_curated.desc())
    )).all()
    return [
        ElasticityRow(
            macro_code=mv.code,
            macro_name=mv.name,
            elasticity_curated=link.elasticity_curated,
            lag_months=link.lag_months,
            rationale=link.rationale,
            literature_ref=link.literature_ref,
        )
        for link, mv in rows
    ]


class KPIElasticityFlat(BaseModel):
    """One row of the full macro→KPI elasticity matrix."""
    macro_code: str
    macro_name: str
    kpi_slug: str
    kpi_name: str
    kpi_category: str
    elasticity_curated: float
    elasticity_fitted: float | None
    fit_r2: float | None
    fit_sample_n: int | None
    blend_weight_curated: float
    lag_months: int
    rationale: str
    literature_ref: str | None


@router.get("/elasticities", response_model=list[KPIElasticityFlat])
async def list_all_elasticities(db: AsyncSession = Depends(get_db)):
    """All 5 macros × 15 KPIs = 75 rows of the macro→KPI matrix.

    Used by the SD2.3 methodology panel on `/scenarios/macro` so the
    analyst can audit every curated coefficient alongside SD2.1 (macro→
    macro) and SD2.2 (macro→micro).
    """
    rows = (await db.execute(
        select(MacroKPILink, MacroVariable, RetailKPI)
        .join(MacroVariable, MacroKPILink.macro_id == MacroVariable.id)
        .join(RetailKPI, MacroKPILink.kpi_slug == RetailKPI.slug)
        .order_by(RetailKPI.display_order, MacroVariable.code)
    )).all()
    return [
        KPIElasticityFlat(
            macro_code=mv.code,
            macro_name=mv.name,
            kpi_slug=kpi.slug,
            kpi_name=kpi.name,
            kpi_category=kpi.category_group,
            elasticity_curated=link.elasticity_curated,
            elasticity_fitted=link.elasticity_fitted,
            fit_r2=link.fit_r2,
            fit_sample_n=link.fit_sample_n,
            blend_weight_curated=link.blend_weight_curated,
            lag_months=link.lag_months,
            rationale=link.rationale,
            literature_ref=link.literature_ref,
        )
        for link, mv, kpi in rows
    ]

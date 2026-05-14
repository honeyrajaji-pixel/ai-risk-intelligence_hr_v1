"""Multi-period macro shock simulator.

Algorithm:
    1. Build the macro DAG from `macro_links` rows; topologically sort.
    2. For each period t in horizon_periods:
        a. Apply user shocks to Tier-1 variables at the right t.
        b. For each macro link (driver -> target) in topo order:
             target.delta_pct[t] += driver.delta_pct[t - lag] * effective_elasticity
        c. For each macro->micro link:
             micro.delta_pct[t] += macro.delta_pct[t - lag] * effective_elasticity
        d. Project absolute micro value: baseline * (1 + delta_pct/100)
        e. Evaluate KRI status using existing thresholds.
    3. Compute headline summary (combined ratios, SCR, etc).
    4. Return structured results for persistence in `shock_runs`.

`effective_elasticity` = w*curated + (1-w)*fitted (or just curated if no fit).

All inputs are real DB values; the only "in-memory" data is the user's
own shock parameters from the request payload.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from typing import Any

import networkx as nx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.composite_kri import CompositeKriRule
from app.models.domain import Domain, DomainMicroVariable
from app.models.macro import (
    MacroLink,
    MacroMicroLink,
    MacroSeriesPoint,
    MacroVariable,
    MicroVariableBaseline,
)
from app.services.macro.kri_eval import evaluate_kri_status, load_thresholds_for_domain

logger = logging.getLogger(__name__)

DEFAULT_PERIODS_MONTHS = [0, 3, 6, 12]


def _effective_elasticity(curated: float, fitted: float | None, weight: float) -> float:
    if fitted is None:
        return curated
    w = max(0.0, min(1.0, weight))
    return w * curated + (1.0 - w) * fitted


# Phase 7 — global elasticity-mode toggle. Overrides the per-edge
# `blend_weight_curated` at run time so the analyst can flip the entire
# cascade to "Curated" (curated only) or "Fitted" (fitted only, fall
# back to curated where fitted is NULL). Default `auto` uses the
# per-edge weight as configured in the seed.
ElasticityMode = str  # "curated" | "fitted" | "auto"


def _resolve_weight(weight: float, mode: ElasticityMode) -> float:
    """Apply the Phase 7 mode override to a per-edge blend weight."""
    if mode == "curated":
        return 1.0
    if mode == "fitted":
        return 0.0
    return weight  # "auto" or anything else — leave alone


def _elasticity_uncertainty(
    fitted: float | None,
    fit_r2: float | None,
    fit_sample_n: int | None,
    fallback_relative: float = 0.30,
) -> float:
    """Estimate 1-sigma standard error of an elasticity coefficient.

    For OLS-fitted links we approximate SE(beta) using the relationship
    SE(beta) ~ |beta| * sqrt((1 - R^2) / (n - 2)) / sqrt(R^2)
    which is a back-of-envelope of the OLS standard error formula when we
    only have R^2 and n stored. For curated-only links we use a flat
    `fallback_relative` * |elasticity| as the prior uncertainty.
    """
    if fitted is None or fit_r2 is None or fit_sample_n is None or fit_sample_n < 4:
        return abs(fitted or 0.0) * fallback_relative if fitted is not None else 0.0

    r2 = max(min(fit_r2, 0.999), 0.001)
    n = max(fit_sample_n, 4)
    ratio = (1.0 - r2) / max(r2 * (n - 2), 1e-6)
    se = abs(fitted) * (ratio ** 0.5)
    # cap at 100% relative uncertainty to avoid pathological bands
    return min(se, abs(fitted))


def _baseline_value(db: Session, var: MacroVariable) -> float | None:
    """Most recent observed value, used as the t=0 starting point."""
    row = db.execute(
        select(MacroSeriesPoint.value)
        .where(MacroSeriesPoint.variable_id == var.id)
        .order_by(MacroSeriesPoint.observed_at.desc())
        .limit(1)
    ).scalar_one_or_none()
    return float(row) if row is not None else None


def build_elasticity_snapshot(
    db: Session,
    shock_decay_per_quarter: float,
    damping_per_period: float,
) -> dict:
    """Capture every coefficient + rule used by the current cascade so a run
    can be reproduced even after `macro_links` rows are mutated or re-seeded."""
    macros = db.execute(select(MacroVariable)).scalars().all()
    code_by_id = {m.id: m.code for m in macros}

    macro_link_rows = db.execute(select(MacroLink)).scalars().all()
    micro_link_rows = db.execute(select(MacroMicroLink)).scalars().all()

    micro_meta_rows = db.execute(select(DomainMicroVariable)).scalars().all()
    slug_by_id = {m.id: m.slug for m in micro_meta_rows}

    return {
        "macro_links": [
            {
                "driver": code_by_id.get(l.driver_id),
                "target": code_by_id.get(l.target_id),
                "elasticity_curated": l.elasticity_curated,
                "elasticity_fitted": l.elasticity_fitted,
                "blend_weight_curated": l.blend_weight_curated,
                "lag_months": l.lag_months,
                "fit_r2": l.fit_r2,
                "fit_sample_n": l.fit_sample_n,
            }
            for l in macro_link_rows
        ],
        "micro_links": [
            {
                "macro": code_by_id.get(l.macro_id),
                "micro": slug_by_id.get(l.micro_id),
                "elasticity_curated": l.elasticity_curated,
                "elasticity_fitted": l.elasticity_fitted,
                "blend_weight_curated": l.blend_weight_curated,
                "lag_months": l.lag_months,
                "fit_r2": l.fit_r2,
                "fit_sample_n": l.fit_sample_n,
            }
            for l in micro_link_rows
        ],
        "composite_rules": [
            {
                "target_id": str(r.target_micro_id),
                "constituent_id": str(r.constituent_micro_id),
                "weight": r.weight,
            }
            for r in db.execute(select(CompositeKriRule)).scalars().all()
        ],
        "shock_decay_per_quarter": shock_decay_per_quarter,
        "damping_per_period": damping_per_period,
    }


def run_shock(
    db: Session,
    shocks: dict[str, dict[str, float]],
    horizon_months: int = 12,
    domain_slug: str = "insurance",
    periods: list[int] | None = None,
    damping_per_period: float = 0.9,
    elasticity_mode: ElasticityMode = "auto",
) -> dict[str, Any]:
    """Run one shock scenario through the cascade and return results.

    `shocks` format:
        {"<macro_code>": {"delta_pct": +35.0}}     # % shock
        {"<macro_code>": {"delta_abs": +1.5}}      # absolute shock (for % units)
    """
    periods = periods or [p for p in DEFAULT_PERIODS_MONTHS if p <= horizon_months]
    if 0 not in periods:
        periods = [0] + periods

    # ----- Load graph -----
    macros = db.execute(select(MacroVariable)).scalars().all()
    macros_by_id = {m.id: m for m in macros}
    macros_by_code = {m.code: m for m in macros}

    macro_links = db.execute(select(MacroLink)).scalars().all()
    # Filter micro_links to the target domain only — loading all domains' links
    # would cause a KeyError when micro_delta is initialised only for this domain.
    # (Fixed after retail domain added; previously only one domain existed.)
    _domain_micro_ids_subq = select(DomainMicroVariable.id).where(
        DomainMicroVariable.domain_id == select(Domain.id).where(
            Domain.slug == domain_slug
        ).scalar_subquery()
    )
    micro_links = db.execute(
        select(MacroMicroLink).where(MacroMicroLink.micro_id.in_(_domain_micro_ids_subq))
    ).scalars().all()

    # Build NX DAG (driver -> target)
    g = nx.DiGraph()
    for m in macros:
        g.add_node(m.id)
    for link in macro_links:
        g.add_edge(link.driver_id, link.target_id, link=link)
    try:
        topo = list(nx.topological_sort(g))
    except nx.NetworkXUnfeasible:
        # Cycle in graph — fall back to insertion order
        logger.warning("macro_graph_has_cycle_falling_back")
        topo = [m.id for m in macros]

    # ----- Domain & baselines -----
    domain = db.execute(
        select(Domain).where(Domain.slug == domain_slug)
    ).scalar_one_or_none()
    if domain is None:
        raise ValueError(f"Domain not found: {domain_slug}")

    micros = db.execute(
        select(DomainMicroVariable).where(DomainMicroVariable.domain_id == domain.id)
    ).scalars().all()
    micro_by_id = {m.id: m for m in micros}

    baselines = db.execute(
        select(MicroVariableBaseline)
    ).scalars().all()
    baseline_by_micro_id = {b.micro_id: b for b in baselines}

    thresholds = load_thresholds_for_domain(db, domain.id)

    # ----- Initialise delta_pct grids (central + ± 1σ) -----
    macro_delta: dict[Any, dict[int, float]] = {
        m.id: {t: 0.0 for t in periods} for m in macros
    }
    macro_var: dict[Any, dict[int, float]] = {  # variance accumulator
        m.id: {t: 0.0 for t in periods} for m in macros
    }
    micro_delta: dict[Any, dict[int, float]] = {
        m.id: {t: 0.0 for t in periods} for m in micros
    }
    micro_var: dict[Any, dict[int, float]] = {
        m.id: {t: 0.0 for t in periods} for m in micros
    }

    # ----- 1. Apply user shocks to Tier-1 variables and persist across periods.
    # Shocks decay slowly over the horizon (geopolitical premia mean-revert).
    SHOCK_DECAY_PER_QUARTER = 0.95  # 5% decay every 3 months
    snapshot = build_elasticity_snapshot(db, SHOCK_DECAY_PER_QUARTER, damping_per_period)
    for code, shock in shocks.items():
        m = macros_by_code.get(code)
        if m is None:
            logger.warning("shock_unknown_var", extra={"code": code})
            continue
        if "delta_pct" in shock:
            initial = float(shock["delta_pct"])
        elif "delta_abs" in shock:
            base = _baseline_value(db, m)
            if base is None or base == 0:
                continue
            initial = (float(shock["delta_abs"]) / base) * 100.0
        else:
            continue
        for t in periods:
            macro_delta[m.id][t] = initial * (SHOCK_DECAY_PER_QUARTER ** (t / 3))

    # ----- 2. Cascade through macro links per period -----
    for t in periods:
        for target_id in topo:
            for driver_id, _, edge_data in g.in_edges(target_id, data=True):
                link: MacroLink = edge_data["link"]
                effective = _effective_elasticity(
                    link.elasticity_curated,
                    link.elasticity_fitted,
                    _resolve_weight(link.blend_weight_curated, elasticity_mode),
                )
                se = _elasticity_uncertainty(
                    link.elasticity_fitted, link.fit_r2, link.fit_sample_n
                )
                lag = link.lag_months or 0
                src_t = max(0, t - lag)
                if src_t not in macro_delta[driver_id]:
                    avail = [p for p in periods if p <= src_t]
                    if not avail:
                        continue
                    src_t = max(avail)
                damp = damping_per_period ** max(0, (t - src_t) // 3)
                driver_d = macro_delta[driver_id][src_t]
                driver_v = macro_var[driver_id][src_t]
                macro_delta[target_id][t] += driver_d * effective * damp
                # Propagate variance: Var(driver*beta) ≈ driver^2 * Var(beta)
                # + beta^2 * Var(driver). Simplified independent assumption.
                macro_var[target_id][t] += (
                    (driver_d * damp) ** 2 * (se ** 2)
                    + (effective * damp) ** 2 * driver_v
                )

    # ----- 3. Cascade macro -> micro per period -----
    for t in periods:
        for link in micro_links:
            effective = _effective_elasticity(
                link.elasticity_curated,
                link.elasticity_fitted,
                _resolve_weight(link.blend_weight_curated, elasticity_mode),
            )
            se = _elasticity_uncertainty(
                link.elasticity_fitted, link.fit_r2, link.fit_sample_n
            )
            lag = link.lag_months or 0
            src_t = max(0, t - lag)
            if src_t not in macro_delta.get(link.macro_id, {}):
                avail = [p for p in periods if p <= src_t]
                if not avail:
                    continue
                src_t = max(avail)
            damp = damping_per_period ** max(0, (t - src_t) // 3)
            driver_d = macro_delta[link.macro_id][src_t]
            driver_v = macro_var[link.macro_id][src_t]
            micro_delta[link.micro_id][t] += driver_d * effective * damp
            micro_var[link.micro_id][t] += (
                (driver_d * damp) ** 2 * (se ** 2)
                + (effective * damp) ** 2 * driver_v
            )

    # ----- 3b. Derive composite micro deltas (and variance) from constituents -----
    micro_by_slug = {m.slug: m for m in micros}
    _apply_composite_derivations(db, micro_delta, micro_var, micro_by_slug, periods)

    # ----- 4. Build macro_results_json -----
    macro_results: dict[str, list[dict[str, Any]]] = {}
    for m in macros:
        base = _baseline_value(db, m) or 0.0
        rows = []
        for t in periods:
            d = macro_delta[m.id][t]
            sd = macro_var[m.id][t] ** 0.5
            d_lo = d - sd
            d_hi = d + sd
            if m.unit not in {"percent"}:
                v = base * (1.0 + d / 100.0)
                v_lo = base * (1.0 + d_lo / 100.0)
                v_hi = base * (1.0 + d_hi / 100.0)
            else:
                v = base + d
                v_lo = base + d_lo
                v_hi = base + d_hi
            rows.append({
                "t": t,
                "v": round(v, 4),
                "v_lo": round(v_lo, 4),
                "v_hi": round(v_hi, 4),
                "delta_pct": round(d, 3),
                "delta_lo": round(d_lo, 3),
                "delta_hi": round(d_hi, 3),
                "baseline": base,
            })
        macro_results[m.code] = rows

    # ----- 5. Build micro_results_json with KRI status + confidence band -----
    micro_results: dict[str, list[dict[str, Any]]] = {}
    for m in micros:
        b = baseline_by_micro_id.get(m.id)
        if b is None:
            continue
        thr = thresholds.get(m.slug)
        rows = []
        for t in periods:
            d = micro_delta[m.id][t]
            sd = micro_var[m.id][t] ** 0.5
            d_lo = d - sd
            d_hi = d + sd
            if b.unit != "percent":
                v = b.value * (1.0 + d / 100.0)
                v_lo = b.value * (1.0 + d_lo / 100.0)
                v_hi = b.value * (1.0 + d_hi / 100.0)
            else:
                v = b.value + d
                v_lo = b.value + d_lo
                v_hi = b.value + d_hi
            kri_status = (
                evaluate_kri_status(v, thr.green_max, thr.amber_max, thr.direction)
                if thr is not None
                else "unknown"
            )
            rows.append(
                {
                    "t": t,
                    "v": round(v, 4),
                    "v_lo": round(v_lo, 4),
                    "v_hi": round(v_hi, 4),
                    "delta_pct": round(d, 3),
                    "delta_lo": round(d_lo, 3),
                    "delta_hi": round(d_hi, 3),
                    "baseline": b.value,
                    "kri_status": kri_status,
                    "category": m.category,
                }
            )
        micro_results[m.slug] = rows

    # ----- 5b. Cascade macro → portfolio KPI (retail catalogue) -----
    # Independent of the micro cascade — KPIs are portfolio-level metrics
    # with their own elasticities in macro_kpi_links. Only meaningful for
    # retail_banking today; other domains get an empty kpi_results blob.
    kpi_results = _compute_kpi_cascade(
        db=db,
        domain_slug=domain_slug,
        macro_delta=macro_delta,
        macro_var=macro_var,
        periods=periods,
        damping_per_period=damping_per_period,
    )

    # ----- 6. Build headline summary at horizon -----
    summary = _build_summary(micro_results, horizon_months)
    if kpi_results:
        summary["kpi_breach_count"] = _kpi_breach_count(kpi_results, horizon_months)

    return {
        "horizon_months": horizon_months,
        "periods": periods,
        "shocks": shocks,
        "macro_results": macro_results,
        "micro_results": micro_results,
        "kpi_results": kpi_results,
        "summary": summary,
        "elasticity_snapshot": snapshot,
    }


# ---------------------------------------------------------------------------
# Portfolio-KPI cascade — parallel pass through macro_kpi_links
# ---------------------------------------------------------------------------

def _compute_kpi_cascade(
    *,
    db: Session,
    domain_slug: str,
    macro_delta: dict[Any, dict[int, float]],
    macro_var: dict[Any, dict[int, float]],
    periods: list[int],
    damping_per_period: float,
) -> dict[str, list[dict[str, Any]]]:
    """Walk macro_kpi_links to produce projected KPI values per horizon.

    For each KPI:
      • For each macro with an elasticity to this KPI:
          delta_kpi(t) += elasticity × macro_delta(t - lag) × damping
      • Convert delta to a projected value using the KPI's mid-band baseline.
      • Classify against the KPI's min_acceptable / max_acceptable band.

    KPIs are persisted only for retail_banking today — insurance has its own
    micro catalogue and doesn't define a parallel KPI set.
    """
    from app.models.retail_kpi import MacroKPILink, RetailKPI

    # Only retail_banking has a KPI catalogue
    if domain_slug != "retail_banking":
        return {}

    kpis = db.execute(select(RetailKPI).order_by(RetailKPI.display_order)).scalars().all()
    if not kpis:
        return {}

    links = db.execute(select(MacroKPILink)).scalars().all()
    if not links:
        return {}

    # Initialise delta + variance grids
    kpi_delta: dict[str, dict[int, float]] = {
        k.slug: {t: 0.0 for t in periods} for k in kpis
    }
    kpi_var: dict[str, dict[int, float]] = {
        k.slug: {t: 0.0 for t in periods} for k in kpis
    }

    # Apply each macro→KPI elasticity over the horizon
    for t in periods:
        for link in links:
            macro_id = link.macro_id
            if macro_id not in macro_delta:
                continue
            effective = _effective_elasticity(
                link.elasticity_curated,
                link.elasticity_fitted,
                _resolve_weight(link.blend_weight_curated, elasticity_mode),
            )
            se = _elasticity_uncertainty(
                link.elasticity_fitted, link.fit_r2, link.fit_sample_n
            )
            lag = link.lag_months or 0
            src_t = max(0, t - lag)
            if src_t not in macro_delta[macro_id]:
                avail = [p for p in periods if p <= src_t]
                if not avail:
                    continue
                src_t = max(avail)
            damp = damping_per_period ** max(0, (t - src_t) // 3)
            driver_d = macro_delta[macro_id][src_t]
            driver_v = macro_var[macro_id][src_t]
            kpi_delta[link.kpi_slug][t] += driver_d * effective * damp
            kpi_var[link.kpi_slug][t] += (
                (driver_d * damp) ** 2 * (se ** 2)
                + (effective * damp) ** 2 * driver_v
            )

    # Build per-KPI projection rows
    out: dict[str, list[dict[str, Any]]] = {}
    for kpi in kpis:
        baseline = (kpi.min_acceptable + kpi.max_acceptable) / 2.0
        rows: list[dict[str, Any]] = []
        for t in periods:
            d = kpi_delta[kpi.slug][t]
            sd = kpi_var[kpi.slug][t] ** 0.5
            d_lo = d - sd
            d_hi = d + sd
            # All KPIs use additive-pp semantics (their unit is percent or
            # count; the elasticities are authored as units-of-KPI per unit-
            # of-macro). For non-percent KPIs (e.g. total_applications which
            # is a count), treat the delta as a % change instead.
            if kpi.unit == "percent":
                v = baseline + d
                v_lo = baseline + d_lo
                v_hi = baseline + d_hi
            else:
                v = baseline * (1.0 + d / 100.0)
                v_lo = baseline * (1.0 + d_lo / 100.0)
                v_hi = baseline * (1.0 + d_hi / 100.0)
            band = _classify_band(v, kpi.min_acceptable, kpi.max_acceptable, kpi.direction)
            rows.append({
                "t": t,
                "v": round(v, 4),
                "v_lo": round(v_lo, 4),
                "v_hi": round(v_hi, 4),
                "delta_pp": round(d, 3),
                "delta_lo": round(d_lo, 3),
                "delta_hi": round(d_hi, 3),
                "baseline": round(baseline, 4),
                "min_acceptable": kpi.min_acceptable,
                "max_acceptable": kpi.max_acceptable,
                "direction": kpi.direction,
                "unit": kpi.unit,
                "band": band,
                "category_group": kpi.category_group,
                "name": kpi.name,
                "composition_kind": getattr(kpi, "composition_kind", "direct_signal"),
            })
        out[kpi.slug] = rows
    return out


def _classify_band(
    value: float,
    min_acceptable: float,
    max_acceptable: float,
    direction: str,
) -> str:
    """Return green/amber/red against a KPI's acceptable band.

    Mirrors kri_eval's logic but uses min_acceptable/max_acceptable
    directly (the rubric mapping into green_max/amber_max happens at seed
    time; here we use the raw catalogue values for clarity).
    """
    if direction == "higher_is_better":
        if value >= max_acceptable:
            return "green"
        if value >= min_acceptable:
            return "amber"
        return "red"
    # lower_is_better (default)
    if value <= min_acceptable:
        return "green"
    if value <= max_acceptable:
        return "amber"
    return "red"


def _kpi_breach_count(
    kpi_results: dict[str, list[dict[str, Any]]],
    horizon_months: int,
) -> dict[str, int]:
    """Tally KPI bands at horizon for the CRO summary card."""
    tally = {"green": 0, "amber": 0, "red": 0}
    for slug, rows in kpi_results.items():
        row = next((r for r in rows if r["t"] == horizon_months), rows[-1] if rows else None)
        if row is None:
            continue
        tally[row["band"]] = tally.get(row["band"], 0) + 1
    return tally


# ---------------------------------------------------------------------------
# Composite KRI derivation
# ---------------------------------------------------------------------------


def _apply_composite_derivations(
    db: Session,
    micro_delta: dict[Any, dict[int, float]],
    micro_var: dict[Any, dict[int, float]],
    micro_by_slug: dict[str, "DomainMicroVariable"],
    periods: list[int],
) -> None:
    """Resolve composite KRIs by querying composite_kri_rules.

    Rules are applied in topological order so composite-on-composite
    definitions (e.g. retail_provision_coverage references
    retail_credit_loss_ratio) resolve correctly.
    """
    rule_rows = db.execute(select(CompositeKriRule)).scalars().all()
    if not rule_rows:
        return

    # Group by target
    micro_by_id = {m.id: m for m in micro_by_slug.values()}
    parts_by_target: dict[Any, list[tuple[Any, float]]] = {}
    for r in rule_rows:
        parts_by_target.setdefault(r.target_micro_id, []).append(
            (r.constituent_micro_id, r.weight)
        )

    # Topological sort over composite targets
    targets = list(parts_by_target.keys())
    sorted_targets: list[Any] = []
    remaining = set(targets)
    target_set = set(targets)
    MAX_PASSES = len(targets) * 2 + 1
    for _ in range(MAX_PASSES):
        progress = False
        for t in list(remaining):
            deps = {
                cid for cid, _ in parts_by_target[t] if cid in target_set
            }
            if not (deps - set(sorted_targets)):
                sorted_targets.append(t)
                remaining.discard(t)
                progress = True
        if not remaining:
            break
        if not progress:
            raise ValueError(
                f"Cyclic composite_kri_rules — cannot resolve {remaining!r}"
            )

    for target_id in sorted_targets:
        target = micro_by_id.get(target_id)
        if target is None:
            continue
        for t in periods:
            total = 0.0
            var_total = 0.0
            for constituent_id, weight in parts_by_target[target_id]:
                part_d = micro_delta.get(constituent_id, {}).get(t, 0.0)
                part_v = micro_var.get(constituent_id, {}).get(t, 0.0)
                total += weight * part_d
                var_total += (weight * weight) * part_v
            micro_delta.setdefault(target_id, {})[t] = total
            micro_var.setdefault(target_id, {})[t] = var_total


def _build_summary(
    micro_results: dict[str, list[dict[str, Any]]],
    horizon_months: int,
) -> dict[str, Any]:
    """Compute CRO headline numbers: worst KRI, motor combined ratio @ horizon,
    SCR @ horizon, total micros breaching."""
    headlines: dict[str, Any] = {}
    breach_count = defaultdict(int)
    # Inner dict is `defaultdict(int)` so unexpected kri_status values
    # (notably "unknown" for retail micros that haven't had KRI thresholds
    # seeded yet) don't blow up the increment with a KeyError.
    by_category: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))

    for slug, rows in micro_results.items():
        # find row at horizon (or latest available)
        row = next((r for r in rows if r["t"] == horizon_months), rows[-1])
        breach_count[row["kri_status"]] += 1
        category = row.get("category") or "uncategorised"
        by_category[category][row["kri_status"]] += 1
        if slug in {
            "motor_combined_ratio",
            "property_combined_ratio",
            "life_solvency_capital_ratio",
            "life_lapse_rate",
            "operating_expense_ratio",
            "investment_portfolio_yield",
        }:
            headlines[slug] = row

    return {
        "headlines": headlines,
        "breach_count": dict(breach_count),
        "by_category": {k: dict(v) for k, v in by_category.items()},
    }

"""Idempotent YAML seed loader for the macro shock simulator.

Reads three YAML files under `backend/data/seeds/`:
    macro_variables.yaml         -> macro_variables
    macro_graph.yaml             -> macro_links + macro_micro_links
    absa_insurance_baselines.yaml-> Domain(insurance), DomainMicroVariable rows,
                                    MicroVariableBaseline rows, KRIThreshold rows

Idempotency:
    - All upserts keyed on natural keys (code, slug, link pairs).
    - Re-running updates curated values + rationale + citations in place.
    - Never deletes — analyst manual edits to fitted/blend fields are preserved.
"""

from __future__ import annotations

import logging
from datetime import datetime
from pathlib import Path
from typing import Any

import yaml
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.domain import Domain, DomainMicroVariable
from app.models.kri_threshold import KRIThreshold
from app.models.macro import (
    MacroLink,
    MacroMicroLink,
    MacroVariable,
    MicroVariableBaseline,
    ShockScenario,
)

logger = logging.getLogger(__name__)

SEEDS_DIR = (Path(__file__).resolve().parents[3] / "data" / "seeds").resolve()


def _load_yaml(name: str) -> dict[str, Any]:
    path = SEEDS_DIR / name
    if not path.exists():
        raise FileNotFoundError(f"Seed file missing: {path}")
    with path.open("r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


# ---------------------------------------------------------------------------
# Macro variables + graph
# ---------------------------------------------------------------------------

def seed_macro_graph(db: Session) -> dict[str, int]:
    """Load macro variables + macro_links + macro_micro_links from YAML."""
    vars_doc = _load_yaml("macro_variables.yaml")
    graph_doc = _load_yaml("macro_graph.yaml")

    counts = {"variables": 0, "macro_links": 0, "micro_links_pending": 0}

    # ---- 1. Variables ----
    code_to_id: dict[str, Any] = {}
    for v in vars_doc.get("variables", []):
        existing = db.execute(
            select(MacroVariable).where(MacroVariable.code == v["code"])
        ).scalar_one_or_none()

        scope = v.get("scope", "local")
        if scope not in ("global", "local"):
            logger.warning("invalid_macro_scope_defaulting_to_local",
                           extra={"code": v["code"], "scope_in_yaml": scope})
            scope = "local"
        if existing:
            existing.name = v["name"]
            existing.tier = v["tier"]
            existing.scope = scope
            existing.unit = v["unit"]
            existing.cadence = v["cadence"]
            existing.source_adapter = v["source_adapter"]
            existing.is_user_shockable = v.get("is_user_shockable", False)
            existing.description = v.get("description")
            code_to_id[v["code"]] = existing.id
        else:
            row = MacroVariable(
                code=v["code"],
                name=v["name"],
                tier=v["tier"],
                scope=scope,
                unit=v["unit"],
                cadence=v["cadence"],
                source_adapter=v["source_adapter"],
                is_user_shockable=v.get("is_user_shockable", False),
                description=v.get("description"),
            )
            db.add(row)
            db.flush()
            code_to_id[v["code"]] = row.id
        counts["variables"] += 1
    db.commit()

    # ---- 2. Macro -> Macro links ----
    for link in graph_doc.get("macro_links", []):
        driver_id = code_to_id.get(link["driver"])
        target_id = code_to_id.get(link["target"])
        if driver_id is None or target_id is None:
            logger.warning("macro_link_unknown_var", extra={"link": link})
            continue

        existing = db.execute(
            select(MacroLink).where(
                MacroLink.driver_id == driver_id,
                MacroLink.target_id == target_id,
            )
        ).scalar_one_or_none()

        if existing:
            existing.elasticity_curated = link["elasticity_curated"]
            existing.lag_months = link.get("lag_months", 0)
            existing.rationale = link["rationale"]
            existing.literature_ref = link.get("literature_ref")
        else:
            db.add(
                MacroLink(
                    driver_id=driver_id,
                    target_id=target_id,
                    elasticity_curated=link["elasticity_curated"],
                    lag_months=link.get("lag_months", 0),
                    blend_weight_curated=1.0,
                    rationale=link["rationale"],
                    literature_ref=link.get("literature_ref"),
                )
            )
        counts["macro_links"] += 1
    db.commit()

    counts["micro_links_pending"] = len(graph_doc.get("micro_links", []))

    # ---- 3. Seed shock-scenario templates ----
    counts["templates"] = _seed_shock_templates(db)
    return counts


# Curated shock-scenario templates the CRO can pick from with one click.
SHOCK_TEMPLATES: list[dict] = [
    {
        "name": "US-Iran war (Strait of Hormuz disruption)",
        "description": (
            "Major Middle East conflict cuts oil supply, geopolitical risk premium spikes, "
            "ZAR weakens with EM risk-off."
        ),
        "shocks_json": {
            "brent_crude": {"delta_pct": 35.0},
            "usd_zar": {"delta_pct": 6.0},
            "gpr_index": {"delta_pct": 80.0},
        },
        "horizon_months": 12,
    },
    {
        "name": "Global recession (2026 downside)",
        "description": (
            "Synchronised global slowdown — commodity prices drop, EM currencies weaken, "
            "rates initially cut, equities drop."
        ),
        "shocks_json": {
            "brent_crude": {"delta_pct": -25.0},
            "usd_zar": {"delta_pct": 8.0},
            "gpr_index": {"delta_pct": 30.0},
        },
        "horizon_months": 12,
    },
    {
        "name": "ZAR crisis (idiosyncratic SA shock)",
        "description": (
            "Domestic event (downgrade, energy crisis, fiscal slip) drives ZAR sharply "
            "weaker without a global commodity move."
        ),
        "shocks_json": {
            "usd_zar": {"delta_pct": 18.0},
        },
        "horizon_months": 12,
    },
    {
        "name": "Oil price collapse",
        "description": "OPEC+ unwind / demand shock collapses Brent.",
        "shocks_json": {
            "brent_crude": {"delta_pct": -40.0},
        },
        "horizon_months": 12,
    },
]


def _seed_shock_templates(db: Session) -> int:
    n = 0
    for tpl in SHOCK_TEMPLATES:
        existing = db.execute(
            select(ShockScenario).where(ShockScenario.name == tpl["name"])
        ).scalar_one_or_none()
        if existing:
            existing.description = tpl["description"]
            existing.shocks_json = tpl["shocks_json"]
            existing.horizon_months = tpl["horizon_months"]
            existing.is_template = True
        else:
            db.add(
                ShockScenario(
                    name=tpl["name"],
                    description=tpl["description"],
                    shocks_json=tpl["shocks_json"],
                    horizon_months=tpl["horizon_months"],
                    is_template=True,
                )
            )
        n += 1
    db.commit()
    return n


# ---------------------------------------------------------------------------
# Insurance domain + baselines + KRI thresholds
# ---------------------------------------------------------------------------

def seed_insurance_baselines(db: Session) -> dict[str, int]:
    """Load Insurance domain, micro-variables, baselines, KRI thresholds."""
    doc = _load_yaml("absa_insurance_baselines.yaml")
    graph_doc = _load_yaml("macro_graph.yaml")

    counts = {"domain": 0, "micros": 0, "baselines": 0, "kris": 0, "macro_micro_links": 0}

    # ---- 1. Domain ----
    domain_meta = doc["domain"]
    domain = db.execute(
        select(Domain).where(Domain.slug == domain_meta["slug"])
    ).scalar_one_or_none()
    if domain is None:
        domain = Domain(
            slug=domain_meta["slug"],
            name=domain_meta["name"],
            description=domain_meta.get("description"),
            is_active=True,
        )
        db.add(domain)
        db.flush()
    else:
        domain.name = domain_meta["name"]
        domain.description = domain_meta.get("description")
    db.commit()
    counts["domain"] = 1

    # ---- 2. Micro-variables + baselines + KRIs ----
    slug_to_micro_id: dict[str, Any] = {}
    for mv in doc.get("micro_variables", []):
        # micro variable
        micro = db.execute(
            select(DomainMicroVariable).where(
                DomainMicroVariable.domain_id == domain.id,
                DomainMicroVariable.slug == mv["slug"],
            )
        ).scalar_one_or_none()
        if micro is None:
            micro = DomainMicroVariable(
                domain_id=domain.id,
                slug=mv["slug"],
                name=mv["name"],
                description=mv.get("description"),
                category=mv.get("category"),
                is_seed=True,
            )
            db.add(micro)
            db.flush()
        else:
            micro.name = mv["name"]
            micro.description = mv.get("description")
            micro.category = mv.get("category")
        slug_to_micro_id[mv["slug"]] = micro.id
        counts["micros"] += 1

        # baseline
        b = mv.get("baseline")
        if b:
            baseline = db.execute(
                select(MicroVariableBaseline).where(
                    MicroVariableBaseline.micro_id == micro.id
                )
            ).scalar_one_or_none()
            as_of = b["as_of_date"]
            if isinstance(as_of, str):
                as_of = datetime.strptime(as_of, "%Y-%m-%d").date()
            payload = dict(
                value=float(b["value"]),
                unit=b["unit"],
                as_of_date=as_of,
                source_type=b["source_type"],
                source_doc=b.get("source_doc"),
                source_url=b.get("source_url"),
                source_page=b.get("source_page"),
                notes=b.get("notes"),
            )
            if baseline is None:
                db.add(MicroVariableBaseline(micro_id=micro.id, **payload))
            else:
                for k, v in payload.items():
                    setattr(baseline, k, v)
            counts["baselines"] += 1

        # KRI threshold
        kri = mv.get("kri_threshold")
        if kri:
            existing_kri = db.execute(
                select(KRIThreshold).where(
                    KRIThreshold.domain_id == domain.id,
                    KRIThreshold.variable_slug == mv["slug"],
                )
            ).scalar_one_or_none()
            payload = dict(
                green_max=float(kri["green_max"]),
                amber_max=float(kri["amber_max"]),
                unit=mv.get("baseline", {}).get("unit", "percent"),
                direction=kri.get("direction", "higher_is_worse"),
            )
            if existing_kri is None:
                db.add(
                    KRIThreshold(
                        domain_id=domain.id,
                        variable_slug=mv["slug"],
                        **payload,
                    )
                )
            else:
                for k, v in payload.items():
                    setattr(existing_kri, k, v)
            counts["kris"] += 1
    db.commit()

    # ---- 3. Macro -> Micro links (need both macro_variables and micros loaded) ----
    macros = {
        m.code: m.id
        for m in db.execute(select(MacroVariable)).scalars().all()
    }
    for link in graph_doc.get("micro_links", []):
        macro_id = macros.get(link["macro"])
        micro_id = slug_to_micro_id.get(link["micro"])
        if macro_id is None or micro_id is None:
            logger.warning(
                "micro_link_unknown_var",
                extra={"macro": link.get("macro"), "micro": link.get("micro")},
            )
            continue

        existing = db.execute(
            select(MacroMicroLink).where(
                MacroMicroLink.macro_id == macro_id,
                MacroMicroLink.micro_id == micro_id,
            )
        ).scalar_one_or_none()

        payload = dict(
            elasticity_curated=float(link["elasticity_curated"]),
            lag_months=link.get("lag_months", 0),
            business_line=link.get("business_line"),
            rationale=link["rationale"],
            literature_ref=link.get("literature_ref"),
        )
        if existing is None:
            db.add(
                MacroMicroLink(
                    macro_id=macro_id,
                    micro_id=micro_id,
                    blend_weight_curated=1.0,
                    **payload,
                )
            )
        else:
            for k, v in payload.items():
                setattr(existing, k, v)
        counts["macro_micro_links"] += 1
    db.commit()

    return counts

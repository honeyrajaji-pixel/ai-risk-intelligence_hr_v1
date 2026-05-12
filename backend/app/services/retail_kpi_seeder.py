"""Idempotent YAML seeder for the retail-banking KPI catalogue.

Loads:
  data/seeds/retail_kpi_catalogue.yaml  → retail_kpis (15 rows) plus
                                          one kri_thresholds row per
                                          KPI (auto-mapped from min/max
                                          according to direction).
  data/seeds/macro_kpi_links.yaml       → macro_kpi_links (~75 rows)

Re-running is safe — upserts are keyed on natural keys (kpi.slug,
(macro_id, kpi_slug), kri (domain_id, variable_slug)). Analyst-tuned
KRI bands ARE overwritten when min/max change in YAML; the assumption
is the catalogue is the source of truth.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from uuid import uuid4

import yaml
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.domain import Domain
from app.models.kri_threshold import KRIThreshold
from app.models.macro import MacroVariable
from app.models.retail_kpi import MacroKPILink, RetailKPI

logger = logging.getLogger(__name__)

SEEDS_DIR = (Path(__file__).resolve().parents[2] / "data" / "seeds").resolve()


def _load_yaml(name: str) -> dict[str, Any]:
    path = SEEDS_DIR / name
    if not path.exists():
        raise FileNotFoundError(f"Seed file missing: {path}")
    with path.open("r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


# ─────────────────────────────────────────────────────────────────────
# KRI band mapping
# ─────────────────────────────────────────────────────────────────────

def _map_to_kri_bands(
    min_acceptable: float,
    max_acceptable: float,
    direction: str,
) -> tuple[float, float]:
    """Map (min, max, direction) → (green_max, amber_max) per the existing
    KRI evaluator semantics.

    See app/services/macro/kri_eval.py:
        higher_is_better: value ≥ green_max → green; ≥ amber_max → amber
        lower_is_better : value ≤ green_max → green; ≤ amber_max → amber

    So:
        higher_is_better → green_max = max, amber_max = min
                           (above max = green, between = amber, below min = red)
        lower_is_better  → green_max = min, amber_max = max
                           (below min = green, between = amber, above max = red)
    """
    if direction == "higher_is_better":
        return max_acceptable, min_acceptable
    # lower_is_better (and the default)
    return min_acceptable, max_acceptable


# ─────────────────────────────────────────────────────────────────────
# Catalogue seeder
# ─────────────────────────────────────────────────────────────────────

def seed_retail_kpis(db: Session) -> dict[str, int]:
    """Upsert the retail_kpis catalogue + matching kri_thresholds rows."""
    doc = _load_yaml("retail_kpi_catalogue.yaml")
    counts = {"kpis": 0, "kri_thresholds": 0}

    # Look up the retail_banking domain once
    retail = db.execute(
        select(Domain).where(Domain.slug == "retail_banking")
    ).scalar_one_or_none()
    if retail is None:
        logger.warning("retail_banking domain not found — KRI thresholds skipped")

    now = datetime.now(timezone.utc)

    for entry in doc.get("kpis", []):
        slug = entry["slug"]
        existing = db.execute(
            select(RetailKPI).where(RetailKPI.slug == slug)
        ).scalar_one_or_none()

        payload = dict(
            name=entry["name"],
            category_group=entry["category_group"],
            description=entry.get("description"),
            unit=entry["unit"],
            direction=entry["direction"],
            min_acceptable=float(entry["min_acceptable"]),
            max_acceptable=float(entry["max_acceptable"]),
            product_applicability=entry.get("product_applicability") or [],
            display_order=int(entry.get("display_order", 100)),
            composition_kind=entry.get("composition_kind", "direct_signal"),
        )
        if existing is None:
            db.add(RetailKPI(slug=slug, **payload))
        else:
            for k, v in payload.items():
                setattr(existing, k, v)
        counts["kpis"] += 1

        # Mirror into kri_thresholds for the retail_banking domain so the
        # alert review queue picks up breaches without extra wiring.
        if retail is not None:
            green_max, amber_max = _map_to_kri_bands(
                float(entry["min_acceptable"]),
                float(entry["max_acceptable"]),
                entry["direction"],
            )
            kri = db.execute(
                select(KRIThreshold).where(
                    KRIThreshold.domain_id == retail.id,
                    KRIThreshold.variable_slug == slug,
                )
            ).scalar_one_or_none()
            kri_payload = dict(
                green_max=green_max,
                amber_max=amber_max,
                unit=entry["unit"],
                direction=entry["direction"],
                last_updated=now,
            )
            if kri is None:
                db.add(KRIThreshold(
                    domain_id=retail.id,
                    variable_slug=slug,
                    current_value=None,
                    **kri_payload,
                ))
            else:
                for k, v in kri_payload.items():
                    setattr(kri, k, v)
            counts["kri_thresholds"] += 1

    db.commit()
    return counts


# ─────────────────────────────────────────────────────────────────────
# Macro→KPI elasticity seeder
# ─────────────────────────────────────────────────────────────────────

def seed_macro_kpi_links(db: Session) -> dict[str, int]:
    """Upsert macro→KPI elasticities by (macro_id, kpi_slug)."""
    doc = _load_yaml("macro_kpi_links.yaml")
    counts = {"links": 0, "skipped_unknown_macro": 0, "skipped_unknown_kpi": 0}

    macro_by_code = {
        m.code: m.id
        for m in db.execute(select(MacroVariable)).scalars().all()
    }
    kpi_slugs = {
        row[0]
        for row in db.execute(select(RetailKPI.slug)).all()
    }

    for entry in doc.get("links", []):
        macro_code = entry["macro"]
        kpi_slug = entry["kpi"]

        macro_id = macro_by_code.get(macro_code)
        if macro_id is None:
            counts["skipped_unknown_macro"] += 1
            logger.warning("macro_kpi_link unknown macro", extra={"macro": macro_code})
            continue
        if kpi_slug not in kpi_slugs:
            counts["skipped_unknown_kpi"] += 1
            logger.warning("macro_kpi_link unknown kpi", extra={"kpi": kpi_slug})
            continue

        existing = db.execute(
            select(MacroKPILink).where(
                MacroKPILink.macro_id == macro_id,
                MacroKPILink.kpi_slug == kpi_slug,
            )
        ).scalar_one_or_none()
        payload = dict(
            elasticity_curated=float(entry["elasticity"]),
            blend_weight_curated=float(entry.get("blend_weight", 1.0)),
            lag_months=int(entry.get("lag_months", 0)),
            rationale=entry["rationale"],
            literature_ref=entry.get("literature_ref"),
        )
        if existing is None:
            db.add(MacroKPILink(
                id=uuid4(),
                macro_id=macro_id,
                kpi_slug=kpi_slug,
                **payload,
            ))
        else:
            for k, v in payload.items():
                setattr(existing, k, v)
        counts["links"] += 1

    db.commit()
    return counts


def seed_all(db: Session) -> dict[str, dict[str, int]]:
    """Seed both YAMLs in dependency order (catalogue first)."""
    return {
        "retail_kpis": seed_retail_kpis(db),
        "macro_kpi_links": seed_macro_kpi_links(db),
    }

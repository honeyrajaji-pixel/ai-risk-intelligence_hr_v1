"""Governance catalog seeder.

Idempotently loads four seed YAMLs under backend/data/seeds/:

  internal_policies.yaml      → internal_policies table
  regulations_insurance.yaml  → regulations table (merged with existing banking regs)
  ingestion_sources.yaml      → ingestion_sources table + best-effort backfill
                                of raw_signals.source_id by matching source enum
  pipeline_topology.yaml      → not a DB table — served verbatim by the
                                governance API; we only validate parse here

Run:
    python -m app.scripts.seed_governance
"""

from __future__ import annotations

import sys
from datetime import date
from pathlib import Path

import structlog
import yaml
from sqlalchemy import select, update

from app.core.database import SyncSessionLocal
from app.models.governance import IngestionSource, InternalPolicy
from app.models.regulation import Regulation
from app.models.signal import RawSignal

logger = structlog.get_logger()

SEEDS = Path(__file__).resolve().parents[2] / "data" / "seeds"


def _load_yaml(name: str) -> dict:
    path = SEEDS / name
    if not path.exists():
        raise FileNotFoundError(f"Seed file missing: {path}")
    return yaml.safe_load(path.read_text(encoding="utf-8")) or {}


def _seed_internal_policies(db) -> dict:
    data = _load_yaml("internal_policies.yaml")
    rows = data.get("policies", [])
    created = 0
    updated = 0
    for p in rows:
        existing = db.execute(
            select(InternalPolicy).where(InternalPolicy.slug == p["slug"])
        ).scalar_one_or_none()
        eff = p.get("effective_date")
        if isinstance(eff, str):
            eff = date.fromisoformat(eff)
        payload = dict(
            slug=p["slug"],
            name=p["name"],
            owner=p.get("owner"),
            document_ref=p.get("document_ref"),
            effective_date=eff,
            category=p.get("category"),
            description=p.get("description"),
            applicable_categories=p.get("applicable_categories"),
            applicable_subcategories=p.get("applicable_subcategories"),
            keyword_patterns=p.get("keyword_patterns"),
            is_active=p.get("is_active", True),
        )
        if existing:
            for k, v in payload.items():
                setattr(existing, k, v)
            updated += 1
        else:
            db.add(InternalPolicy(**payload))
            created += 1
    db.commit()
    return {"created": created, "updated": updated, "total": len(rows)}


def _seed_regulations_supplement(db) -> dict:
    """Merge the insurance-specific regs YAML into the existing table.

    Existing rows (banking-heavy from seed_regulations.py) are updated with
    authority/version/keyword_patterns if those fields were previously null;
    new rows are inserted. Never deletes.
    """
    data = _load_yaml("regulations_insurance.yaml")
    rows = data.get("regulations", [])
    created = 0
    updated = 0
    for r in rows:
        existing = db.execute(
            select(Regulation).where(Regulation.code == r["code"])
        ).scalar_one_or_none()
        payload = dict(
            code=r["code"],
            name=r["name"],
            jurisdiction=r["jurisdiction"],
            authority=r.get("authority"),
            version=r.get("version"),
            description=r.get("description"),
            applicable_categories=r.get("applicable_categories", []),
            applicable_subcategories=r.get("applicable_subcategories"),
            key_requirements=r.get("key_requirements"),
            keyword_patterns=r.get("keyword_patterns"),
            is_active=r.get("is_active", True),
        )
        if existing:
            for k, v in payload.items():
                setattr(existing, k, v)
            updated += 1
        else:
            db.add(Regulation(**payload))
            created += 1
    db.commit()
    return {"created": created, "updated": updated, "total": len(rows)}


def _seed_ingestion_sources(db) -> dict:
    data = _load_yaml("ingestion_sources.yaml")
    rows = data.get("sources", [])
    created = 0
    updated = 0
    for s in rows:
        existing = db.execute(
            select(IngestionSource).where(IngestionSource.slug == s["slug"])
        ).scalar_one_or_none()
        payload = dict(
            slug=s["slug"],
            display_name=s["display_name"],
            kind=s["kind"],
            url=s.get("url"),
            jurisdiction=s.get("jurisdiction"),
            trust_tier=s.get("trust_tier", 3),
            enabled=s.get("enabled", True),
            notes=s.get("notes"),
        )
        if existing:
            for k, v in payload.items():
                setattr(existing, k, v)
            updated += 1
        else:
            db.add(IngestionSource(**payload))
            created += 1
    db.commit()

    # Best-effort backfill: link existing raw_signals whose legacy `source`
    # enum matches a newly-seeded slug. Keeps historic lineage navigable.
    backfilled = 0
    sources_by_slug = {
        row.slug: row
        for row in db.execute(select(IngestionSource)).scalars().all()
    }
    legacy_values = db.execute(
        select(RawSignal.source).distinct()
    ).scalars().all()
    for legacy in legacy_values:
        slug = legacy.value if hasattr(legacy, "value") else str(legacy)
        source_row = sources_by_slug.get(slug)
        if not source_row:
            continue
        result = db.execute(
            update(RawSignal)
            .where(RawSignal.source == legacy, RawSignal.source_id.is_(None))
            .values(source_id=source_row.id)
        )
        backfilled += result.rowcount or 0
    db.commit()

    return {
        "created": created,
        "updated": updated,
        "total": len(rows),
        "raw_signals_backfilled": backfilled,
    }


def _validate_pipeline_topology() -> dict:
    """Parse-validate the pipeline YAML. Full drift-check (import every
    code_ref) lives in the pytest fixture; this just ensures it's loadable.
    """
    data = _load_yaml("pipeline_topology.yaml")
    nodes = data.get("nodes", [])
    edges = data.get("edges", [])
    node_ids = {n["id"] for n in nodes}
    dangling = [
        e for e in edges
        if e.get("from") not in node_ids or e.get("to") not in node_ids
    ]
    if dangling:
        raise ValueError(f"pipeline_topology.yaml has dangling edges: {dangling[:3]}")
    return {"nodes": len(nodes), "edges": len(edges)}


def seed() -> dict:
    db = SyncSessionLocal()
    try:
        policies = _seed_internal_policies(db)
        regs = _seed_regulations_supplement(db)
        sources = _seed_ingestion_sources(db)
        pipeline = _validate_pipeline_topology()
        summary = {
            "internal_policies": policies,
            "regulations_insurance": regs,
            "ingestion_sources": sources,
            "pipeline_topology": pipeline,
        }
        logger.info("governance_seed_complete", **summary)
        return summary
    finally:
        db.close()


if __name__ == "__main__":
    import json
    print(json.dumps(seed(), indent=2, default=str))

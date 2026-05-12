"""Populate retail_banking content from YAML seeds.

Idempotent — re-running upserts every row by natural key (slug for micros,
(driver_code, target_slug) for edges, (target_slug, constituent_slug)
for composite rules).

Usage:
    python -m app.scripts.seed_phase5_retail

Run after `alembic upgrade head` has applied the schema migration.
"""
from __future__ import annotations

import asyncio
from datetime import date, datetime, timezone
from pathlib import Path

import yaml
from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.models import (
    CompositeKriRule,
    Domain,
    DomainMicroVariable,
    KRIThreshold,
    MacroMicroLink,
    MacroVariable,
    MicroVariableBaseline,
    VerticalUserShockable,
)

_SEED_DIR = Path(__file__).parent.parent.parent / "data" / "seeds"


def _load(name: str) -> dict:
    with (_SEED_DIR / name).open() as f:
        return yaml.safe_load(f)


async def _ensure_sarb_repo_alias(db) -> None:
    """Insert sarb_repo macro variable if it doesn't exist.

    sarb_repo is the code used in the retail seeds / migration RETAIL_T1_CODES,
    but the original macro_variables seed only has 'sa_repo_rate'.  We need the
    sarb_repo row so that VerticalUserShockable and MacroMicroLink foreign keys
    resolve correctly.
    """
    existing = (
        await db.execute(select(MacroVariable).where(MacroVariable.code == "sarb_repo"))
    ).scalar_one_or_none()
    if existing is None:
        db.add(
            MacroVariable(
                code="sarb_repo",
                name="SARB Repo Rate",
                tier=1,
                unit="percent",
                cadence="monthly",
                source_adapter="sarb:repo",
                is_user_shockable=True,
                description="SARB repo rate — alias used by retail vertical seeds",
            )
        )
        await db.flush()
        print("  MacroVariable created: sarb_repo")
    else:
        print("  MacroVariable sarb_repo already exists")


async def _ensure_domain(db) -> Domain:
    data = _load("phase5_retail_domain.yaml")["domain"]
    row = (
        await db.execute(select(Domain).where(Domain.slug == data["slug"]))
    ).scalar_one_or_none()
    if row is None:
        row = Domain(
            slug=data["slug"],
            name=data["name"],
            description=data["description"],
            is_active=True,
            is_vertical=data.get("is_vertical", True),
            display_order=data.get("display_order", 20),
            default_t1_codes_json=data.get("default_t1_codes", []),
        )
        db.add(row)
        await db.flush()
        print(f"  Domain created: {row.slug}")
    else:
        # Upsert metadata — IMPORTANT: this fixes the row that pre-existed
        # before the migration with stale display_order=100 and empty codes.
        row.description = data["description"]
        row.is_vertical = data.get("is_vertical", True)
        row.display_order = data.get("display_order", 20)
        row.default_t1_codes_json = data.get("default_t1_codes", [])
        print(f"  Domain updated: {row.slug}")

    # Backfill vertical_user_shockable for retail T1 codes
    for code in data.get("default_t1_codes", []):
        macro = (await db.execute(
            select(MacroVariable).where(MacroVariable.code == code)
        )).scalar_one_or_none()
        if macro is None:
            print(f"    WARN: macro code '{code}' not found, skipping shockable mapping")
            continue
        existing = (await db.execute(
            select(VerticalUserShockable).where(
                VerticalUserShockable.vertical_id == row.id,
                VerticalUserShockable.macro_id == macro.id,
            )
        )).scalar_one_or_none()
        if existing is None:
            db.add(VerticalUserShockable(vertical_id=row.id, macro_id=macro.id))
    await db.flush()
    return row


async def _ensure_micros(db, domain: Domain) -> dict[str, DomainMicroVariable]:
    """Insert/update DomainMicroVariable rows + MicroVariableBaseline + KRIThreshold rows."""
    data = _load("phase5_retail_micros.yaml")
    out: dict[str, DomainMicroVariable] = {}
    now = datetime.now(timezone.utc)

    all_entries = data.get("micros", []) + data.get("composites", [])
    for entry in all_entries:
        existing = (
            await db.execute(
                select(DomainMicroVariable).where(
                    DomainMicroVariable.domain_id == domain.id,
                    DomainMicroVariable.slug == entry["slug"],
                )
            )
        ).scalar_one_or_none()
        if existing is None:
            micro = DomainMicroVariable(
                domain_id=domain.id,
                slug=entry["slug"],
                name=entry["name"],
                description=entry.get("description"),
                category=entry.get("category"),
                is_seed=True,
                composes_kpi_slug=entry.get("composes_kpi_slug"),
            )
            db.add(micro)
            await db.flush()
            print(f"  Micro created: {micro.slug}")
        else:
            existing.name = entry["name"]
            existing.description = entry.get("description")
            existing.category = entry.get("category")
            existing.composes_kpi_slug = entry.get("composes_kpi_slug")
            micro = existing
        out[micro.slug] = micro

        # ── MicroVariableBaseline ────────────────────────────────────────
        # Note: model field is micro_id (not micro_variable_id).
        # MicroVariableBaseline does NOT have kri_green_max/amber_max/direction;
        # those go to KRIThreshold below.
        baseline_value = entry.get("baseline_value")
        if baseline_value is not None:
            baseline = (
                await db.execute(
                    select(MicroVariableBaseline).where(
                        MicroVariableBaseline.micro_id == micro.id
                    )
                )
            ).scalar_one_or_none()
            if baseline is None:
                db.add(
                    MicroVariableBaseline(
                        micro_id=micro.id,
                        value=baseline_value,
                        unit=entry.get("baseline_unit", ""),
                        as_of_date=date.today(),
                        source_doc=entry.get("source_doc"),
                        source_url=entry.get("source_url"),
                        source_type=entry.get("source_type", "synthetic_anchored"),
                    )
                )
            else:
                baseline.value = baseline_value
                baseline.unit = entry.get("baseline_unit", "")
                baseline.as_of_date = date.today()
                baseline.source_doc = entry.get("source_doc")
                baseline.source_url = entry.get("source_url")
                baseline.source_type = entry.get("source_type", "synthetic_anchored")

        # ── KRIThreshold ────────────────────────────────────────────────
        # kri_green_max / kri_amber_max / kri_direction live in kri_thresholds,
        # not in micro_variable_baselines.
        green_max = entry.get("kri_green_max")
        amber_max = entry.get("kri_amber_max")
        if green_max is not None and amber_max is not None:
            kri = (
                await db.execute(
                    select(KRIThreshold).where(
                        KRIThreshold.domain_id == domain.id,
                        KRIThreshold.variable_slug == micro.slug,
                    )
                )
            ).scalar_one_or_none()
            direction = entry.get("kri_direction", "higher_is_worse")
            if kri is None:
                db.add(
                    KRIThreshold(
                        domain_id=domain.id,
                        variable_slug=micro.slug,
                        green_max=green_max,
                        amber_max=amber_max,
                        unit=entry.get("baseline_unit", "percent"),
                        direction=direction,
                        last_updated=now,
                    )
                )
            else:
                kri.green_max = green_max
                kri.amber_max = amber_max
                kri.unit = entry.get("baseline_unit", "percent")
                kri.direction = direction
                kri.last_updated = now

    return out


async def _ensure_composites(db, micros_by_slug: dict[str, DomainMicroVariable]) -> None:
    data = _load("phase5_retail_composites.yaml")
    for rule_def in data.get("composite_rules", []):
        target = micros_by_slug.get(rule_def["target_slug"])
        if target is None:
            print(f"  WARN: target {rule_def['target_slug']} not found, skipping rules")
            continue
        for part in rule_def["parts"]:
            constituent = micros_by_slug.get(part["constituent_slug"])
            if constituent is None:
                print(f"  WARN: constituent {part['constituent_slug']} not found")
                continue
            existing = (
                await db.execute(
                    select(CompositeKriRule).where(
                        CompositeKriRule.target_micro_id == target.id,
                        CompositeKriRule.constituent_micro_id == constituent.id,
                    )
                )
            ).scalar_one_or_none()
            if existing is None:
                db.add(
                    CompositeKriRule(
                        target_micro_id=target.id,
                        constituent_micro_id=constituent.id,
                        weight=part["weight"],
                        rationale=part["rationale"],
                        literature_ref=part.get("literature_ref"),
                    )
                )
            else:
                existing.weight = part["weight"]
                existing.rationale = part["rationale"]
                existing.literature_ref = part.get("literature_ref")
    print(f"  Composite rules upserted")


async def _ensure_edges(db, micros_by_slug: dict[str, DomainMicroVariable]) -> None:
    data = _load("phase5_retail_edges.yaml")
    macros_by_code = {
        m.code: m
        for m in (await db.execute(select(MacroVariable))).scalars().all()
    }
    n_inserted = 0
    n_updated = 0
    for edge in data.get("edges", []):
        driver = macros_by_code.get(edge["driver"])
        target = micros_by_slug.get(edge["target"])
        if driver is None:
            print(f"  WARN: driver {edge['driver']} not found")
            continue
        if target is None:
            print(f"  WARN: target {edge['target']} not found")
            continue
        existing = (
            await db.execute(
                select(MacroMicroLink).where(
                    MacroMicroLink.macro_id == driver.id,
                    MacroMicroLink.micro_id == target.id,
                )
            )
        ).scalar_one_or_none()
        if existing is None:
            db.add(
                MacroMicroLink(
                    macro_id=driver.id,
                    micro_id=target.id,
                    elasticity_curated=edge["curated"],
                    elasticity_fitted=edge.get("fitted"),
                    fit_r2=edge.get("fit_r2"),
                    fit_sample_n=edge.get("fit_sample_n"),
                    blend_weight_curated=edge.get("blend_weight_curated", 1.0),
                    lag_months=edge["lag"],
                    rationale=edge["rationale"],
                    literature_ref=edge.get("literature_ref"),
                    business_line=edge.get("business_line"),
                )
            )
            n_inserted += 1
        else:
            existing.elasticity_curated = edge["curated"]
            existing.elasticity_fitted = edge.get("fitted")
            existing.fit_r2 = edge.get("fit_r2")
            existing.fit_sample_n = edge.get("fit_sample_n")
            existing.lag_months = edge["lag"]
            existing.rationale = edge["rationale"]
            existing.literature_ref = edge.get("literature_ref")
            existing.business_line = edge.get("business_line")
            n_updated += 1
    print(f"  Edges: {n_inserted} inserted, {n_updated} updated")


async def main() -> None:
    async with AsyncSessionLocal() as db:
        await _ensure_sarb_repo_alias(db)
        domain = await _ensure_domain(db)
        micros = await _ensure_micros(db, domain)
        await _ensure_composites(db, micros)
        await _ensure_edges(db, micros)
        await db.commit()
    print("DONE — retail_banking domain seeded")


if __name__ == "__main__":
    asyncio.run(main())

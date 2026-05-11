"""Tests that the simulator's composite-resolution uses the DB
(composite_kri_rules table) rather than the hardcoded dict.
"""
from __future__ import annotations

import pytest
from sqlalchemy import select, delete

from app.core.database import SyncSessionLocal
from app.models import CompositeKriRule, DomainMicroVariable
from app.services.macro.simulator import run_shock


def test_composite_rules_come_from_db_not_hardcoded():
    """If we delete a composite rule from the DB, the simulator must
    stop producing values for that composite."""
    db = SyncSessionLocal()
    try:
        target = db.execute(
            select(DomainMicroVariable).where(
                DomainMicroVariable.slug == "motor_combined_ratio"
            )
        ).scalar_one_or_none()
        if target is None:
            pytest.skip("motor_combined_ratio not seeded — skipping")

        # Snapshot existing rules so we can restore at test end
        existing_rules = db.execute(
            select(CompositeKriRule).where(
                CompositeKriRule.target_micro_id == target.id
            )
        ).scalars().all()
        snapshot = [
            (r.id, r.target_micro_id, r.constituent_micro_id, r.weight,
             r.rationale, r.literature_ref)
            for r in existing_rules
        ]

        # Delete all rules for motor_combined_ratio
        db.execute(
            delete(CompositeKriRule).where(
                CompositeKriRule.target_micro_id == target.id
            )
        )
        db.commit()

        try:
            result = run_shock(
                db,
                shocks={"usd_zar": {"delta_pct": 8.0}},
                horizon_months=12,
            )

            # With no rules in the DB, motor_combined_ratio must have zero delta
            # at every period — confirming the simulator uses DB rules, not the
            # hardcoded dict (which would still produce non-zero values).
            assert "motor_combined_ratio" in result["micro_results"], (
                "motor_combined_ratio missing from micro_results entirely — unexpected"
            )
            for row in result["micro_results"]["motor_combined_ratio"]:
                assert row["delta_pct"] == 0.0, (
                    f"Composite has non-zero delta at t={row['t']} after DB rules "
                    f"deleted — rules NOT coming from DB (delta={row['delta_pct']})"
                )
        finally:
            # Restore the rules so other tests / state stays clean
            for (rule_id, tgt, con, w, rat, lit) in snapshot:
                db.add(CompositeKriRule(
                    id=rule_id,
                    target_micro_id=tgt,
                    constituent_micro_id=con,
                    weight=w,
                    rationale=rat,
                    literature_ref=lit,
                ))
            db.commit()
    finally:
        db.close()

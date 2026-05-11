"""Parity test — the insurance shock simulator must produce bit-identical
results before and after the Phase 5 schema migration.

The baseline pickle is captured by the Pre-3 step of the implementation
plan: 11 macros, 13 micros, with shocks `usd_zar +8%`, `brent_crude +25%`,
horizon_months=12.
"""
from __future__ import annotations

import pickle
from pathlib import Path

import pytest

from app.core.database import SyncSessionLocal
from app.services.macro.simulator import run_shock

PARITY_FIXTURE = (
    Path(__file__).parent.parent / "fixtures" / "parity_baseline.pkl"
)


def test_insurance_shock_parity():
    """Replay the same shocks captured pre-migration; assert outputs match."""
    if not PARITY_FIXTURE.exists():
        pytest.skip(
            "parity_baseline.pkl missing — capture it via Pre-3 of the plan"
        )

    with PARITY_FIXTURE.open("rb") as f:
        baseline = pickle.load(f)

    db = SyncSessionLocal()
    try:
        result = run_shock(
            db,
            shocks={
                "usd_zar": {"delta_pct": 8.0},
                "brent_crude": {"delta_pct": 25.0},
            },
            horizon_months=12,
        )
    finally:
        db.close()

    assert set(result["macro_results"].keys()) == set(
        baseline["macro_results"].keys()
    ), "Macro variable set changed post-migration"

    for code in baseline["macro_results"]:
        before = baseline["macro_results"][code]
        after = result["macro_results"][code]
        assert len(before) == len(after), f"Macro {code} point count drifted"
        for b_pt, a_pt in zip(before, after):
            assert b_pt["t"] == a_pt["t"]
            assert b_pt["baseline"] == pytest.approx(
                a_pt["baseline"], rel=1e-9
            ), f"Macro {code} t={b_pt['t']} baseline drifted"
            assert b_pt["delta_pct"] == pytest.approx(
                a_pt["delta_pct"], rel=1e-9
            ), f"Macro {code} t={b_pt['t']} delta_pct drifted"

    assert set(result["micro_results"].keys()) == set(
        baseline["micro_results"].keys()
    ), "Micro variable set changed post-migration"

    for slug in baseline["micro_results"]:
        before = baseline["micro_results"][slug]
        after = result["micro_results"][slug]
        assert len(before) == len(after)
        for b_pt, a_pt in zip(before, after):
            assert b_pt["delta_pct"] == pytest.approx(
                a_pt["delta_pct"], rel=1e-9
            ), f"Micro {slug} t={b_pt['t']} delta_pct drifted"

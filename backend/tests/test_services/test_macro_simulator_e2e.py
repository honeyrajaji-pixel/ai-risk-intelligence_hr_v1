"""End-to-end verification harness for the Macro Shock Simulator.

These tests run the FULL simulator against the real seeded development DB
(must be running with seed data loaded) and assert:
  1. Structural invariants every correct run must satisfy
  2. Numerical reproducibility — golden values for the US-Iran-war scenario

This is the operational version of §7 ("Worked end-to-end example") in the
methodology document. If the simulator math drifts, these tests fail.

Skip behaviour: tests gracefully skip if the dev DB is unreachable so CI on
machines without local Postgres still runs the unit tests.
"""

from __future__ import annotations

import pytest
from sqlalchemy import select
from sqlalchemy.exc import OperationalError

from app.core.database import SyncSessionLocal
from app.models.macro import MacroVariable
from app.services.macro.simulator import run_shock


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture(scope="module")
def db():
    """Real sync session against the dev DB. Skips if unreachable."""
    try:
        session = SyncSessionLocal()
        # Smoke check: must have macro_variables seeded
        count = session.execute(select(MacroVariable)).scalars().all()
        if len(count) < 5:
            pytest.skip(
                "Dev DB not seeded — run seed_macro_graph_task first "
                f"(found only {len(count)} macro variables)"
            )
        yield session
    except OperationalError as e:
        pytest.skip(f"Dev DB unreachable: {e}")
    finally:
        try:
            session.close()
        except Exception:
            pass


@pytest.fixture(scope="module")
def us_iran_run(db):
    """Run the canonical US-Iran-war scenario once and reuse for all assertions."""
    return run_shock(
        db,
        shocks={
            "brent_crude": {"delta_pct": 35.0},
            "usd_zar": {"delta_pct": 6.0},
            "gpr_index": {"delta_pct": 80.0},
        },
        horizon_months=12,
        domain_slug="insurance",
    )


@pytest.fixture(scope="module")
def zero_shock_run(db):
    """Empty shock should produce zero deltas everywhere — sanity floor."""
    return run_shock(db, shocks={}, horizon_months=12, domain_slug="insurance")


# ---------------------------------------------------------------------------
# Structural invariants
# ---------------------------------------------------------------------------

class TestStructuralInvariants:
    """Properties any correct run must satisfy regardless of the shock."""

    def test_returns_expected_top_level_keys(self, us_iran_run):
        for key in (
            "horizon_months",
            "periods",
            "shocks",
            "macro_results",
            "micro_results",
            "summary",
            "elasticity_snapshot",
        ):
            assert key in us_iran_run, f"missing {key!r} in run output"

    def test_periods_grid_includes_zero_and_horizon(self, us_iran_run):
        assert 0 in us_iran_run["periods"]
        assert us_iran_run["horizon_months"] in us_iran_run["periods"]

    def test_every_macro_has_a_row_per_period(self, us_iran_run):
        periods = us_iran_run["periods"]
        for code, rows in us_iran_run["macro_results"].items():
            assert len(rows) == len(periods), (
                f"{code} has {len(rows)} rows but {len(periods)} periods expected"
            )
            for row in rows:
                # Every row must have central + CI band + delta + baseline
                for k in ("t", "v", "v_lo", "v_hi", "delta_pct", "delta_lo",
                          "delta_hi", "baseline"):
                    assert k in row, f"{code} row missing {k!r}"

    def test_every_micro_has_kri_status(self, us_iran_run):
        for slug, rows in us_iran_run["micro_results"].items():
            for row in rows:
                assert "kri_status" in row
                assert row["kri_status"] in ("green", "amber", "red", "unknown")

    def test_ci_band_brackets_central_value(self, us_iran_run):
        """v_lo ≤ v ≤ v_hi for every projected value (macros and micros)."""
        for source in (us_iran_run["macro_results"], us_iran_run["micro_results"]):
            for key, rows in source.items():
                for row in rows:
                    assert row["v_lo"] <= row["v"] <= row["v_hi"], (
                        f"{key} @ T+{row['t']}: band [{row['v_lo']}, {row['v_hi']}] "
                        f"does not bracket central {row['v']}"
                    )

    def test_breach_counts_sum_to_total_micros(self, us_iran_run):
        breach = us_iran_run["summary"]["breach_count"]
        micro_count = len(us_iran_run["micro_results"])
        total_classified = sum(breach.values())
        assert total_classified == micro_count, (
            f"breach_count totals {total_classified} but {micro_count} micros exist"
        )


# ---------------------------------------------------------------------------
# Zero-shock floor
# ---------------------------------------------------------------------------

class TestZeroShock:
    def test_all_macro_deltas_are_zero(self, zero_shock_run):
        for code, rows in zero_shock_run["macro_results"].items():
            for row in rows:
                assert abs(row["delta_pct"]) < 1e-6, (
                    f"{code} @ T+{row['t']} has nonzero delta {row['delta_pct']} "
                    "from zero shock"
                )

    def test_all_micro_deltas_are_zero(self, zero_shock_run):
        for slug, rows in zero_shock_run["micro_results"].items():
            for row in rows:
                assert abs(row["delta_pct"]) < 1e-6

    def test_no_breaches_from_zero_shock(self, zero_shock_run):
        breach = zero_shock_run["summary"]["breach_count"]
        # Every micro should be at its baseline KRI status — no movement
        # means no NEW breaches. (Some micros may already be amber at baseline,
        # like Motor Combined Ratio at 96.5% which is amber; this is fine.)
        # The check: red count from zero shock should be small (only baselines
        # already in red, of which we have zero today).
        assert breach.get("red", 0) == 0


# ---------------------------------------------------------------------------
# Sign correctness — the directional contract
# ---------------------------------------------------------------------------

class TestSignDirection:
    """For the US-Iran scenario specifically, certain deltas MUST go the right way."""

    def _last_delta(self, run, key: str, source: str = "micro") -> float:
        results = run[f"{source}_results"]
        rows = results.get(key)
        if not rows:
            pytest.skip(f"{key} not in {source}_results — seed data may have changed")
        return rows[-1]["delta_pct"]

    def test_brent_shock_lifts_fuel_pump_price(self, us_iran_run):
        # Brent +35% should increase fuel pump price
        assert self._last_delta(us_iran_run, "sa_fuel_pump_price", "macro") > 0

    def test_zar_shock_lifts_motor_severity(self, us_iran_run):
        # ZAR weakening should raise motor severity (imported parts cost more)
        assert self._last_delta(us_iran_run, "motor_claims_severity") > 0

    def test_zar_and_brent_lift_property_repair_cost(self, us_iran_run):
        # Property repair cost should rise with ZAR + commodity costs
        assert self._last_delta(us_iran_run, "property_repair_cost_index") > 0

    def test_reinsurance_pricing_lift_breaches_or_amber(self, us_iran_run):
        # GPR drives reinsurance pricing → reinsurance pass-through goes up
        delta = self._last_delta(us_iran_run, "reinsurance_cost_passthrough")
        assert delta > 0
        # Should be the worst single-link breach in this scenario
        kri = us_iran_run["micro_results"]["reinsurance_cost_passthrough"][-1]["kri_status"]
        assert kri in ("amber", "red")

    def test_higher_yields_lower_life_liability(self, us_iran_run):
        # SA 10Y bond yield rises (via SARB Taylor-rule reaction);
        # liability values discount higher → fall.
        # NB: in the simulator, life_liability_value is an INDEX (baseline 100),
        # and delta is signed — should be NEGATIVE.
        assert self._last_delta(us_iran_run, "life_liability_value") < 0


# ---------------------------------------------------------------------------
# Snapshot capture (A2 verification)
# ---------------------------------------------------------------------------

class TestElasticitySnapshot:
    def test_snapshot_present(self, us_iran_run):
        assert us_iran_run.get("elasticity_snapshot") is not None

    def test_snapshot_shape(self, us_iran_run):
        snap = us_iran_run["elasticity_snapshot"]
        for key in ("macro_links", "micro_links", "composite_rules",
                    "shock_decay_per_quarter", "damping_per_period"):
            assert key in snap

    def test_snapshot_macro_links_have_lookups(self, us_iran_run):
        snap = us_iran_run["elasticity_snapshot"]
        assert len(snap["macro_links"]) >= 5
        for link in snap["macro_links"]:
            for k in ("driver", "target", "elasticity_curated", "lag_months"):
                assert k in link

    def test_snapshot_includes_composite_rules(self, us_iran_run):
        snap = us_iran_run["elasticity_snapshot"]
        # composite_rules is now a list of {target_id, constituent_id, weight} dicts
        assert isinstance(snap["composite_rules"], list)
        assert len(snap["composite_rules"]) >= 10, (
            f"Expected >=10 composite rules in snapshot, got {len(snap['composite_rules'])}"
        )
        # Each entry must have the expected keys
        for entry in snap["composite_rules"]:
            for k in ("target_id", "constituent_id", "weight"):
                assert k in entry, f"composite_rules entry missing {k!r}: {entry}"


# ---------------------------------------------------------------------------
# Numerical golden values — the "hand-computable" promise from §7 of the doc
# ---------------------------------------------------------------------------

class TestUSIranGoldenValues:
    """Capture today's numeric output for the canonical scenario.

    These values are the output of the simulator with the current seed data
    and code as of the 2026-04-16 commit. They lock the contract: future
    changes to seeds or simulator math that move these numbers must be
    explicitly approved (update both the test and the methodology doc §7).

    Tolerance is 5% relative, generous enough to absorb minor floating-point
    drift but tight enough to catch material regression.
    """

    REL_TOL = 0.05  # 5%

    def _last(self, run, key: str, source: str):
        results = run[f"{source}_results"]
        rows = results.get(key)
        assert rows, f"{key} missing from {source}_results"
        return rows[-1]

    @pytest.mark.parametrize(
        "macro_code,expected_v",
        [
            # Tier 1 user shocks — value at horizon (with decay)
            # baseline × (1 + initial_delta × decay^(t/3))
            # Brent: 95.5 × (1 + 0.35 × 0.95^4) ≈ 95.5 × 1.4024 ≈ 133.93
            ("brent_crude", 133.93),
            # USD/ZAR: 16.33 × (1 + 0.06 × 0.95^4) ≈ 17.77
            ("usd_zar", 17.77),
            # GPR: 119.8 × (1 + 0.80 × 0.95^4) ≈ 197.86
            ("gpr_index", 197.86),
        ],
    )
    def test_macro_horizon_values_match_golden(self, us_iran_run, macro_code, expected_v):
        actual = self._last(us_iran_run, macro_code, "macro")["v"]
        rel_err = abs(actual - expected_v) / abs(expected_v)
        assert rel_err < self.REL_TOL, (
            f"{macro_code} @ T+12: expected ~{expected_v}, got {actual} "
            f"(rel error {rel_err:.2%})"
        )

    @pytest.mark.parametrize(
        "micro_slug,expected_v,expected_kri",
        [
            # Composite KRIs — these are the headline numbers in the CRO panel
            ("motor_combined_ratio", 97.95, "amber"),
            ("property_combined_ratio", 96.41, "amber"),
            ("life_solvency_capital_ratio", 169.05, "amber"),
            # Direct micro impacts
            ("reinsurance_cost_passthrough", 27.37, "red"),
            ("property_repair_cost_index", 112.16, "amber"),
        ],
    )
    def test_insurance_horizon_values_match_golden(
        self, us_iran_run, micro_slug, expected_v, expected_kri
    ):
        row = self._last(us_iran_run, micro_slug, "micro")
        rel_err = abs(row["v"] - expected_v) / abs(expected_v)
        assert rel_err < self.REL_TOL, (
            f"{micro_slug} @ T+12: expected ~{expected_v}, got {row['v']} "
            f"(rel error {rel_err:.2%})"
        )
        assert row["kri_status"] == expected_kri, (
            f"{micro_slug} @ T+12: expected KRI {expected_kri}, got {row['kri_status']}"
        )

    def test_breach_summary_matches_golden(self, us_iran_run):
        breach = us_iran_run["summary"]["breach_count"]
        # Golden as of 2026-04-16: 1 RED, 4 AMBER, 8 GREEN
        assert breach.get("red", 0) == 1
        assert breach.get("amber", 0) == 4
        assert breach.get("green", 0) == 8

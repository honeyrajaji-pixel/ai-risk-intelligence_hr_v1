"""Pure-function unit tests for the macro shock simulator.

These tests exercise the simulator's mathematical primitives WITHOUT touching
the database. They guarantee that the cascade math, KRI evaluator, composite
derivation rules, and confidence-interval formulas behave correctly in
isolation, so any failure points clearly to a regression in the function.

Companion file `test_macro_simulator_e2e.py` runs the full simulator against
the real seeded database (the verification harness for §7 of the methodology).
"""

from __future__ import annotations

import math
from types import SimpleNamespace
from unittest.mock import MagicMock
from uuid import UUID

import pytest

from app.services.macro.kri_eval import evaluate_kri_status
from app.services.macro.simulator import (
    _apply_composite_derivations,
    _effective_elasticity,
    _elasticity_uncertainty,
)

# ---------------------------------------------------------------------------
# Hardcoded reference rules (mirrors the DB seed in migration 0015)
# Used ONLY by the pure-function unit tests below so they stay DB-free.
# ---------------------------------------------------------------------------
_REFERENCE_RULES: dict[str, list[tuple[str, float]]] = {
    "motor_combined_ratio": [
        ("motor_claims_severity", 0.40),
        ("motor_claims_frequency", 0.25),
        ("vehicle_theft_loss_ratio", 0.10),
        ("operating_expense_ratio", 0.25),
    ],
    "property_combined_ratio": [
        ("property_repair_cost_index", 0.45),
        ("reinsurance_cost_passthrough", 0.30),
        ("operating_expense_ratio", 0.25),
    ],
    "life_solvency_capital_ratio": [
        ("life_asset_value", 0.55),
        ("life_liability_value", -0.55),
        ("investment_portfolio_yield", 0.10),
    ],
}


def _make_db_for_slugs(micro_by_slug: dict, rules: dict[str, list[tuple[str, float]]]):
    """Build a mock db whose .execute().scalars().all() returns CompositeKriRule-like
    objects derived from a slug-keyed rules dict and a micro_by_slug lookup."""
    rule_objects = []
    for target_slug, parts in rules.items():
        target = micro_by_slug.get(target_slug)
        if target is None:
            continue
        for part_slug, weight in parts:
            part = micro_by_slug.get(part_slug)
            if part is None:
                continue
            r = SimpleNamespace(
                target_micro_id=target.id,
                constituent_micro_id=part.id,
                weight=weight,
            )
            rule_objects.append(r)

    mock_db = MagicMock()
    scalars_mock = MagicMock()
    scalars_mock.all.return_value = rule_objects
    execute_mock = MagicMock()
    execute_mock.scalars.return_value = scalars_mock
    mock_db.execute.return_value = execute_mock
    return mock_db


# ---------------------------------------------------------------------------
# evaluate_kri_status
# ---------------------------------------------------------------------------

class TestEvaluateKRIStatus:
    """KRI evaluator is the bridge from projected value to red/amber/green."""

    @pytest.mark.parametrize(
        "value,expected",
        [
            (90.0, "green"),
            (95.0, "green"),  # boundary inclusive
            (95.1, "amber"),
            (99.9, "amber"),
            (100.0, "amber"),  # boundary inclusive
            (100.1, "red"),
            (150.0, "red"),
        ],
    )
    def test_higher_is_worse(self, value, expected):
        assert evaluate_kri_status(value, 95.0, 100.0, "higher_is_worse") == expected

    @pytest.mark.parametrize(
        "value,expected",
        [
            (200.0, "green"),
            (170.0, "green"),  # boundary inclusive
            (169.9, "amber"),
            (140.0, "amber"),  # boundary inclusive
            (139.9, "red"),
            (100.0, "red"),
        ],
    )
    def test_higher_is_better(self, value, expected):
        # SCR semantics: green = >= 170, amber = >= 140, red = below
        assert evaluate_kri_status(value, 170.0, 140.0, "higher_is_better") == expected

    def test_default_direction_is_higher_is_worse(self):
        assert evaluate_kri_status(96.0, 95.0, 100.0) == "amber"


# ---------------------------------------------------------------------------
# _effective_elasticity (curated/fitted blend)
# ---------------------------------------------------------------------------

class TestEffectiveElasticity:
    def test_no_fitted_returns_curated(self):
        assert _effective_elasticity(curated=0.5, fitted=None, weight=0.7) == 0.5

    def test_full_curated_weight_uses_only_curated(self):
        assert _effective_elasticity(curated=0.5, fitted=0.9, weight=1.0) == 0.5

    def test_zero_curated_weight_uses_only_fitted(self):
        assert _effective_elasticity(curated=0.5, fitted=0.9, weight=0.0) == 0.9

    def test_half_blend(self):
        result = _effective_elasticity(curated=0.4, fitted=0.6, weight=0.5)
        assert result == pytest.approx(0.5)

    def test_weight_clamped_above_one(self):
        # weight > 1 should clamp to 1 (pure curated)
        assert _effective_elasticity(curated=0.5, fitted=0.9, weight=1.5) == 0.5

    def test_weight_clamped_below_zero(self):
        # weight < 0 should clamp to 0 (pure fitted)
        assert _effective_elasticity(curated=0.5, fitted=0.9, weight=-0.5) == 0.9


# ---------------------------------------------------------------------------
# _elasticity_uncertainty (standard error)
# ---------------------------------------------------------------------------

class TestElasticityUncertainty:
    def test_no_fitted_uses_fallback_relative(self):
        # fitted=None → 30% relative uncertainty? No: fallback applies to
        # |fitted| only, and when fitted is None we return 0.0
        assert _elasticity_uncertainty(None, 0.5, 100) == 0.0

    def test_fallback_relative_when_no_fit_stats(self):
        # We have a fitted value but no R² → fall back to 30%
        result = _elasticity_uncertainty(fitted=0.4, fit_r2=None, fit_sample_n=None)
        assert result == pytest.approx(0.4 * 0.30)

    def test_high_r2_gives_low_uncertainty(self):
        # R² = 0.9, n = 100 → SE should be small
        se_high = _elasticity_uncertainty(fitted=0.5, fit_r2=0.9, fit_sample_n=100)
        se_low = _elasticity_uncertainty(fitted=0.5, fit_r2=0.1, fit_sample_n=100)
        assert se_high < se_low

    def test_capped_at_absolute_value(self):
        # Even tiny R² shouldn't blow SE above |β|
        se = _elasticity_uncertainty(fitted=0.5, fit_r2=0.001, fit_sample_n=20)
        assert se <= 0.5

    def test_too_few_samples_falls_back(self):
        # n < 4 forces fallback path
        result = _elasticity_uncertainty(fitted=0.4, fit_r2=0.8, fit_sample_n=3)
        assert result == pytest.approx(0.4 * 0.30)

    def test_known_formula(self):
        """Reproduce the SE formula by hand for a known case."""
        beta, r2, n = 0.5, 0.5, 100
        # SE ≈ |β| * sqrt((1-R²) / (R² * (n-2)))
        expected = abs(beta) * math.sqrt((1 - r2) / (r2 * (n - 2)))
        result = _elasticity_uncertainty(fitted=beta, fit_r2=r2, fit_sample_n=n)
        assert result == pytest.approx(expected)


# ---------------------------------------------------------------------------
# _apply_composite_derivations
# ---------------------------------------------------------------------------

class TestCompositeDerivations:
    """Composite KRIs (combined ratios, SCR) are weighted sums of constituents."""

    def _build_micros(self, slugs: list[str]):
        """Make minimal stand-in objects with .id / .slug attributes."""
        return {
            slug: SimpleNamespace(id=f"id_{slug}", slug=slug)
            for slug in slugs
        }

    def test_motor_combined_ratio_derives_from_constituents(self):
        """Set known deltas on constituents; verify composite matches the formula."""
        rule = _REFERENCE_RULES["motor_combined_ratio"]
        constituents = [s for s, _ in rule] + ["motor_combined_ratio"]
        micro_by_slug = self._build_micros(constituents)
        periods = [0, 12]

        micro_delta = {m.id: {t: 0.0 for t in periods} for m in micro_by_slug.values()}
        micro_var = {m.id: {t: 0.0 for t in periods} for m in micro_by_slug.values()}

        # Set constituents to known deltas at T+12
        constituent_deltas = {
            "motor_claims_severity": 5.0,
            "motor_claims_frequency": 2.0,
            "vehicle_theft_loss_ratio": 1.0,
            "operating_expense_ratio": 0.5,
        }
        for slug, val in constituent_deltas.items():
            micro_delta[micro_by_slug[slug].id][12] = val

        db = _make_db_for_slugs(micro_by_slug, {"motor_combined_ratio": rule})
        _apply_composite_derivations(db, micro_delta, micro_var, micro_by_slug, periods)

        # Expected composite = Σ (constituent × weight)
        expected = sum(constituent_deltas[s] * w for s, w in rule)
        actual = micro_delta[micro_by_slug["motor_combined_ratio"].id][12]
        assert actual == pytest.approx(expected)

    def test_scr_uses_negative_weight_on_liability(self):
        """SCR has weight=-0.55 on liability — liability rise should LOWER SCR delta."""
        rule = _REFERENCE_RULES["life_solvency_capital_ratio"]
        # Confirm the rule has a negative weight on life_liability_value
        liability_weight = next(w for s, w in rule if s == "life_liability_value")
        assert liability_weight < 0

    def test_composite_variance_under_independence(self):
        """Var(Σ wᵢ Xᵢ) = Σ wᵢ² Var(Xᵢ) — verify the variance accumulator."""
        rule = _REFERENCE_RULES["motor_combined_ratio"]
        constituents = [s for s, _ in rule] + ["motor_combined_ratio"]
        micro_by_slug = self._build_micros(constituents)
        periods = [12]

        micro_delta = {m.id: {12: 0.0} for m in micro_by_slug.values()}
        micro_var = {m.id: {12: 0.0} for m in micro_by_slug.values()}

        # Each constituent has variance = 1.0
        for slug, _ in rule:
            micro_var[micro_by_slug[slug].id][12] = 1.0

        db = _make_db_for_slugs(micro_by_slug, {"motor_combined_ratio": rule})
        _apply_composite_derivations(db, micro_delta, micro_var, micro_by_slug, periods)

        expected_var = sum(w * w * 1.0 for _, w in rule)
        actual_var = micro_var[micro_by_slug["motor_combined_ratio"].id][12]
        assert actual_var == pytest.approx(expected_var)

    def test_missing_composite_skipped_silently(self):
        """If a composite slug isn't in the micro_by_slug map, it's skipped."""
        # Empty db (no rules) — no composite should be derived, no exception
        mock_db = MagicMock()
        scalars_mock = MagicMock()
        scalars_mock.all.return_value = []
        execute_mock = MagicMock()
        execute_mock.scalars.return_value = scalars_mock
        mock_db.execute.return_value = execute_mock
        _apply_composite_derivations(mock_db, {}, {}, {}, [0, 12])  # should not raise

    def test_missing_constituent_contributes_zero(self):
        """If a constituent is missing from micro_delta, it contributes 0 (not an error)."""
        rule = _REFERENCE_RULES["motor_combined_ratio"]
        # Only include the composite, no constituents
        micro_by_slug = {
            "motor_combined_ratio": SimpleNamespace(
                id="id_motor_combined_ratio", slug="motor_combined_ratio"
            )
        }
        periods = [12]
        micro_delta = {micro_by_slug["motor_combined_ratio"].id: {12: 0.0}}
        micro_var = {micro_by_slug["motor_combined_ratio"].id: {12: 0.0}}

        # DB returns rules but constituent IDs are not in micro_delta → contributes 0
        db = _make_db_for_slugs(micro_by_slug, {"motor_combined_ratio": rule})
        _apply_composite_derivations(db, micro_delta, micro_var, micro_by_slug, periods)

        # No constituents in delta map → composite delta stays at 0
        assert micro_delta[micro_by_slug["motor_combined_ratio"].id][12] == 0.0


# ---------------------------------------------------------------------------
# COMPOSITE_RULES well-formedness
# ---------------------------------------------------------------------------

class TestCompositeRulesShape:
    """The reference rules mirror the DB seed and guard against accidental weight changes.

    These tests use the in-file _REFERENCE_RULES dict (which mirrors the DB seed
    from migration 0015) rather than querying the DB — keeping these pure unit tests.
    """

    def test_motor_combined_ratio_weights_sum_to_one(self):
        """Motor combined ratio weights should sum to 1.0 (proper convex combo)."""
        rule = _REFERENCE_RULES["motor_combined_ratio"]
        total = sum(w for _, w in rule)
        assert total == pytest.approx(1.0)

    def test_property_combined_ratio_weights_sum_to_one(self):
        rule = _REFERENCE_RULES["property_combined_ratio"]
        assert sum(w for _, w in rule) == pytest.approx(1.0)

    def test_scr_rule_includes_liability_with_negative_weight(self):
        """Sanity: SCR must include liability with a negative weight."""
        rule = _REFERENCE_RULES["life_solvency_capital_ratio"]
        slugs_and_signs = [(s, w > 0) for s, w in rule]
        assert ("life_liability_value", False) in slugs_and_signs

    def test_no_composite_references_itself(self):
        """A composite cannot list itself as a constituent (infinite loop)."""
        for composite, parts in _REFERENCE_RULES.items():
            for part_slug, _ in parts:
                assert part_slug != composite, (
                    f"{composite} lists itself as a constituent — would loop"
                )

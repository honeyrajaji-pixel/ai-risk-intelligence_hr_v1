"""SyntheticAnchoredAdapter — algorithm v1 (see spec §5.3).

For a retail KRI without a public time-series, scale an anchor series to
the target's baseline and add calibrated noise. Every emitted point carries
source_type="synthetic_anchored" plus the anchor code so the UI can show
which real series the synthetic one rides.
"""
from __future__ import annotations

import random
import statistics
from datetime import date
from typing import Mapping

from app.services.macro.adapters.base import HistoricalAdapter, SeriesPoint

# Per-target anchor mapping (kept in code rather than YAML so the algorithm
# version + anchor choice ship together as a logical unit).
_TARGET_TO_ANCHOR: Mapping[str, dict] = {
    # ---- Retail-banking micros ----
    "mortgage_npl_ratio":         {"anchor": "ncr_consumer_credit_health",  "baseline": 3.8,  "scale": 1.0},
    "mortgage_arrears_90d":       {"anchor": "ncr_consumer_credit_health",  "baseline": 2.1,  "scale": 1.0},
    "mortgage_ltv_migration":     {"anchor": "sa_house_price_index",        "baseline": 8.5,  "scale": -1.0},
    "mortgage_ecl_coverage":      {"anchor": "ncr_consumer_credit_health",  "baseline": 1.4,  "scale": 1.0},
    "vehicle_npl_ratio":          {"anchor": "ncr_consumer_credit_health",  "baseline": 4.5,  "scale": 1.0},
    "vehicle_arrears_30d":        {"anchor": "sa_unemployment",             "baseline": 5.2,  "scale": 1.0},
    "vehicle_write_off_ratio":    {"anchor": "sa_unemployment",             "baseline": 0.9,  "scale": 1.0},
    "unsecured_npl_ratio":        {"anchor": "ncr_unsecured_book_size",     "baseline": 9.5,  "scale": 1.0},
    "unsecured_dsti":             {"anchor": "sa_cpi_yoy",                  "baseline": 67.0, "scale": 1.0},
    "unsecured_balance_growth":   {"anchor": "ncr_unsecured_book_size",     "baseline": 8.0,  "scale": 1.0},
    "card_npl_ratio":             {"anchor": "ncr_consumer_credit_health",  "baseline": 6.8,  "scale": 1.0},
    "card_revolver_rate":         {"anchor": "sa_repo_rate",                "baseline": 42.0, "scale": 1.0},
    "card_spend_velocity":        {"anchor": "sa_cpi_yoy",                  "baseline": 6.0,  "scale": -1.0},
    # House Price Index itself — anchored to a long-run trend; the
    # FNB/ABSA HPI license substitutes this when procured.
    "sa_house_price_index":       {"anchor": "sa_cpi_yoy",                  "baseline": 100.0, "scale": 0.6},

    # ---- Insurance micros ----
    # Each insurance micro is anchored to its dominant macro driver from the
    # macro_micro_links table. Scale captures direction: +1 = co-moves with
    # anchor, -1 = inverse. Baselines mirror MicroVariableBaseline.value.
    "motor_claims_severity":      {"anchor": "sa_cpi_yoy",                  "baseline": 38500.0, "scale": 1.0},
    "motor_claims_frequency":     {"anchor": "sa_unemployment",             "baseline": 13.2,    "scale": 1.0},
    "vehicle_theft_loss_ratio":   {"anchor": "sa_unemployment",             "baseline": 6.8,     "scale": 1.0},
    "motor_combined_ratio":       {"anchor": "sa_cpi_yoy",                  "baseline": 96.5,    "scale": 1.0},
    "property_repair_cost_index": {"anchor": "sa_cpi_yoy",                  "baseline": 108.5,   "scale": 1.0},
    "property_combined_ratio":    {"anchor": "sa_cpi_yoy",                  "baseline": 92.0,    "scale": 1.0},
    "reinsurance_cost_passthrough":{"anchor": "usd_zar",                    "baseline": 18.5,    "scale": 1.0},
    "life_liability_value":       {"anchor": "sa_10y_bond_yield",           "baseline": 100.0,   "scale": -1.0},
    "life_asset_value":           {"anchor": "jse_allshare",                "baseline": 100.0,   "scale": 1.0},
    "life_solvency_capital_ratio":{"anchor": "sa_10y_bond_yield",           "baseline": 165.0,   "scale": 1.0},
    "life_lapse_rate":            {"anchor": "sa_unemployment",             "baseline": 9.5,     "scale": 1.0},
    "investment_portfolio_yield": {"anchor": "sa_repo_rate",                "baseline": 8.4,     "scale": 1.0},
    "operating_expense_ratio":    {"anchor": "sa_cpi_yoy",                  "baseline": 28.0,    "scale": 1.0},
}

_ALGO_VERSION = "v1"
_NOISE_FACTOR = 0.4


class SyntheticAnchoredAdapter(HistoricalAdapter):
    """Produces synthetic_anchored series for retail KRIs.

    Requires an anchor_provider that returns the anchor's monthly history.
    Pass a callable that takes (anchor_code, start, end) → list[SeriesPoint].
    """

    source_type = "synthetic_anchored"
    cadence = "monthly"

    def __init__(self, anchor_provider, seed: int | None = 42):
        self._anchor_provider = anchor_provider
        self._rng = random.Random(seed)

    async def fetch(
        self,
        variable_code: str,
        start_date: date,
        end_date: date,
    ) -> list[SeriesPoint]:
        meta = _TARGET_TO_ANCHOR.get(variable_code)
        if meta is None:
            return []
        anchor_code = meta["anchor"]
        baseline = float(meta["baseline"])
        scale = float(meta["scale"])

        anchor_points: list[SeriesPoint] = await self._anchor_provider(
            anchor_code, start_date, end_date
        )
        if not anchor_points:
            return []

        # Use the most recent anchor value as the anchor's "now"
        anchor_now = anchor_points[-1].value
        if anchor_now == 0:
            return []

        # Calibrate monthly stdev for noise
        values = [p.value for p in anchor_points]
        if len(values) >= 2:
            diffs = [
                (values[i] - values[i - 1]) / max(abs(values[i - 1]), 1e-9)
                for i in range(1, len(values))
            ]
            sigma = statistics.pstdev(diffs)
        else:
            sigma = 0.0

        out: list[SeriesPoint] = []
        for ap in anchor_points:
            # Scaled anchor-relative value
            relative = (ap.value / anchor_now) ** scale if scale != 1.0 else (ap.value / anchor_now)
            v = baseline * relative
            # Calibrated noise — symmetric, multiplicative
            noise = self._rng.gauss(0.0, sigma * _NOISE_FACTOR)
            v = v * (1.0 + noise)
            out.append(
                SeriesPoint(
                    observed_at=ap.observed_at,
                    value=v,
                    source_type=self.source_type,
                    source_doc=f"Derived from {ap.source_doc}; algorithm {_ALGO_VERSION} (noise {_NOISE_FACTOR})",
                    source_url=ap.source_url,
                    anchor_code=anchor_code,
                )
            )
        return out

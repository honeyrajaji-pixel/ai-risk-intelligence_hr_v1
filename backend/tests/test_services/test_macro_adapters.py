"""Tests for HistoricalAdapter — particularly the to_monthly resampler."""
from datetime import date

import pytest

from app.services.macro.adapters.base import HistoricalAdapter, SeriesPoint


class _StubQuarterly(HistoricalAdapter):
    source_type = "stub"
    cadence = "quarterly"

    async def fetch(self, variable_code, start_date, end_date):
        return []


def test_to_monthly_forward_fill_emits_one_point_per_month():
    adapter = _StubQuarterly()
    points = [
        SeriesPoint(date(2024, 1, 31), 1.0, "stub", "doc", "url"),
        SeriesPoint(date(2024, 4, 30), 2.0, "stub", "doc", "url"),
        SeriesPoint(date(2024, 7, 31), 3.0, "stub", "doc", "url"),
    ]
    monthly = adapter.to_monthly(points, method="forward_fill")

    assert len(monthly) == 7  # Jan..Jul
    assert monthly[0].observed_at == date(2024, 1, 31)
    assert monthly[0].value == 1.0
    # Feb should forward-fill from Jan
    assert monthly[1].observed_at == date(2024, 2, 29)
    assert monthly[1].value == 1.0
    # April should jump to 2.0
    assert monthly[3].observed_at == date(2024, 4, 30)
    assert monthly[3].value == 2.0


def test_to_monthly_linear_interpolates_between_points():
    adapter = _StubQuarterly()
    points = [
        SeriesPoint(date(2024, 1, 31), 1.0, "stub", "doc", "url"),
        SeriesPoint(date(2024, 4, 30), 4.0, "stub", "doc", "url"),
    ]
    monthly = adapter.to_monthly(points, method="linear")

    assert len(monthly) == 4  # Jan, Feb, Mar, Apr
    # March should be interpolated between Jan (1.0) and April (4.0)
    mar = next(p for p in monthly if p.observed_at.month == 3)
    assert 2.0 < mar.value < 3.5


def test_to_monthly_with_monthly_cadence_is_passthrough():
    class _StubMonthly(HistoricalAdapter):
        source_type = "stub"
        cadence = "monthly"

        async def fetch(self, variable_code, start_date, end_date):
            return []

    adapter = _StubMonthly()
    points = [SeriesPoint(date(2024, 1, 31), 1.0, "stub", "d", "u")]
    assert adapter.to_monthly(points) is points  # same object — no copy


@pytest.mark.asyncio
async def test_statssa_adapter_returns_empty_when_csv_missing(tmp_path, monkeypatch):
    from app.services.macro.adapters import StatsSAAdapter

    # Point the seed dir at an empty tmp dir
    monkeypatch.setattr(
        "app.services.macro.adapters.statssa._SEED_DIR", tmp_path
    )
    adapter = StatsSAAdapter()
    result = await adapter.fetch("sa_cpi_yoy", date(2024, 1, 1), date(2024, 12, 31))
    assert result == []


@pytest.mark.asyncio
async def test_statssa_adapter_reads_csv(tmp_path, monkeypatch):
    from app.services.macro.adapters import StatsSAAdapter

    seed = tmp_path / "statssa_cpi_yoy.csv"
    seed.write_text(
        "date,value\n2024-01-31,5.2\n2024-02-29,5.4\n2024-03-31,5.1\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(
        "app.services.macro.adapters.statssa._SEED_DIR", tmp_path
    )
    adapter = StatsSAAdapter()
    points = await adapter.fetch(
        "sa_cpi_yoy", date(2024, 1, 1), date(2024, 12, 31)
    )
    assert len(points) == 3
    assert points[0].value == 5.2
    assert points[0].source_type == "statssa"
    assert "P0141" in points[0].source_url


@pytest.mark.asyncio
async def test_sarb_adapter_reads_csv(tmp_path, monkeypatch):
    from app.services.macro.adapters import SARBAdapter

    seed = tmp_path / "sarb_repo_rate.csv"
    seed.write_text(
        "date,value\n2024-01-31,8.25\n2024-02-29,8.25\n2024-03-31,8.50\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(
        "app.services.macro.adapters.sarb._SEED_DIR", tmp_path
    )
    adapter = SARBAdapter()
    points = await adapter.fetch(
        "sa_repo_rate", date(2024, 1, 1), date(2024, 12, 31)
    )
    assert len(points) == 3
    assert points[2].value == 8.50
    assert points[0].source_type == "sarb"


from app.services.macro.adapters import SyntheticAnchoredAdapter


@pytest.mark.asyncio
async def test_synthetic_anchored_returns_empty_for_unknown_target():
    async def stub(code, s, e):
        return []
    adapter = SyntheticAnchoredAdapter(anchor_provider=stub)
    result = await adapter.fetch("unknown_kri", date(2024, 1, 1), date(2024, 12, 31))
    assert result == []


@pytest.mark.asyncio
async def test_synthetic_anchored_scales_to_baseline():
    """Anchor moves ±20%; synthetic should track within noise band."""
    anchor_points = [
        SeriesPoint(date(2024, 1, 31), 100.0, "ncr", "d", "u"),
        SeriesPoint(date(2024, 2, 29), 110.0, "ncr", "d", "u"),
        SeriesPoint(date(2024, 3, 31), 120.0, "ncr", "d", "u"),
    ]

    async def stub(code, s, e):
        return anchor_points

    adapter = SyntheticAnchoredAdapter(anchor_provider=stub, seed=42)
    out = await adapter.fetch(
        "mortgage_npl_ratio", date(2024, 1, 1), date(2024, 12, 31)
    )
    assert len(out) == 3
    # Most recent anchor (120) maps to baseline (3.8) — within noise tolerance
    assert 3.0 < out[-1].value < 4.6
    # Earlier anchor (100) → ~3.8 * (100/120) = ~3.17 — also within tolerance
    assert 2.5 < out[0].value < 3.9
    assert out[0].source_type == "synthetic_anchored"
    assert out[0].anchor_code == "ncr_consumer_credit_health"
    assert "v1" in out[0].source_doc

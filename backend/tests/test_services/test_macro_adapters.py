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

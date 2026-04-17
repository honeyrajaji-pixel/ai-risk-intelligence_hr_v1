"""Yahoo Finance adapter via the `yfinance` library.

Used for: Brent crude (BZ=F), USD/ZAR (ZAR=X), JSE All-Share (^J203.JO),
JSE Insurance sub-index (^J835.JO), SA 10Y bond yield (ZAGB10YR=RR).
"""

from __future__ import annotations

import logging
from datetime import date, datetime

import yfinance as yf

from app.services.macro.sources.base import MacroDataSource, MacroPoint

logger = logging.getLogger(__name__)


class YahooFinanceAdapter(MacroDataSource):
    name = "yahoo"

    def fetch(self, since: date) -> list[MacroPoint]:
        ticker = yf.Ticker(self.spec)
        try:
            df = ticker.history(start=since.isoformat(), interval="1d", auto_adjust=True)
        except Exception as exc:  # pragma: no cover — network failures
            logger.warning(
                "yahoo_fetch_failed", extra={"spec": self.spec, "error": str(exc)}
            )
            return []

        if df is None or df.empty:
            logger.warning("yahoo_empty_response", extra={"spec": self.spec})
            return []

        # Use Close price; drop rows with NaN (e.g. weekends/holidays appear missing)
        out: list[MacroPoint] = []
        for ts, row in df["Close"].dropna().items():
            d: date = ts.date() if hasattr(ts, "date") else datetime.fromisoformat(str(ts)).date()
            try:
                out.append(MacroPoint(observed_at=d, value=float(row)))
            except (TypeError, ValueError):
                continue

        return out

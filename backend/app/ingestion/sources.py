"""Feed URL registry for external risk signal sources."""

from dataclasses import dataclass

from app.models.signal import SignalSource


@dataclass
class FeedSource:
    name: str
    url: str
    source_type: SignalSource
    category_hint: str  # Helps the AI agent with initial routing


# BIS (Bank for International Settlements)
BIS_FEEDS = [
    FeedSource(
        name="BIS - Press Releases",
        url="https://www.bis.org/doclist/pressreleases.rss",
        source_type=SignalSource.RSS_BIS,
        category_hint="regulatory",
    ),
    FeedSource(
        name="BIS - Speeches",
        url="https://www.bis.org/doclist/cbspeeches.rss",
        source_type=SignalSource.RSS_BIS,
        category_hint="regulatory",
    ),
    FeedSource(
        name="BIS - Working Papers",
        url="https://www.bis.org/doclist/wpplist.rss",
        source_type=SignalSource.RSS_BIS,
        category_hint="regulatory",
    ),
]

# ECB (European Central Bank)
ECB_FEEDS = [
    FeedSource(
        name="ECB - Press Releases",
        url="https://www.ecb.europa.eu/rss/press.html",
        source_type=SignalSource.RSS_ECB,
        category_hint="regulatory",
    ),
    FeedSource(
        name="ECB - Supervisory Publications",
        url="https://www.ecb.europa.eu/rss/ssm.html",
        source_type=SignalSource.RSS_ECB,
        category_hint="regulatory",
    ),
]

# Reuters via Google News RSS (Reuters doesn't have public RSS anymore)
REUTERS_FEEDS = [
    FeedSource(
        name="Reuters - Financial Regulation",
        url="https://news.google.com/rss/search?q=financial+regulation+banks&hl=en-US&gl=US&ceid=US:en",
        source_type=SignalSource.RSS_REUTERS,
        category_hint="regulatory",
    ),
    FeedSource(
        name="Reuters - Banking Risk",
        url="https://news.google.com/rss/search?q=banking+risk+credit+default&hl=en-US&gl=US&ceid=US:en",
        source_type=SignalSource.RSS_REUTERS,
        category_hint="credit",
    ),
    FeedSource(
        name="Reuters - Fraud & Cybersecurity",
        url="https://news.google.com/rss/search?q=bank+fraud+cybersecurity+financial&hl=en-US&gl=US&ceid=US:en",
        source_type=SignalSource.RSS_REUTERS,
        category_hint="fraud",
    ),
    FeedSource(
        name="Reuters - Climate Risk Finance",
        url="https://news.google.com/rss/search?q=climate+risk+finance+insurance&hl=en-US&gl=US&ceid=US:en",
        source_type=SignalSource.RSS_REUTERS,
        category_hint="climate",
    ),
]

ALL_FEEDS = BIS_FEEDS + ECB_FEEDS + REUTERS_FEEDS

# NewsAPI search queries for different risk categories
NEWSAPI_QUERIES = [
    {"query": "bank credit risk default", "category_hint": "credit"},
    {"query": "financial fraud synthetic identity", "category_hint": "fraud"},
    {"query": "banking regulation Basel compliance", "category_hint": "regulatory"},
    {"query": "cyber attack bank financial", "category_hint": "cyber"},
    {"query": "market risk volatility financial", "category_hint": "market"},
    {"query": "climate risk insurance ESG", "category_hint": "climate"},
]

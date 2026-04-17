"""Adapter registry: turn a `source_adapter` spec into a concrete fetcher.

Spec format: "<adapter_name>:<adapter_specific_id>"
    yahoo:ZAR=X            -> YahooFinanceAdapter("ZAR=X")
    sarb:MMR001            -> ManualAdapter("sa_repo_rate")     (mapped)
    statssa:P0141          -> ManualAdapter("sa_cpi_yoy")       (mapped)
    statssa:P0211          -> ManualAdapter("sa_unemployment")  (mapped)
    dmre:petrol_95_inland  -> ManualAdapter("petrol_95_inland")
    gpr:GPR                -> ManualAdapter("GPR")
    manual:<file_stem>     -> ManualAdapter("<file_stem>")

Adding a real-time SARB / StatsSA scraper later is a 1-file drop-in.
"""

from __future__ import annotations

from app.services.macro.sources.base import MacroDataSource, MacroPoint
from app.services.macro.sources.manual import ManualAdapter
from app.services.macro.sources.yahoo import YahooFinanceAdapter

__all__ = ["MacroDataSource", "MacroPoint", "get_adapter"]


# Maps a (adapter_prefix, adapter_id) tuple to a manual file stem when the
# upstream source has no programmatic API yet.
_MANUAL_ALIASES: dict[tuple[str, str], str] = {
    ("sarb", "MMR001"): "sa_repo_rate",
    ("statssa", "P0141"): "sa_cpi_yoy",
    ("statssa", "P0211"): "sa_unemployment",
    ("dmre", "petrol_95_inland"): "petrol_95_inland",
    ("gpr", "GPR"): "GPR",
}


def get_adapter(source_adapter: str) -> MacroDataSource:
    """Resolve a `<adapter>:<spec>` string to a concrete fetcher instance."""
    if ":" not in source_adapter:
        raise ValueError(
            f"source_adapter must be '<adapter>:<spec>', got {source_adapter!r}"
        )

    prefix, spec = source_adapter.split(":", 1)
    prefix = prefix.lower()

    if prefix == "yahoo":
        return YahooFinanceAdapter(spec)

    if prefix == "manual":
        return ManualAdapter(spec)

    # SARB / StatsSA / DMRE / GPR currently route to manual JSON files.
    aliased = _MANUAL_ALIASES.get((prefix, spec))
    if aliased is not None:
        return ManualAdapter(aliased)

    raise ValueError(f"Unknown source adapter prefix: {prefix!r}")

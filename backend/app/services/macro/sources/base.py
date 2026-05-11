"""Abstract base for macro data source adapters.

An adapter takes a `source_adapter` spec (e.g. "yahoo:ZAR=X") and knows
how to fetch real, dated observations from a real public source.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import date


@dataclass(frozen=True)
class MacroPoint:
    """A single observed value for a macro variable on a specific date."""

    observed_at: date
    value: float


class MacroDataSource(ABC):
    """All concrete adapters implement fetch()."""

    name: str = "base"

    def __init__(self, spec: str):
        # spec is the part after "<adapter>:" e.g. "ZAR=X" or "guycarp_rol"
        self.spec = spec

    @abstractmethod
    def fetch(self, since: date) -> list[MacroPoint]:
        """Return all observations from `since` up to the latest available."""
        raise NotImplementedError

    def __repr__(self) -> str:
        return f"<{self.__class__.__name__} spec={self.spec!r}>"

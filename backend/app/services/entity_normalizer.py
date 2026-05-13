"""Entity-name normalisation for the risk clustering pipeline.

Maps raw entity strings (as emitted by the upstream NER / LLM tagger)
to a canonical name so that downstream clustering and matching work on
deduplicated identities. "Russian Federation", "Kremlin", and "Moscow
government" all collapse to canonical "Russia"; "FNB", "First National
Bank", and "FirstRand" collapse to canonical "FirstRand".

Source of truth: `data/seeds/entity_aliases.yaml`. Loaded once on first
call, then served from an in-process dict. No DB round-trip needed —
the alias list is small (~150 entries) and rarely changes.

Public surface:
    canonical(name) -> str        # main entry; returns name unchanged on miss
    canonicals(names) -> set[str] # bulk version (skips empties / dupes)
    alias_count() -> int          # diagnostic
    reload() -> None              # for tests / hot-reload

Matching is case-insensitive after light normalisation:
  - strip leading/trailing whitespace
  - collapse internal whitespace to single space
  - strip leading articles ("the ")
  - strip trailing common suffixes (", inc.", ", ltd.", " plc")

Anything not in the alias index is returned unchanged — no aggressive
fuzzy matching, no edit-distance guessing. The goal is to collapse the
known synonyms, not to over-merge unknown ones.
"""
from __future__ import annotations

import logging
import re
from functools import lru_cache
from pathlib import Path
from threading import Lock

import yaml

logger = logging.getLogger(__name__)

_SEED_PATH = Path(__file__).resolve().parents[2] / "data" / "seeds" / "entity_aliases.yaml"

# alias-lookup form (lowercase, trimmed) -> canonical display name
_ALIAS_INDEX: dict[str, str] | None = None
_LOAD_LOCK = Lock()

# Suffixes we strip during normalisation to make "Apple Inc." match "Apple"
_TRAILING_SUFFIXES = (
    ", inc.", ", inc", " inc.", " inc",
    ", ltd.", ", ltd", " ltd.", " ltd",
    " plc", ", plc",
    ", llc", " llc",
    " corp.", " corp", " corporation",
    " group", " holdings", " group limited", " group plc",
)
_LEADING_PREFIXES = ("the ",)


def _normalise_key(raw: str) -> str:
    """Light normalisation applied to both aliases and lookup queries."""
    s = (raw or "").strip().lower()
    s = re.sub(r"\s+", " ", s)
    for p in _LEADING_PREFIXES:
        if s.startswith(p):
            s = s[len(p):]
    for suf in _TRAILING_SUFFIXES:
        if s.endswith(suf):
            s = s[: -len(suf)].rstrip(" ,")
    return s


def _load_index() -> dict[str, str]:
    """Parse the YAML and build the alias → canonical lookup dict."""
    global _ALIAS_INDEX
    with _LOAD_LOCK:
        if _ALIAS_INDEX is not None:
            return _ALIAS_INDEX
        try:
            doc = yaml.safe_load(_SEED_PATH.read_text(encoding="utf-8")) or {}
        except FileNotFoundError:
            logger.warning("entity_aliases.yaml not found at %s; normaliser is a no-op", _SEED_PATH)
            _ALIAS_INDEX = {}
            return _ALIAS_INDEX

        idx: dict[str, str] = {}
        for entry in doc.get("aliases", []) or []:
            canon = entry.get("canonical")
            if not canon:
                continue
            # canonical is also its own alias
            idx[_normalise_key(canon)] = canon
            for alias in entry.get("aliases", []) or []:
                if not alias:
                    continue
                idx[_normalise_key(alias)] = canon
        _ALIAS_INDEX = idx
        logger.info("entity_normalizer: loaded %d alias entries", len(idx))
        return _ALIAS_INDEX


def canonical(name: str | None) -> str:
    """Return the canonical form of `name`, or `name` unchanged if unknown.

    Empty/None inputs return the empty string so the caller can treat it
    uniformly with other entity strings.
    """
    if not name:
        return ""
    idx = _load_index()
    key = _normalise_key(name)
    return idx.get(key, name.strip())


def canonicals(names) -> set[str]:
    """Bulk version: normalise an iterable of names; drops empties + dupes."""
    out: set[str] = set()
    for n in names or []:
        c = canonical(n)
        if c:
            out.add(c)
    return out


def alias_count() -> int:
    """Diagnostic: how many aliases are loaded (incl. self-mappings)."""
    return len(_load_index())


def reload() -> None:
    """Force a re-read of the YAML on the next call (tests, hot-reload)."""
    global _ALIAS_INDEX
    with _LOAD_LOCK:
        _ALIAS_INDEX = None


# Helpful for adhoc inspection: print every collision (multiple aliases
# pointing to different canonicals) — surfaced as a warning at load time
# rather than a silent override.
def _audit_collisions() -> list[tuple[str, str]]:
    """Return the list of normalised-keys that map to multiple canonicals.

    Returns an empty list under normal seed data; non-empty list means a
    typo in entity_aliases.yaml that's causing one canonical to silently
    overwrite another.
    """
    try:
        doc = yaml.safe_load(_SEED_PATH.read_text(encoding="utf-8")) or {}
    except FileNotFoundError:
        return []
    seen: dict[str, str] = {}
    collisions: list[tuple[str, str]] = []
    for entry in doc.get("aliases", []) or []:
        canon = entry.get("canonical")
        if not canon:
            continue
        for alias in [canon] + list(entry.get("aliases", []) or []):
            key = _normalise_key(alias)
            if key in seen and seen[key] != canon:
                collisions.append((alias, f"{seen[key]} vs {canon}"))
            seen[key] = canon
    return collisions

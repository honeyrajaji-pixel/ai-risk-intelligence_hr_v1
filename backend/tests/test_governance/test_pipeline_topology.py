"""Drift-check for the hand-authored pipeline topology.

The governance story depends on `pipeline_topology.yaml` being truthful.
Every node's `code_ref` must resolve to a real importable symbol, and
every `prompt_file` must exist. If a developer renames or removes a
pipeline component without updating the YAML, this test fails loudly
in CI — an auditor-facing diagram can never silently lie about the
pipeline.

If a node genuinely shouldn't be code-backed (e.g. future placeholder),
mark it with `code_ref: null` and `kind: planned` in the YAML — the
check skips such entries.
"""

from __future__ import annotations

import importlib
from pathlib import Path

import pytest
import yaml

TOPOLOGY_PATH = (
    Path(__file__).resolve().parents[2]
    / "data" / "seeds" / "pipeline_topology.yaml"
)
REPO_ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="module")
def topology() -> dict:
    assert TOPOLOGY_PATH.exists(), f"Topology file missing: {TOPOLOGY_PATH}"
    data = yaml.safe_load(TOPOLOGY_PATH.read_text(encoding="utf-8"))
    assert isinstance(data, dict)
    return data


def _resolve(dotted: str):
    """Import a module.submodule.attr style reference.

    Accepts both top-level attributes (functions, classes) and module-only
    refs (for `kind: service` wrappers).
    """
    if "." not in dotted:
        return importlib.import_module(dotted)
    module_path, _, attr = dotted.rpartition(".")
    try:
        module = importlib.import_module(module_path)
    except ModuleNotFoundError:
        # Might be `module.submodule` (no attr). Import as-is.
        return importlib.import_module(dotted)
    if hasattr(module, attr):
        return getattr(module, attr)
    # Fall back to treating the whole thing as a module path.
    return importlib.import_module(dotted)


def test_nodes_have_required_fields(topology):
    """Every node carries enough metadata to be rendered credibly."""
    required = {"id", "label", "kind", "owner"}
    for node in topology.get("nodes", []):
        missing = required - set(node.keys())
        assert not missing, f"Node {node.get('id')!r} missing fields: {missing}"


def test_node_code_refs_resolve(topology):
    """Every non-planned node names an importable symbol."""
    failures: list[str] = []
    for node in topology.get("nodes", []):
        if node.get("kind") == "planned":
            continue
        ref = node.get("code_ref")
        if not ref:
            failures.append(f"{node['id']}: no code_ref (use kind=planned if intentional)")
            continue
        try:
            _resolve(ref)
        except Exception as exc:  # noqa: BLE001 — any import failure is drift
            failures.append(f"{node['id']} -> {ref}: {type(exc).__name__}: {exc}")
    assert not failures, "Pipeline topology drift detected:\n  " + "\n  ".join(failures)


def test_prompt_files_exist(topology):
    """Agent nodes that reference a prompt file — the file must exist."""
    missing: list[str] = []
    for node in topology.get("nodes", []):
        pf = node.get("prompt_file")
        if not pf:
            continue
        path = REPO_ROOT / pf
        if not path.exists():
            missing.append(f"{node['id']} -> {pf}")
    assert not missing, "Prompt files referenced by topology missing:\n  " + "\n  ".join(missing)


def test_edges_reference_real_nodes(topology):
    node_ids = {n["id"] for n in topology.get("nodes", [])}
    dangling: list[str] = []
    for e in topology.get("edges", []):
        for side in ("from", "to"):
            if e.get(side) not in node_ids:
                dangling.append(f"edge {e.get('from')}->{e.get('to')} references unknown node {e.get(side)!r}")
    assert not dangling, "\n  ".join(dangling)


def test_policy_and_reg_refs_are_slugs(topology):
    """Policies / regs referenced in nodes are slug-shaped (not free text)."""
    import re
    slug_pat = re.compile(r"^[a-z0-9_]+$")
    reg_pat = re.compile(r"^[A-Z0-9_]+$")
    offenders: list[str] = []
    for node in topology.get("nodes", []):
        for p in node.get("policies", []) or []:
            if not slug_pat.match(p):
                offenders.append(f"{node['id']} policy {p!r} is not a lowercase slug")
        for r in node.get("regs", []) or []:
            if not reg_pat.match(r):
                offenders.append(f"{node['id']} reg {r!r} is not an uppercase code")
    assert not offenders, "\n  ".join(offenders)

"""Governance API.

Two audiences consume this:
  - Model Governance page      → /governance/pipeline, /governance/agents,
                                  /governance/agents/{name}, /governance/models
  - Input Governance page      → /governance/sources, /governance/sources/health,
                                  /governance/coverage, /governance/macro-sources

Plus catalog endpoints used by both pages and the artifact drawer:
  - /governance/frameworks   → internal policies + regulations catalog
  - /governance/lineage/risk/{risk_item_id}
  - /governance/lineage/shock/{shock_run_id}
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from uuid import UUID

import structlog
import yaml
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.governance import AgentRun, IngestionSource, InternalPolicy
from app.models.macro import MacroSeriesPoint, MacroVariable, ShockRun
from app.models.regulation import Regulation
from app.models.risk import RiskCategory, RiskItem
from app.models.signal import RawSignal

logger = structlog.get_logger()
router = APIRouter()

_TOPOLOGY_PATH = (
    Path(__file__).resolve().parents[3] / "data" / "seeds" / "pipeline_topology.yaml"
)


# ---------------------------------------------------------------------------
# Pipeline topology
# ---------------------------------------------------------------------------

def _load_topology() -> dict:
    if not _TOPOLOGY_PATH.exists():
        raise HTTPException(500, "Pipeline topology seed missing")
    try:
        return yaml.safe_load(_TOPOLOGY_PATH.read_text(encoding="utf-8")) or {}
    except Exception as exc:
        raise HTTPException(500, f"Failed to parse topology: {exc}")


@router.get("/pipeline")
async def get_pipeline(db: AsyncSession = Depends(get_db)) -> dict:
    """Return the canonical pipeline topology enriched with live telemetry.

    Live additions per node (computed from agent_runs over the last 24h):
        runs_24h, success_rate, p50_duration_ms, last_run_at
    Non-agent nodes are returned as-is.
    """
    topology = _load_topology()

    # Fetch 24h telemetry aggregates per agent_name.
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    rows = (
        await db.execute(
            select(
                AgentRun.agent_name,
                func.count(AgentRun.id).label("runs"),
                func.avg(case((AgentRun.success.is_(True), 1.0), else_=0.0)).label("success_rate"),
                func.percentile_cont(0.5).within_group(AgentRun.duration_ms).label("p50"),
                func.max(AgentRun.started_at).label("last_run"),
            )
            .where(AgentRun.started_at >= since)
            .group_by(AgentRun.agent_name)
        )
    ).all()
    telemetry = {
        r.agent_name: {
            "runs_24h": int(r.runs or 0),
            "success_rate": round(float(r.success_rate or 0.0), 3),
            "p50_duration_ms": int(r.p50) if r.p50 is not None else None,
            "last_run_at": r.last_run.isoformat() if r.last_run else None,
        }
        for r in rows
    }

    enriched_nodes = []
    for n in topology.get("nodes", []):
        # Match telemetry by node id first; agent_name written by the LLM
        # wrapper tends to mirror node.id.
        tel = telemetry.get(n["id"])
        out = dict(n)
        out["telemetry"] = tel or {
            "runs_24h": 0,
            "success_rate": None,
            "p50_duration_ms": None,
            "last_run_at": None,
        }
        enriched_nodes.append(out)

    return {
        "version": topology.get("version"),
        "last_review": topology.get("last_review"),
        "review_committee": topology.get("review_committee"),
        "nodes": enriched_nodes,
        "edges": topology.get("edges", []),
    }


# ---------------------------------------------------------------------------
# Agents (telemetry-first)
# ---------------------------------------------------------------------------

@router.get("/agents")
async def list_agents(
    since_hours: int = Query(24, ge=1, le=24 * 30),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    """Roll-up of agent_runs per agent. Used by the Agent Inventory panel."""
    since = datetime.now(timezone.utc) - timedelta(hours=since_hours)
    rows = (
        await db.execute(
            select(
                AgentRun.agent_name,
                AgentRun.model,
                func.count(AgentRun.id).label("runs"),
                func.sum(case((AgentRun.success.is_(True), 1), else_=0)).label("successes"),
                func.avg(AgentRun.duration_ms).label("avg_ms"),
                func.sum(AgentRun.tokens_in).label("tokens_in"),
                func.sum(AgentRun.tokens_out).label("tokens_out"),
                func.max(AgentRun.started_at).label("last_run"),
                func.max(AgentRun.prompt_hash).label("prompt_hash"),
            )
            .where(AgentRun.started_at >= since)
            .group_by(AgentRun.agent_name, AgentRun.model)
            .order_by(AgentRun.agent_name)
        )
    ).all()
    return [
        {
            "agent_name": r.agent_name,
            "model": r.model,
            "runs": int(r.runs or 0),
            "success_rate": round(float((r.successes or 0) / r.runs), 3) if r.runs else None,
            "avg_duration_ms": int(r.avg_ms) if r.avg_ms is not None else None,
            "tokens_in_total": int(r.tokens_in or 0),
            "tokens_out_total": int(r.tokens_out or 0),
            "last_run_at": r.last_run.isoformat() if r.last_run else None,
            "prompt_hash": r.prompt_hash,
        }
        for r in rows
    ]


@router.get("/agents/{agent_name}")
async def agent_detail(
    agent_name: str,
    limit: int = Query(10, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Recent runs + prompt source for a single agent."""
    rows = (
        await db.execute(
            select(AgentRun)
            .where(AgentRun.agent_name == agent_name)
            .order_by(AgentRun.started_at.desc())
            .limit(limit)
        )
    ).scalars().all()

    # Pull the prompt_file if the topology references one for this agent.
    topology = _load_topology()
    node = next((n for n in topology.get("nodes", []) if n.get("id") == agent_name), None)
    prompt_file = node.get("prompt_file") if node else None
    prompt_content: str | None = None
    if prompt_file:
        pf_path = Path(__file__).resolve().parents[3] / prompt_file
        if pf_path.exists():
            try:
                prompt_content = pf_path.read_text(encoding="utf-8")[:40_000]
            except Exception:
                prompt_content = None

    return {
        "agent_name": agent_name,
        "node": node,
        "prompt_file": prompt_file,
        "prompt_content": prompt_content,
        "recent_runs": [
            {
                "id": str(r.id),
                "node_name": r.node_name,
                "model": r.model,
                "duration_ms": r.duration_ms,
                "tokens_in": r.tokens_in,
                "tokens_out": r.tokens_out,
                "success": r.success,
                "error_message": r.error_message,
                "started_at": r.started_at.isoformat() if r.started_at else None,
                "input_preview": r.input_preview,
                "output_preview": r.output_preview,
                "raw_signal_id": str(r.raw_signal_id) if r.raw_signal_id else None,
                "risk_item_id": str(r.risk_item_id) if r.risk_item_id else None,
                "shock_run_id": str(r.shock_run_id) if r.shock_run_id else None,
            }
            for r in rows
        ],
    }


@router.get("/models")
async def model_registry() -> dict:
    """Static-ish registry of models used by the platform, sourced from config."""
    from app.config import get_settings

    s = get_settings()
    return {
        "bulk": {
            "model": s.OPENAI_MODEL_BULK,
            "use_case": "Bulk classification, routing, aggregation — high-volume, low-latency.",
        },
        "complex": {
            "model": s.OPENAI_MODEL_COMPLEX,
            "use_case": "Reasoning-heavy — domain impact, narrative generation, Prism fallback.",
        },
    }


# ---------------------------------------------------------------------------
# Frameworks — internal policies + regulations (dual catalog)
# ---------------------------------------------------------------------------

@router.get("/frameworks")
async def list_frameworks(db: AsyncSession = Depends(get_db)) -> dict:
    pol_rows = (
        await db.execute(
            select(InternalPolicy).where(InternalPolicy.is_active.is_(True)).order_by(InternalPolicy.name)
        )
    ).scalars().all()
    reg_rows = (
        await db.execute(
            select(Regulation).where(Regulation.is_active.is_(True)).order_by(Regulation.jurisdiction, Regulation.code)
        )
    ).scalars().all()
    return {
        "internal": [
            {
                "slug": p.slug,
                "name": p.name,
                "owner": p.owner,
                "document_ref": p.document_ref,
                "effective_date": p.effective_date.isoformat() if p.effective_date else None,
                "category": p.category,
                "description": p.description,
                "applicable_categories": p.applicable_categories,
                "keyword_patterns": p.keyword_patterns,
            }
            for p in pol_rows
        ],
        "regulatory": [
            {
                "code": r.code,
                "name": r.name,
                "jurisdiction": r.jurisdiction,
                "authority": r.authority,
                "version": r.version,
                "description": r.description,
                "applicable_categories": r.applicable_categories,
                "key_requirements": r.key_requirements,
                "keyword_patterns": r.keyword_patterns,
            }
            for r in reg_rows
        ],
    }


# ---------------------------------------------------------------------------
# Sources (input governance)
# ---------------------------------------------------------------------------

@router.get("/sources")
async def list_sources(db: AsyncSession = Depends(get_db)) -> list[dict]:
    """Source catalog + 30-day signal health."""
    since = datetime.now(timezone.utc) - timedelta(days=30)

    src_rows = (
        await db.execute(select(IngestionSource).order_by(IngestionSource.trust_tier, IngestionSource.display_name))
    ).scalars().all()

    # Per-source counts (linked via source_id)
    counts = dict(
        (
            await db.execute(
                select(RawSignal.source_id, func.count(RawSignal.id))
                .where(RawSignal.source_id.isnot(None))
                .where(RawSignal.created_at >= since)
                .group_by(RawSignal.source_id)
            )
        ).all()
    )
    last_seen = dict(
        (
            await db.execute(
                select(RawSignal.source_id, func.max(RawSignal.created_at))
                .where(RawSignal.source_id.isnot(None))
                .group_by(RawSignal.source_id)
            )
        ).all()
    )

    out = []
    for s in src_rows:
        out.append({
            "id": str(s.id),
            "slug": s.slug,
            "display_name": s.display_name,
            "kind": s.kind,
            "url": s.url,
            "jurisdiction": s.jurisdiction,
            "trust_tier": s.trust_tier,
            "enabled": s.enabled,
            "notes": s.notes,
            "signals_30d": int(counts.get(s.id, 0)),
            "last_signal_at": last_seen.get(s.id).isoformat() if last_seen.get(s.id) else None,
        })
    return out


@router.get("/sources/health")
async def sources_health(
    days: int = Query(30, ge=1, le=90),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Daily signal counts per source (for the Source Health sparkline)."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = (
        await db.execute(
            select(
                RawSignal.source_id,
                func.date_trunc("day", RawSignal.created_at).label("day"),
                func.count(RawSignal.id).label("n"),
            )
            .where(RawSignal.source_id.isnot(None))
            .where(RawSignal.created_at >= since)
            .group_by(RawSignal.source_id, "day")
            .order_by("day")
        )
    ).all()
    # Shape: {source_id: [{day, n}, ...]}
    by_source: dict[str, list[dict]] = {}
    for r in rows:
        key = str(r.source_id)
        by_source.setdefault(key, []).append(
            {"day": r.day.date().isoformat(), "count": int(r.n)}
        )
    return {"since": since.isoformat(), "series": by_source}


# ---------------------------------------------------------------------------
# Coverage (region × category heatmap)
# ---------------------------------------------------------------------------

@router.get("/coverage")
async def coverage_map(
    days: int = Query(30, ge=1, le=365),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Region × category risk count over the window."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    # Postgres json lacks an equality operator, so we can't GROUP BY the
    # regions_json column directly. Instead fetch per-row and bucket in
    # Python — volumes are small (thousands of risks / window).
    rows = (
        await db.execute(
            select(RiskItem.category, RiskItem.regions_json)
            .where(RiskItem.created_at >= since)
        )
    ).all()
    bucket: dict[tuple[str, str], int] = {}
    for category, regions in rows:
        cat_str = category.value if hasattr(category, "value") else str(category)
        regs = regions or ["(unassigned)"]
        if not isinstance(regs, list):
            regs = ["(unassigned)"]
        for r in regs:
            bucket[(r, cat_str)] = bucket.get((r, cat_str), 0) + 1

    regions_set = sorted({k[0] for k in bucket})
    cats_set = sorted({k[1] for k in bucket})
    matrix = [
        {"region": r, "category": c, "count": bucket.get((r, c), 0)}
        for r in regions_set for c in cats_set
    ]
    return {
        "since": since.isoformat(),
        "regions": regions_set,
        "categories": cats_set,
        "cells": matrix,
    }


# ---------------------------------------------------------------------------
# Macro source freshness
# ---------------------------------------------------------------------------

@router.get("/macro-sources")
async def macro_sources(db: AsyncSession = Depends(get_db)) -> list[dict]:
    """Per-macro-variable freshness: last observation date, lag days."""
    macros = (
        await db.execute(select(MacroVariable).order_by(MacroVariable.tier, MacroVariable.code))
    ).scalars().all()
    now = datetime.now(timezone.utc)
    out = []
    for m in macros:
        latest = (
            await db.execute(
                select(func.max(MacroSeriesPoint.observed_at))
                .where(MacroSeriesPoint.variable_id == m.id)
            )
        ).scalar_one_or_none()
        count = (
            await db.execute(
                select(func.count(MacroSeriesPoint.id))
                .where(MacroSeriesPoint.variable_id == m.id)
            )
        ).scalar_one_or_none() or 0
        lag_days = None
        if latest:
            # observed_at may be either DATE or DATETIME depending on source.
            # Normalise to a date value then compute lag in days.
            if hasattr(latest, "date") and callable(latest.date):
                latest_date = latest.date()
            else:
                latest_date = latest
            lag_days = (now.date() - latest_date).days
        out.append({
            "code": m.code,
            "name": m.name,
            "tier": m.tier,
            "unit": m.unit,
            "cadence": m.cadence,
            "latest_observed_at": latest.isoformat() if latest else None,
            "observations": int(count),
            "lag_days": lag_days,
        })
    return out


# ---------------------------------------------------------------------------
# Per-artifact lineage (for the GovernanceDrawer)
# ---------------------------------------------------------------------------

@router.get("/lineage/risk/{risk_item_id}")
async def risk_lineage(risk_item_id: UUID, db: AsyncSession = Depends(get_db)) -> dict:
    risk = (
        await db.execute(select(RiskItem).where(RiskItem.id == risk_item_id))
    ).scalar_one_or_none()
    if not risk:
        raise HTTPException(404, "risk_item not found")

    # Pull source — via raw_signal.source_id → ingestion_sources
    source: dict | None = None
    raw = None
    if risk.raw_signal_id:
        raw = (
            await db.execute(select(RawSignal).where(RawSignal.id == risk.raw_signal_id))
        ).scalar_one_or_none()
        if raw and raw.source_id:
            s = (
                await db.execute(select(IngestionSource).where(IngestionSource.id == raw.source_id))
            ).scalar_one_or_none()
            if s:
                source = {
                    "slug": s.slug,
                    "display_name": s.display_name,
                    "kind": s.kind,
                    "trust_tier": s.trust_tier,
                    "jurisdiction": s.jurisdiction,
                    "url": s.url,
                }
        if raw and not source:
            source = {
                "slug": raw.source.value if hasattr(raw.source, "value") else str(raw.source),
                "display_name": str(raw.source),
                "trust_tier": None,
            }

    # Agent runs keyed to this risk_item (or its raw_signal during processing)
    agent_rows = (
        await db.execute(
            select(AgentRun)
            .where((AgentRun.risk_item_id == risk_item_id) | (AgentRun.raw_signal_id == risk.raw_signal_id))
            .order_by(AgentRun.started_at)
        )
    ).scalars().all()

    return {
        "risk_item_id": str(risk.id),
        "title": risk.title,
        "category": risk.category.value if hasattr(risk.category, "value") else str(risk.category),
        "subcategory": risk.subcategory,
        "severity": risk.severity,
        "confidence": risk.confidence,
        "published_at": risk.published_at.isoformat() if risk.published_at else None,
        "agent_used": risk.agent_used,
        "source": source,
        "raw_signal": {
            "id": str(raw.id) if raw else None,
            "title": raw.title if raw else None,
            "source_url": raw.source_url if raw else None,
            "published_at": raw.published_at.isoformat() if raw and raw.published_at else None,
        } if raw else None,
        "internal_refs": risk.internal_refs_json or [],
        "regulatory_refs": risk.regulatory_refs_json or [],
        "agent_runs": [
            {
                "agent_name": a.agent_name,
                "node_name": a.node_name,
                "model": a.model,
                "duration_ms": a.duration_ms,
                "success": a.success,
                "started_at": a.started_at.isoformat() if a.started_at else None,
            }
            for a in agent_rows
        ],
    }


@router.get("/lineage/shock/{shock_run_id}")
async def shock_lineage(shock_run_id: UUID, db: AsyncSession = Depends(get_db)) -> dict:
    run = (
        await db.execute(select(ShockRun).where(ShockRun.id == shock_run_id))
    ).scalar_one_or_none()
    if not run:
        raise HTTPException(404, "shock_run not found")

    agent_rows = (
        await db.execute(
            select(AgentRun)
            .where(AgentRun.shock_run_id == shock_run_id)
            .order_by(AgentRun.started_at)
        )
    ).scalars().all()

    return {
        "shock_run_id": str(run.id),
        "run_at": run.run_at.isoformat(),
        "horizon_months": run.horizon_months,
        "shocks": run.shocks_json,
        "source_type": run.source_type,
        "source_snapshot": run.source_snapshot_json,
        "narrative_present": run.narrative is not None,
        "elasticity_snapshot_present": run.elasticity_snapshot_json is not None,
        "agent_runs": [
            {
                "agent_name": a.agent_name,
                "model": a.model,
                "duration_ms": a.duration_ms,
                "success": a.success,
                "tokens_in": a.tokens_in,
                "tokens_out": a.tokens_out,
                "started_at": a.started_at.isoformat() if a.started_at else None,
            }
            for a in agent_rows
        ],
    }

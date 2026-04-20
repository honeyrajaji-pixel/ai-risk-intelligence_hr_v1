"""Shared LLM client for agent operations.

All LLM calls go through `call_llm` / `call_llm_complex`. When invoked with
agent context kwargs (agent_name / node_name / linked IDs), each call is
persisted to the `agent_runs` table for Model Governance.

Telemetry fields captured:
  - agent identity (agent_name, node_name)
  - model + temperature + max_tokens + prompt_hash
  - duration_ms, tokens_in, tokens_out
  - success flag + error_message on failure
  - truncated input/output previews for auditor sanity-checks
  - linkage to raw_signal_id / risk_item_id / shock_run_id
"""

from __future__ import annotations

import hashlib
import json
import time
import uuid
from datetime import datetime, timezone
from typing import Any

import structlog
from openai import OpenAI, RateLimitError, APITimeoutError, APIConnectionError

from app.config import get_settings

logger = structlog.get_logger()
settings = get_settings()


def get_openai_client() -> OpenAI:
    return OpenAI(api_key=settings.OPENAI_API_KEY, timeout=60.0)


def _prompt_hash(prompt: str) -> str:
    """Short stable hash for drift detection across prompt revisions."""
    return hashlib.sha256(prompt.encode("utf-8")).hexdigest()[:12]


def _truncate(text: str | None, limit: int = 800) -> str | None:
    if text is None:
        return None
    t = text.strip()
    if len(t) <= limit:
        return t
    return t[: limit - 15].rstrip() + "… [truncated]"


def _persist_agent_run(
    *,
    agent_name: str | None,
    node_name: str | None,
    model: str,
    prompt: str,
    temperature: float,
    max_tokens: int,
    started_at: datetime,
    ended_at: datetime,
    success: bool,
    error_message: str | None,
    tokens_in: int | None,
    tokens_out: int | None,
    input_preview: str,
    output_preview: str | None,
    raw_signal_id: Any = None,
    risk_item_id: Any = None,
    shock_run_id: Any = None,
) -> None:
    """Best-effort write to agent_runs. Never raises.

    Writes happen in a short-lived sync session so a telemetry failure can't
    block the caller. Imported lazily so this module stays importable before
    the governance migration has been applied (e.g. during `alembic upgrade`).
    """
    if not agent_name:
        # Un-attributed calls (one-off scripts, tests) don't pollute telemetry.
        return
    try:
        from app.core.database import SyncSessionLocal
        from app.models.governance import AgentRun

        duration_ms = int((ended_at - started_at).total_seconds() * 1000)
        db = SyncSessionLocal()
        try:
            row = AgentRun(
                id=uuid.uuid4(),
                agent_name=agent_name,
                node_name=node_name,
                model=model,
                prompt_hash=_prompt_hash(prompt),
                temperature=temperature,
                max_tokens=max_tokens,
                tokens_in=tokens_in,
                tokens_out=tokens_out,
                duration_ms=duration_ms,
                success=success,
                error_message=_truncate(error_message, 400) if error_message else None,
                raw_signal_id=raw_signal_id,
                risk_item_id=risk_item_id,
                shock_run_id=shock_run_id,
                input_preview=_truncate(input_preview),
                output_preview=_truncate(output_preview),
                started_at=started_at,
                completed_at=ended_at,
            )
            db.add(row)
            db.commit()
        finally:
            db.close()
    except Exception as exc:
        # Never block agent execution on telemetry failure.
        logger.warning("agent_run_persist_failed", error=str(exc)[:200])


def call_llm(
    prompt: str,
    model: str | None = None,
    temperature: float = 0.1,
    max_tokens: int = 1024,
    max_retries: int = 3,
    *,
    agent_name: str | None = None,
    node_name: str | None = None,
    raw_signal_id: Any = None,
    risk_item_id: Any = None,
    shock_run_id: Any = None,
) -> dict:
    """Call OpenAI and parse JSON response with retry on rate limits.

    New governance kwargs (all optional, all keyword-only):
        agent_name    — the logical agent that issued the call
                        (e.g. "classifier", "domain_enrichment", "prism")
        node_name     — sub-step within a multi-node agent
        raw_signal_id — RawSignal UUID being processed (if any)
        risk_item_id  — RiskItem UUID being processed (if any)
        shock_run_id  — ShockRun UUID being processed (if any)

    When `agent_name` is provided, each call (including failed retries) writes
    a row to `agent_runs` for Model Governance. When absent, telemetry is
    skipped (preserves backward compatibility with existing call sites).
    """
    client = get_openai_client()
    model = model or settings.OPENAI_MODEL_BULK
    started_at = datetime.now(timezone.utc)

    last_error: str | None = None

    for attempt in range(max_retries + 1):
        attempt_started = datetime.now(timezone.utc)
        try:
            response = client.chat.completions.create(
                model=model,
                messages=[{"role": "user", "content": prompt}],
                temperature=temperature,
                max_tokens=max_tokens,
                response_format={"type": "json_object"},
            )
            attempt_ended = datetime.now(timezone.utc)

            content = response.choices[0].message.content
            usage = getattr(response, "usage", None)
            tokens_in = getattr(usage, "prompt_tokens", None) if usage else None
            tokens_out = getattr(usage, "completion_tokens", None) if usage else None

            try:
                parsed = json.loads(content)
                _persist_agent_run(
                    agent_name=agent_name, node_name=node_name, model=model,
                    prompt=prompt, temperature=temperature, max_tokens=max_tokens,
                    started_at=attempt_started, ended_at=attempt_ended,
                    success=True, error_message=None,
                    tokens_in=tokens_in, tokens_out=tokens_out,
                    input_preview=prompt, output_preview=content,
                    raw_signal_id=raw_signal_id, risk_item_id=risk_item_id,
                    shock_run_id=shock_run_id,
                )
                return parsed
            except json.JSONDecodeError:
                logger.error("llm_json_parse_error", content=content[:200])
                _persist_agent_run(
                    agent_name=agent_name, node_name=node_name, model=model,
                    prompt=prompt, temperature=temperature, max_tokens=max_tokens,
                    started_at=attempt_started, ended_at=attempt_ended,
                    success=False, error_message="JSON parse failed",
                    tokens_in=tokens_in, tokens_out=tokens_out,
                    input_preview=prompt, output_preview=content,
                    raw_signal_id=raw_signal_id, risk_item_id=risk_item_id,
                    shock_run_id=shock_run_id,
                )
                return {"error": "Failed to parse LLM response", "raw": content[:500]}

        except RateLimitError as e:
            last_error = f"RateLimitError: {str(e)[:200]}"
            if attempt < max_retries:
                wait = 2 ** attempt * 2  # 2s, 4s, 8s
                logger.warning("llm_rate_limited", attempt=attempt + 1, wait=wait)
                time.sleep(wait)
            else:
                logger.error("llm_rate_limit_exhausted", attempts=max_retries + 1)
                _persist_agent_run(
                    agent_name=agent_name, node_name=node_name, model=model,
                    prompt=prompt, temperature=temperature, max_tokens=max_tokens,
                    started_at=attempt_started, ended_at=datetime.now(timezone.utc),
                    success=False, error_message=last_error,
                    tokens_in=None, tokens_out=None,
                    input_preview=prompt, output_preview=None,
                    raw_signal_id=raw_signal_id, risk_item_id=risk_item_id,
                    shock_run_id=shock_run_id,
                )
                raise

        except (APITimeoutError, APIConnectionError) as e:
            last_error = f"{type(e).__name__}: {str(e)[:200]}"
            if attempt < max_retries:
                wait = 2 ** attempt * 1.5
                logger.warning("llm_api_error", error=str(e)[:100], attempt=attempt + 1, wait=wait)
                time.sleep(wait)
            else:
                _persist_agent_run(
                    agent_name=agent_name, node_name=node_name, model=model,
                    prompt=prompt, temperature=temperature, max_tokens=max_tokens,
                    started_at=attempt_started, ended_at=datetime.now(timezone.utc),
                    success=False, error_message=last_error,
                    tokens_in=None, tokens_out=None,
                    input_preview=prompt, output_preview=None,
                    raw_signal_id=raw_signal_id, risk_item_id=risk_item_id,
                    shock_run_id=shock_run_id,
                )
                raise

    # Shouldn't reach here, but preserve original contract.
    return {"error": "LLM call failed after retries"}


def call_llm_complex(prompt: str, **kwargs) -> dict:
    """Call with the complex model (GPT-4o) for reasoning-heavy tasks."""
    return call_llm(prompt, model=settings.OPENAI_MODEL_COMPLEX, **kwargs)

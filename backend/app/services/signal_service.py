"""Signal processing service — persist LangGraph results to Postgres, Qdrant, Neo4j."""

import json
import structlog
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.signal import RawSignal
from app.models.risk import RiskItem, RiskCategory
from app.models.alert import Alert, AlertStatus
from app.config import get_settings

logger = structlog.get_logger()
settings = get_settings()

CATEGORY_MAP = {c.value: c for c in RiskCategory}


def persist_orchestrator_result(
    db: Session,
    raw_signal_id: str,
    final_risk_item: dict,
    alert_decision: str | None,
    impact_assessment: str = "",
    recommended_actions: list | None = None,
    urgency: str = "monitor",
    domain_scores: dict | None = None,
    domain_impacts: dict | None = None,
) -> dict:
    """Persist the orchestrator output to Postgres (and optionally Qdrant/Neo4j)."""

    # 0. Idempotency guard — if this raw_signal was already processed into a
    #    risk_item (retry, non-atomic is_processed check, etc.), return the
    #    existing row instead of creating a duplicate. A UNIQUE(raw_signal_id)
    #    constraint is the hard backstop; this guard prevents the IntegrityError
    #    and keeps logs clean on the expected-but-undesirable retry path.
    existing = db.execute(
        select(RiskItem).where(RiskItem.raw_signal_id == raw_signal_id)
    ).scalar_one_or_none()
    if existing is not None:
        logger.info(
            "risk_persist_skipped_duplicate",
            raw_signal_id=str(raw_signal_id),
            existing_risk_id=str(existing.id),
        )
        return {
            "risk_item_id": str(existing.id),
            "category": existing.category.value if hasattr(existing.category, "value") else str(existing.category),
            "severity": existing.severity,
            "alert_created": False,
            "qdrant_id": existing.qdrant_point_id,
            "neo4j_id": existing.neo4j_node_id,
            "duplicate_skipped": True,
        }

    # 1. Create RiskItem
    category_str = final_risk_item.get("category", "operational")
    category = CATEGORY_MAP.get(category_str, RiskCategory.OPERATIONAL)

    entities = final_risk_item.get("entities", [])
    entities_json = [
        {"name": e.get("name", ""), "type": e.get("type", ""), "relevance": e.get("relevance", 0.5)}
        for e in entities
    ] if entities else []

    raw_signal = db.get(RawSignal, raw_signal_id)

    # Phase 5: category_hint override for known-noisy LLM classifications.
    # SA banking/credit news consistently gets routed to `market` or
    # `regulatory` instead of `credit`. When the SOURCE explicitly hinted
    # `credit`, prefer the hint over the LLM's adjacent guess. We keep the
    # original LLM category in processing_metadata for audit.
    _NOISY_LLM_PICKS_FOR_CREDIT_HINT = {"market", "regulatory", "operational"}
    _category_override_applied: dict | None = None
    if raw_signal and raw_signal.metadata_json:
        _hint = (raw_signal.metadata_json or {}).get("category_hint")
        if (
            _hint == "credit"
            and category_str in _NOISY_LLM_PICKS_FOR_CREDIT_HINT
        ):
            _llm_category = category_str
            category_str = "credit"
            category = CATEGORY_MAP.get("credit", RiskCategory.OPERATIONAL)
            _category_override_applied = {
                "rule": "credit_hint_overrides_market_regulatory_operational",
                "llm_picked": _llm_category,
                "hint": _hint,
            }
            logger.info(
                "category_overridden_by_hint",
                raw_signal_id=str(raw_signal_id),
                llm_category=_llm_category,
                final_category="credit",
                hint=_hint,
            )

    # Region inference — add SA (and later, other jurisdictions) when the
    # risk content clearly implicates them but the LLM classifier missed
    # the tag. Deterministic, rule-based; logs triggers for governance.
    from app.services.region_inferencer import infer_regions

    _inf = infer_regions(
        title=final_risk_item.get("title"),
        summary=final_risk_item.get("summary"),
        entities_json=entities_json,
        existing_regions=final_risk_item.get("regions", []),
    )
    if _inf.changed:
        logger.info(
            "region_inferred",
            raw_signal_id=str(raw_signal_id),
            added=_inf.added,
            triggers=_inf.triggers[:5],
        )

    # Phase 1 transparent severity rubric. Replaces the single-shot LLM
    # score that pre-Phase-1 callers stored verbatim into RiskItem.severity.
    # The rubric is a pure function over the data we already have; it stores
    # the decomposed breakdown so analysts can audit (and override) any
    # component via /api/v1/risks/{id}/severity-breakdown.
    from app.services.severity_rubric import score_risk as _rubric_score

    _source_name = None
    _source_tier = None
    _source_rel = None
    if raw_signal:
        _source_name = getattr(raw_signal, "source_name", None) or getattr(raw_signal, "source", None)
        _meta = raw_signal.metadata_json or {}
        _source_tier = _meta.get("source_tier")
        _source_rel = _meta.get("source_reliability")

    # Vertical hint: prefer category_hint when present, then category itself.
    # Maps category → vertical for the rubric (so a credit cluster uses the
    # retail_banking category table).
    _CATEGORY_TO_VERTICAL = {
        "credit": "retail_banking",
        "fraud": "retail_banking",
        "climate": "insurance",
        "cyber": "insurance",
        "market": "insurance",
        "operational": "insurance",
        "model": "insurance",
        "regulatory": "insurance",
    }
    _vertical_hint = _CATEGORY_TO_VERTICAL.get(category_str, "insurance")

    _published = raw_signal.published_at if raw_signal else None
    _rubric = _rubric_score(
        category=category_str,
        title=final_risk_item.get("title"),
        summary=final_risk_item.get("summary"),
        entities=entities_json,
        sentiment=final_risk_item.get("sentiment", 0.0),
        source_tier=_source_tier,
        source_reliability=_source_rel,
        source_name=_source_name,
        regions=_inf.regions,
        published_at=_published,
        vertical=_vertical_hint,
        # Phase C — drives the product-aware retail category adjustment +
        # taxi/minibus entity bump.
        subcategory=final_risk_item.get("subcategory"),
    )

    # Severity = rubric final. Status auto-goes to pending_review for ≥ 8;
    # everything else publishes automatically. Analysts can adjust via the
    # PATCH override endpoint and the audit log captures every change.
    _final_sev = _rubric.final_score
    _status = "pending_review" if _final_sev >= 8 else "auto"

    risk_item = RiskItem(
        id=uuid4(),
        raw_signal_id=raw_signal_id,
        published_at=_published,
        category=category,
        subcategory=final_risk_item.get("subcategory"),
        tags_json=final_risk_item.get("tags", []),
        severity=_final_sev,
        confidence=final_risk_item.get("confidence", 0.7),
        title=final_risk_item.get("title", "Untitled Risk")[:512],
        summary=final_risk_item.get("summary", ""),
        entities_json=entities_json,
        regions_json=_inf.regions,
        sentiment=final_risk_item.get("sentiment", 0.0),
        alert_level=None,  # Set below if alert created
        agent_used=final_risk_item.get("agent_used", "unknown"),
        domain_scores_json=domain_scores,
        domain_impacts_json=domain_impacts,
        severity_breakdown_json=_rubric.to_dict(),
        severity_status=_status,
        processing_metadata={
            "raw_result": {k: v for k, v in final_risk_item.items() if k != "entities"},
            "impact_assessment": impact_assessment,
            "recommended_actions": recommended_actions or [],
            "urgency": urgency,
            # Audit hook: keep the original LLM-derived score so we can
            # compare rubric vs LLM drift after a few hundred signals.
            "llm_severity_hint": final_risk_item.get("severity"),
            **(
                {"category_override": _category_override_applied}
                if _category_override_applied
                else {}
            ),
        },
    )

    db.add(risk_item)
    db.flush()

    # Framework matcher — split internal policies from regulatory frames
    # and run both through the unified matcher (category + subcategory +
    # keyword). Legacy `regulations_json` kept populated for backward
    # compatibility; new consumers should read the split columns.
    try:
        from app.services.framework_matcher import match_frameworks

        matcher_input = {
            "category": category_str,
            "subcategory": final_risk_item.get("subcategory"),
            "title": final_risk_item.get("title", ""),
            "summary": final_risk_item.get("summary", ""),
            "entities": entities,
        }
        matches = match_frameworks(db, matcher_input)
        risk_item.internal_refs_json = matches["internal"] or []
        risk_item.regulatory_refs_json = matches["regulatory"] or []
        # Legacy column — flat list of reg codes (what briefing currently reads).
        risk_item.regulations_json = (
            [m["code"] for m in matches["regulatory"]] or None
        )
        logger.info(
            "framework_matcher_applied",
            risk_id=str(risk_item.id),
            internal_count=len(matches["internal"]),
            regulatory_count=len(matches["regulatory"]),
        )
    except Exception as reg_err:
        logger.warning("framework_matching_failed", error=str(reg_err))

    # 2. Create Alert if needed
    alert_created = False
    if alert_decision:
        try:
            alert_data = json.loads(alert_decision)
        except (json.JSONDecodeError, TypeError):
            alert_data = {}

        if alert_data.get("should_create", False):
            alert_level = alert_data.get("alert_level", "info")
            alert = Alert(
                id=uuid4(),
                risk_item_id=risk_item.id,
                level=alert_level,
                status=AlertStatus.NEW,
                title=alert_data.get("title", risk_item.title)[:512],
                description=alert_data.get("description", risk_item.summary),
            )
            db.add(alert)
            risk_item.alert_level = alert_level
            alert_created = True
            logger.info("alert_created", level=alert_level, risk_id=str(risk_item.id))

            # Create in-app notification for critical/warning alerts
            if alert_level in ("critical", "warning"):
                try:
                    from app.services.notification_service import create_notification_sync
                    create_notification_sync(
                        db=db,
                        notification_type="critical_risk",
                        title=f"{'🔴' if alert_level == 'critical' else '🟡'} {alert_level.title()} Risk: {risk_item.title[:80]}",
                        message=f"Severity {risk_item.severity}/10 — {(risk_item.summary or '')[:200]}",
                        link=f"/risks/{risk_item.id}",
                        reference_id=str(risk_item.id),
                    )
                except Exception as notif_err:
                    logger.warning("notification_create_failed", error=str(notif_err))

    # 3. Mark raw signal as processed
    raw_signal = db.get(RawSignal, raw_signal_id)
    if raw_signal:
        raw_signal.is_processed = True

    db.commit()

    # 4. Optionally store embedding in Qdrant
    qdrant_id = None
    if settings.OPENAI_API_KEY:
        try:
            qdrant_id = _store_embedding(risk_item)
            if qdrant_id:
                risk_item.qdrant_point_id = qdrant_id
                db.commit()
        except Exception as e:
            logger.warning("qdrant_store_failed", error=str(e))

    # 5. Sync to Neo4j knowledge graph
    neo4j_id = None
    try:
        from app.services.graph_service import sync_risk_to_graph, find_correlations

        graph_data = {
            **final_risk_item,
            "raw_signal_id": str(raw_signal_id),
        }
        neo4j_id = sync_risk_to_graph(str(risk_item.id), graph_data)
        if neo4j_id:
            risk_item.neo4j_node_id = neo4j_id
            db.commit()

            # Find and create correlations
            find_correlations(
                str(risk_item.id),
                category_str,
                risk_item.severity,
            )
    except Exception as e:
        logger.warning("neo4j_sync_failed", error=str(e))

    logger.info(
        "risk_persisted",
        risk_id=str(risk_item.id),
        category=category_str,
        severity=risk_item.severity,
        alert_created=alert_created,
    )

    return {
        "risk_item_id": str(risk_item.id),
        "category": category_str,
        "severity": risk_item.severity,
        "alert_created": alert_created,
        "qdrant_id": qdrant_id,
        "neo4j_id": neo4j_id,
    }


def _store_embedding(risk_item: RiskItem) -> str | None:
    """Store risk item embedding in Qdrant."""
    try:
        from app.vector.embeddings import get_embedding
        from app.vector.client import get_qdrant_client
        from qdrant_client.models import PointStruct

        text = f"{risk_item.title}. {risk_item.summary}"
        embedding = get_embedding(text)

        point_id = str(risk_item.id)
        client = get_qdrant_client()
        client.upsert(
            collection_name="risk_signals",
            points=[
                PointStruct(
                    id=point_id,
                    vector=embedding,
                    payload={
                        "risk_item_id": str(risk_item.id),
                        "category": risk_item.category.value,
                        "subcategory": risk_item.subcategory,
                        "tags": risk_item.tags_json or [],
                        "severity": risk_item.severity,
                        "title": risk_item.title,
                        "regions": risk_item.regions_json or [],
                        "entities": [e.get("name", "") for e in (risk_item.entities_json or [])],
                        "alert_level": risk_item.alert_level,
                        "sentiment": risk_item.sentiment,
                    },
                )
            ],
        )
        return point_id
    except Exception as e:
        logger.warning("embedding_store_failed", error=str(e))
        return None

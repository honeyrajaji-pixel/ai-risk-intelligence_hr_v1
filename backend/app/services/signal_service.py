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

    # 1. Create RiskItem
    category_str = final_risk_item.get("category", "operational")
    category = CATEGORY_MAP.get(category_str, RiskCategory.OPERATIONAL)

    entities = final_risk_item.get("entities", [])
    entities_json = [
        {"name": e.get("name", ""), "type": e.get("type", ""), "relevance": e.get("relevance", 0.5)}
        for e in entities
    ] if entities else []

    raw_signal = db.get(RawSignal, raw_signal_id)

    risk_item = RiskItem(
        id=uuid4(),
        raw_signal_id=raw_signal_id,
        published_at=raw_signal.published_at if raw_signal else None,
        category=category,
        subcategory=final_risk_item.get("subcategory"),
        tags_json=final_risk_item.get("tags", []),
        severity=final_risk_item.get("severity", 5),
        confidence=final_risk_item.get("confidence", 0.7),
        title=final_risk_item.get("title", "Untitled Risk")[:512],
        summary=final_risk_item.get("summary", ""),
        entities_json=entities_json,
        regions_json=final_risk_item.get("regions", []),
        sentiment=final_risk_item.get("sentiment", 0.0),
        alert_level=None,  # Set below if alert created
        agent_used=final_risk_item.get("agent_used", "unknown"),
        domain_scores_json=domain_scores,
        domain_impacts_json=domain_impacts,
        processing_metadata={
            "raw_result": {k: v for k, v in final_risk_item.items() if k != "entities"},
            "impact_assessment": impact_assessment,
            "recommended_actions": recommended_actions or [],
            "urgency": urgency,
        },
    )

    db.add(risk_item)
    db.flush()

    # Match regulations based on category/subcategory
    from app.models.regulation import Regulation
    try:
        regs = db.execute(select(Regulation).where(Regulation.is_active == True)).scalars().all()
        matched_codes = []
        for reg in regs:
            cats = reg.applicable_categories or []
            subcats = reg.applicable_subcategories or []
            if category_str in cats or (final_risk_item.get("subcategory") and final_risk_item.get("subcategory") in subcats):
                matched_codes.append(reg.code)
        risk_item.regulations_json = matched_codes if matched_codes else None
    except Exception as reg_err:
        logger.warning("regulation_matching_failed", error=str(reg_err))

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

"""Sync Neo4j graph service for use in Celery tasks and signal processing."""

import structlog
from uuid import uuid4
from datetime import datetime, timezone

from neo4j import GraphDatabase

from app.config import get_settings
from app.graph import queries

logger = structlog.get_logger()
settings = get_settings()


def get_sync_driver():
    """Get a synchronous Neo4j driver."""
    return GraphDatabase.driver(
        settings.NEO4J_URI,
        auth=(settings.NEO4J_USER, settings.NEO4J_PASSWORD),
    )


def sync_risk_to_graph(risk_item_id: str, risk_data: dict) -> str | None:
    """Sync a risk item and its entities/regions to Neo4j.

    Returns the neo4j node ID or None on failure.
    """
    driver = None
    try:
        driver = get_sync_driver()
        with driver.session() as session:
            # 1. Create/merge Risk node
            risk_result = session.run(
                queries.CREATE_RISK_NODE,
                id=risk_item_id,
                title=risk_data.get("title", "")[:200],
                category=risk_data.get("category", "operational"),
                subcategory=risk_data.get("subcategory", ""),
                severity=risk_data.get("severity", 5),
                sentiment=risk_data.get("sentiment", 0.0),
                alert_level=risk_data.get("alert_level", "info"),
                detected_at=datetime.now(timezone.utc).isoformat(),
                summary=risk_data.get("summary", "")[:500],
            )
            risk_result.consume()

            # 2. Create entity nodes and AFFECTS relationships
            for entity in risk_data.get("entities", []):
                entity_name = entity.get("name", "") if isinstance(entity, dict) else str(entity)
                entity_type = entity.get("type", "company") if isinstance(entity, dict) else "company"
                relevance = entity.get("relevance", 0.5) if isinstance(entity, dict) else 0.5

                if not entity_name:
                    continue

                # Create entity node
                session.run(
                    queries.CREATE_ENTITY_NODE,
                    id=str(uuid4()),
                    name=entity_name,
                    type=entity_type,
                ).consume()

                # Link risk → entity
                session.run(
                    queries.RISK_AFFECTS_ENTITY,
                    risk_id=risk_item_id,
                    entity_name=entity_name,
                    impact_score=relevance,
                ).consume()

            # 3. Create region nodes and AFFECTS relationships
            for region in risk_data.get("regions", []):
                if not region:
                    continue

                session.run(queries.CREATE_REGION_NODE, name=region).consume()
                session.run(
                    queries.RISK_AFFECTS_REGION,
                    risk_id=risk_item_id,
                    region_name=region,
                    impact_score=0.5,
                ).consume()

            # 4. Link to source signal if available
            raw_signal_id = risk_data.get("raw_signal_id")
            if raw_signal_id:
                session.run(
                    queries.CREATE_SIGNAL_NODE,
                    id=raw_signal_id,
                    source=risk_data.get("source", "unknown"),
                    title=risk_data.get("signal_title", "")[:200],
                    published_at=datetime.now(timezone.utc).isoformat(),
                ).consume()

                session.run(
                    queries.RISK_ORIGINATES_FROM,
                    risk_id=risk_item_id,
                    signal_id=raw_signal_id,
                    confidence=risk_data.get("confidence", 0.7),
                ).consume()

            logger.info("risk_synced_to_graph", risk_id=risk_item_id)
            return risk_item_id

    except Exception as e:
        logger.warning("graph_sync_failed", risk_id=risk_item_id, error=str(e))
        return None
    finally:
        if driver:
            driver.close()


def find_correlations(risk_item_id: str, category: str, severity: int, limit: int = 5) -> list[dict]:
    """Find correlated risks in the graph based on shared entities."""
    driver = None
    try:
        driver = get_sync_driver()
        with driver.session() as session:
            # Find risks that share entities with this risk
            result = session.run("""
                MATCH (r1:Risk {id: $risk_id})-[:AFFECTS]->(e:Entity)<-[:AFFECTS]-(r2:Risk)
                WHERE r2.id <> $risk_id
                WITH r2, count(e) AS shared_entities, collect(e.name) AS entity_names
                RETURN r2.id AS id, r2.title AS title, r2.category AS category,
                       r2.severity AS severity, shared_entities, entity_names
                ORDER BY shared_entities DESC, r2.severity DESC
                LIMIT $limit
            """, risk_id=risk_item_id, limit=limit)

            correlations = []
            for record in result:
                correlations.append({
                    "risk_id": record["id"],
                    "title": record["title"],
                    "category": record["category"],
                    "severity": record["severity"],
                    "shared_entities": record["shared_entities"],
                    "entity_names": record["entity_names"],
                })

                # Create CORRELATED_WITH relationship
                if record["shared_entities"] >= 2:
                    score = min(1.0, record["shared_entities"] * 0.2)
                    session.run(
                        queries.RISK_CORRELATED_WITH,
                        risk_id_1=risk_item_id,
                        risk_id_2=record["id"],
                        score=score,
                    ).consume()

            return correlations

    except Exception as e:
        logger.warning("correlation_detection_failed", error=str(e))
        return []
    finally:
        if driver:
            driver.close()

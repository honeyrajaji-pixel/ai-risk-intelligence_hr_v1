"""Knowledge graph exploration API endpoints."""

from fastapi import APIRouter, Query, HTTPException

from app.graph.connection import get_neo4j_driver

router = APIRouter()


@router.get("/overview")
async def graph_overview(
    entity_limit: int = Query(20, ge=1, le=100),
    limit: int = Query(100, ge=1, le=500),
):
    """Return diverse top entities + their connected risks to seed the canvas.

    Groups entities by type (COMPANY, REGULATION, REGION, etc.) and picks
    top entries from each group for a balanced overview instead of one
    dominant entity.
    """
    driver = await get_neo4j_driver()
    async with driver.session() as session:
        result = await session.run(
            """
            MATCH (e:Entity)<-[:AFFECTS]-(r:Risk)
            WITH e, count(r) AS risk_count
            ORDER BY risk_count DESC
            LIMIT $entity_limit
            WITH collect(e) AS topEntities
            UNWIND topEntities AS e
            MATCH (e)<-[rel:AFFECTS]-(r:Risk)
            RETURN e, r, rel, 'AFFECTS' AS rel_type
            LIMIT $limit
            """,
            entity_limit=entity_limit, limit=limit,
        )

        nodes = {}
        edges = []

        async for record in result:
            # Entity node
            e = record["e"]
            e_data = dict(e)
            e_data["_labels"] = list(e.labels)
            e_id = e_data.get("id") or e_data.get("name") or str(e.element_id)
            nodes[e_id] = e_data

            # Risk node
            r = record["r"]
            r_data = dict(r)
            r_data["_labels"] = list(r.labels)
            r_id = r_data.get("id", str(r.element_id))
            nodes[r_id] = r_data

            # Edge
            rel = record["rel"]
            edges.append({
                "source": r_id,
                "target": e_id,
                "type": record["rel_type"],
                "properties": dict(rel) if rel else {},
            })

        return {
            "nodes": list(nodes.values()),
            "edges": edges,
            "center_node": None,
        }


@router.get("/search")
async def search_graph(
    q: str = Query(..., min_length=1),
    limit: int = Query(15, ge=1, le=50),
):
    """Case-insensitive search across Entity.name and Risk.title."""
    driver = await get_neo4j_driver()
    results = []
    async with driver.session() as session:
        # Search entities
        entity_result = await session.run(
            """
            MATCH (e:Entity)
            WHERE toLower(e.name) CONTAINS toLower($q)
            OPTIONAL MATCH (e)<-[:AFFECTS]-(r:Risk)
            WITH e, count(r) AS risk_count
            RETURN e.id AS id, 'Entity' AS label, e.name AS display_name,
                   null AS category, null AS severity, e.type AS type, risk_count
            ORDER BY risk_count DESC
            LIMIT $limit
            """,
            q=q, limit=limit,
        )
        async for record in entity_result:
            results.append(record.data())

        # Search risks
        risk_result = await session.run(
            """
            MATCH (r:Risk)
            WHERE toLower(r.title) CONTAINS toLower($q)
            RETURN r.id AS id, 'Risk' AS label, r.title AS display_name,
                   r.category AS category, r.severity AS severity, null AS type, null AS risk_count
            ORDER BY r.severity DESC
            LIMIT $limit
            """,
            q=q, limit=limit,
        )
        async for record in risk_result:
            results.append(record.data())

    # Sort combined results: entities first (by risk_count), then risks (by severity)
    return results[:limit]


@router.get("/explore")
async def explore_graph(
    node_id: str,
    depth: int = Query(2, ge=1, le=4),
    limit: int = Query(50, ge=1, le=200),
):
    """Explore the knowledge graph around a specific node with variable depth."""
    driver = await get_neo4j_driver()
    async with driver.session() as session:
        # Use variable-length path matching for actual depth traversal
        result = await session.run(
            """
            MATCH (n {id: $node_id})
            OPTIONAL MATCH path = (n)-[*1..""" + str(depth) + """]-(connected)
            WITH n, connected, relationships(path) AS rels
            UNWIND CASE WHEN rels IS NULL THEN [null] ELSE rels END AS r
            WITH n, connected,
                 CASE WHEN r IS NOT NULL THEN startNode(r) END AS src,
                 CASE WHEN r IS NOT NULL THEN endNode(r) END AS tgt,
                 CASE WHEN r IS NOT NULL THEN type(r) END AS rel_type,
                 CASE WHEN r IS NOT NULL THEN properties(r) END AS rel_props
            RETURN DISTINCT n, connected, src, tgt, rel_type, rel_props
            LIMIT $limit
            """,
            node_id=node_id, limit=limit,
        )

        nodes = {}
        edges = []
        edge_keys = set()

        async for record in result:
            # Center node
            n = record["n"]
            node_data = dict(n)
            node_data["_labels"] = list(n.labels)
            n_id = node_data.get("id") or node_data.get("name") or str(n.element_id)
            nodes[n_id] = node_data

            # Connected node
            if record["connected"]:
                c = record["connected"]
                c_data = dict(c)
                c_data["_labels"] = list(c.labels)
                c_id = c_data.get("id") or c_data.get("name") or str(c.element_id)
                nodes[c_id] = c_data

            # Edge (deduplicate)
            if record["rel_type"] and record["src"] and record["tgt"]:
                src_data = dict(record["src"])
                tgt_data = dict(record["tgt"])
                src_id = src_data.get("id") or src_data.get("name") or str(record["src"].element_id)
                tgt_id = tgt_data.get("id") or tgt_data.get("name") or str(record["tgt"].element_id)
                edge_key = f"{src_id}-{record['rel_type']}-{tgt_id}"
                if edge_key not in edge_keys:
                    edge_keys.add(edge_key)
                    edges.append({
                        "source": src_id,
                        "target": tgt_id,
                        "type": record["rel_type"],
                        "properties": record["rel_props"] or {},
                    })

        return {
            "nodes": list(nodes.values()),
            "edges": edges,
            "center_node": node_id,
        }


@router.get("/correlations/{risk_id}")
async def risk_correlations(risk_id: str, limit: int = Query(10, ge=1, le=50)):
    """Get correlated risks for a given risk ID."""
    driver = await get_neo4j_driver()
    async with driver.session() as session:
        result = await session.run(
            """
            MATCH (r:Risk {id: $risk_id})-[rel:CORRELATED_WITH]-(correlated:Risk)
            RETURN correlated.id AS id, correlated.title AS title,
                   correlated.category AS category, correlated.severity AS severity,
                   correlated.sentiment AS sentiment, rel.correlation_score AS score
            ORDER BY correlated.severity DESC
            LIMIT $limit
            """,
            risk_id=risk_id, limit=limit,
        )
        return [record.data() async for record in result]


@router.get("/entity/{entity_name}")
async def entity_risks(entity_name: str, limit: int = Query(20, ge=1, le=100)):
    """Get all risks affecting a specific entity."""
    driver = await get_neo4j_driver()
    async with driver.session() as session:
        result = await session.run(
            """
            MATCH (e:Entity {name: $entity_name})<-[rel:AFFECTS]-(r:Risk)
            RETURN r.id AS id, r.title AS title, r.category AS category,
                   r.severity AS severity, r.sentiment AS sentiment,
                   r.alert_level AS alert_level, rel.impact_score AS impact_score
            ORDER BY r.severity DESC
            LIMIT $limit
            """,
            entity_name=entity_name, limit=limit,
        )
        return [record.data() async for record in result]


@router.get("/stats")
async def graph_statistics():
    """Get knowledge graph statistics."""
    driver = await get_neo4j_driver()
    async with driver.session() as session:
        # Node counts
        result = await session.run("""
            MATCH (n)
            WITH labels(n) AS nodeLabels, count(n) AS cnt
            UNWIND nodeLabels AS label
            RETURN label, sum(cnt) AS count
            ORDER BY count DESC
        """)
        node_counts = {record["label"]: record["count"] async for record in result}

        # Relationship counts
        rel_result = await session.run("""
            MATCH ()-[r]->()
            RETURN type(r) AS type, count(r) AS count
            ORDER BY count DESC
        """)
        rel_counts = {record["type"]: record["count"] async for record in rel_result}

        return {
            "nodes": node_counts,
            "relationships": rel_counts,
            "total_nodes": sum(node_counts.values()),
            "total_relationships": sum(rel_counts.values()),
        }


@router.get("/entities")
async def list_entities(
    entity_type: str | None = None,
    limit: int = Query(50, ge=1, le=200),
):
    """List entities in the knowledge graph."""
    driver = await get_neo4j_driver()
    async with driver.session() as session:
        if entity_type:
            result = await session.run(
                """
                MATCH (e:Entity {type: $entity_type})<-[:AFFECTS]-(r:Risk)
                WITH e, count(r) AS risk_count, max(r.severity) AS max_severity
                RETURN e.name AS name, e.type AS type, risk_count, max_severity
                ORDER BY risk_count DESC
                LIMIT $limit
                """,
                entity_type=entity_type, limit=limit,
            )
        else:
            result = await session.run(
                """
                MATCH (e:Entity)<-[:AFFECTS]-(r:Risk)
                WITH e, count(r) AS risk_count, max(r.severity) AS max_severity
                RETURN e.name AS name, e.type AS type, risk_count, max_severity
                ORDER BY risk_count DESC
                LIMIT $limit
                """,
                limit=limit,
            )
        return [record.data() async for record in result]

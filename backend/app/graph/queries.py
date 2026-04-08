"""Cypher query templates for knowledge graph operations."""

# Node creation
CREATE_RISK_NODE = """
MERGE (r:Risk {id: $id})
SET r.title = $title,
    r.category = $category,
    r.subcategory = $subcategory,
    r.severity = $severity,
    r.sentiment = $sentiment,
    r.alert_level = $alert_level,
    r.detected_at = datetime($detected_at),
    r.summary = $summary
RETURN r
"""

CREATE_ENTITY_NODE = """
MERGE (e:Entity {name: $name})
SET e.id = $id, e.type = $type
RETURN e
"""

CREATE_REGION_NODE = """
MERGE (r:Region {name: $name})
RETURN r
"""

CREATE_SIGNAL_NODE = """
MERGE (s:Signal {id: $id})
SET s.source = $source,
    s.title = $title,
    s.published_at = datetime($published_at)
RETURN s
"""

# Relationships
RISK_AFFECTS_ENTITY = """
MATCH (r:Risk {id: $risk_id}), (e:Entity {name: $entity_name})
MERGE (r)-[rel:AFFECTS]->(e)
SET rel.impact_score = $impact_score
RETURN rel
"""

RISK_AFFECTS_REGION = """
MATCH (r:Risk {id: $risk_id}), (reg:Region {name: $region_name})
MERGE (r)-[rel:AFFECTS]->(reg)
SET rel.impact_score = $impact_score
RETURN rel
"""

RISK_ORIGINATES_FROM = """
MATCH (r:Risk {id: $risk_id}), (s:Signal {id: $signal_id})
MERGE (r)-[rel:ORIGINATES_FROM]->(s)
SET rel.confidence = $confidence
RETURN rel
"""

RISK_CORRELATED_WITH = """
MATCH (r1:Risk {id: $risk_id_1}), (r2:Risk {id: $risk_id_2})
MERGE (r1)-[rel:CORRELATED_WITH]->(r2)
SET rel.correlation_score = $score, rel.detected_at = datetime()
RETURN rel
"""

# Exploration queries
EXPLORE_SUBGRAPH = """
MATCH (n {id: $node_id})-[r*1..$depth]-(connected)
RETURN n, r, connected
LIMIT $limit
"""

GET_RISK_CORRELATIONS = """
MATCH (r:Risk {id: $risk_id})-[:CORRELATED_WITH]-(correlated:Risk)
RETURN correlated
ORDER BY correlated.severity DESC
LIMIT $limit
"""

GET_ENTITY_RISKS = """
MATCH (e:Entity {name: $entity_name})<-[:AFFECTS]-(r:Risk)
RETURN r
ORDER BY r.severity DESC, r.detected_at DESC
LIMIT $limit
"""

GRAPH_STATS = """
MATCH (n)
WITH labels(n) AS nodeLabels, count(n) AS cnt
UNWIND nodeLabels AS label
RETURN label, sum(cnt) AS count
ORDER BY count DESC
"""

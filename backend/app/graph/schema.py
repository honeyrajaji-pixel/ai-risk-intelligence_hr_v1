from neo4j import AsyncDriver

SCHEMA_QUERIES = [
    "CREATE CONSTRAINT risk_id IF NOT EXISTS FOR (r:Risk) REQUIRE r.id IS UNIQUE",
    "CREATE CONSTRAINT entity_id IF NOT EXISTS FOR (e:Entity) REQUIRE e.id IS UNIQUE",
    "CREATE CONSTRAINT region_name IF NOT EXISTS FOR (r:Region) REQUIRE r.name IS UNIQUE",
    "CREATE CONSTRAINT regulation_id IF NOT EXISTS FOR (r:Regulation) REQUIRE r.id IS UNIQUE",
    "CREATE CONSTRAINT industry_name IF NOT EXISTS FOR (i:Industry) REQUIRE i.name IS UNIQUE",
    "CREATE CONSTRAINT signal_id IF NOT EXISTS FOR (s:Signal) REQUIRE s.id IS UNIQUE",
    "CREATE INDEX risk_category IF NOT EXISTS FOR (r:Risk) ON (r.category)",
    "CREATE INDEX risk_severity IF NOT EXISTS FOR (r:Risk) ON (r.severity)",
    "CREATE INDEX risk_detected_at IF NOT EXISTS FOR (r:Risk) ON (r.detected_at)",
    "CREATE INDEX entity_name IF NOT EXISTS FOR (e:Entity) ON (e.name)",
]


async def init_neo4j_schema(driver: AsyncDriver):
    """Initialize Neo4j schema constraints and indexes."""
    async with driver.session() as session:
        for query in SCHEMA_QUERIES:
            await session.run(query)

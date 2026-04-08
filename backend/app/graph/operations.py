"""CRUD operations for Neo4j knowledge graph."""

from neo4j import AsyncDriver

from app.graph import queries


async def create_risk_node(driver: AsyncDriver, **kwargs):
    async with driver.session() as session:
        result = await session.run(queries.CREATE_RISK_NODE, **kwargs)
        return await result.single()


async def create_entity_node(driver: AsyncDriver, **kwargs):
    async with driver.session() as session:
        result = await session.run(queries.CREATE_ENTITY_NODE, **kwargs)
        return await result.single()


async def create_region_node(driver: AsyncDriver, name: str):
    async with driver.session() as session:
        result = await session.run(queries.CREATE_REGION_NODE, name=name)
        return await result.single()


async def create_signal_node(driver: AsyncDriver, **kwargs):
    async with driver.session() as session:
        result = await session.run(queries.CREATE_SIGNAL_NODE, **kwargs)
        return await result.single()


async def link_risk_to_entity(driver: AsyncDriver, risk_id: str, entity_name: str, impact_score: float = 0.5):
    async with driver.session() as session:
        result = await session.run(
            queries.RISK_AFFECTS_ENTITY,
            risk_id=risk_id, entity_name=entity_name, impact_score=impact_score,
        )
        return await result.single()


async def link_risk_to_region(driver: AsyncDriver, risk_id: str, region_name: str, impact_score: float = 0.5):
    async with driver.session() as session:
        result = await session.run(
            queries.RISK_AFFECTS_REGION,
            risk_id=risk_id, region_name=region_name, impact_score=impact_score,
        )
        return await result.single()


async def link_risk_to_signal(driver: AsyncDriver, risk_id: str, signal_id: str, confidence: float):
    async with driver.session() as session:
        result = await session.run(
            queries.RISK_ORIGINATES_FROM,
            risk_id=risk_id, signal_id=signal_id, confidence=confidence,
        )
        return await result.single()


async def get_risk_correlations(driver: AsyncDriver, risk_id: str, limit: int = 10):
    async with driver.session() as session:
        result = await session.run(queries.GET_RISK_CORRELATIONS, risk_id=risk_id, limit=limit)
        return [record["correlated"] async for record in result]


async def get_entity_risks(driver: AsyncDriver, entity_name: str, limit: int = 20):
    async with driver.session() as session:
        result = await session.run(queries.GET_ENTITY_RISKS, entity_name=entity_name, limit=limit)
        return [record["r"] async for record in result]


async def get_graph_stats(driver: AsyncDriver):
    async with driver.session() as session:
        result = await session.run(queries.GRAPH_STATS)
        return {record["label"]: record["count"] async for record in result}

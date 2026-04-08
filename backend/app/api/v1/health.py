from fastapi import APIRouter

from app.core.database import async_engine
from app.core.redis import get_redis
from app.graph.connection import get_neo4j_driver
from app.vector.client import get_qdrant_client

router = APIRouter()


@router.get("/health")
async def health_check():
    status = {"status": "healthy", "services": {}}

    # PostgreSQL
    try:
        async with async_engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        status["services"]["postgres"] = "connected"
    except Exception as e:
        status["services"]["postgres"] = f"error: {str(e)}"
        status["status"] = "degraded"

    # Redis
    try:
        redis = await get_redis()
        await redis.ping()
        status["services"]["redis"] = "connected"
    except Exception as e:
        status["services"]["redis"] = f"error: {str(e)}"
        status["status"] = "degraded"

    # Neo4j
    try:
        driver = await get_neo4j_driver()
        async with driver.session() as session:
            await session.run("RETURN 1")
        status["services"]["neo4j"] = "connected"
    except Exception as e:
        status["services"]["neo4j"] = f"error: {str(e)}"
        status["status"] = "degraded"

    # Qdrant
    try:
        client = get_qdrant_client()
        client.get_collections()
        status["services"]["qdrant"] = "connected"
    except Exception as e:
        status["services"]["qdrant"] = f"error: {str(e)}"
        status["status"] = "degraded"

    return status


# Need this import at top level for the SQL text
from sqlalchemy import text

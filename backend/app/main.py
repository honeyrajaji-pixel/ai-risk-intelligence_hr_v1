from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.api.v1.router import api_router
from app.graph.connection import get_neo4j_driver, close_neo4j_driver
from app.graph.schema import init_neo4j_schema
from app.vector.client import get_qdrant_client
from app.vector.collections import init_collections

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    # Initialize Neo4j schema
    try:
        driver = await get_neo4j_driver()
        await init_neo4j_schema(driver)
    except Exception as e:
        print(f"Warning: Neo4j initialization failed: {e}")

    # Initialize Qdrant collections
    try:
        client = get_qdrant_client()
        init_collections(client)
    except Exception as e:
        print(f"Warning: Qdrant initialization failed: {e}")

    yield

    # Shutdown
    await close_neo4j_driver()


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

# CORS — allow any localhost port so Claude Preview auto-assigned ports work
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"http://localhost(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API routes
app.include_router(api_router)


@app.get("/")
async def root():
    return {"name": settings.APP_NAME, "version": settings.APP_VERSION}

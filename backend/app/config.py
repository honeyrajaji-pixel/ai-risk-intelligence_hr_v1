from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    # App
    APP_NAME: str = "AI Risk Intelligence Platform"
    APP_VERSION: str = "0.1.0"
    DEBUG: bool = True

    # PostgreSQL
    DATABASE_URL: str = "postgresql+asyncpg://arip_user:arip_dev_password@localhost:5432/ai_risk_intelligence"
    DATABASE_URL_SYNC: str = "postgresql://arip_user:arip_dev_password@localhost:5432/ai_risk_intelligence"

    # Redis
    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/1"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/2"

    # Neo4j
    NEO4J_URI: str = "bolt://localhost:7687"
    NEO4J_USER: str = "neo4j"
    NEO4J_PASSWORD: str = "arip_dev_password"

    # Qdrant
    QDRANT_HOST: str = "localhost"
    QDRANT_PORT: int = 6333

    # OpenAI
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL_COMPLEX: str = "gpt-4o"
    OPENAI_MODEL_BULK: str = "gpt-4o-mini"
    OPENAI_EMBEDDING_MODEL: str = "text-embedding-3-small"

    # NewsAPI
    NEWSAPI_KEY: str = ""

    # Authentication
    JWT_SECRET_KEY: str = "change-me-in-production-use-a-real-secret"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRY_MINUTES: int = 480  # 8 hours

    # Signal ingestion
    MAX_SIGNAL_AGE_DAYS: int = 90  # Reject signals published older than this

    model_config = {"env_file": ("../.env", ".env"), "extra": "ignore"}


@lru_cache
def get_settings() -> Settings:
    return Settings()

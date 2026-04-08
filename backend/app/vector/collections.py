from qdrant_client import QdrantClient
from qdrant_client.models import Distance, VectorParams

RISK_SIGNALS_COLLECTION = "risk_signals"
DOCUMENTS_COLLECTION = "documents"
VECTOR_SIZE = 1536  # text-embedding-3-small


def init_collections(client: QdrantClient):
    """Create Qdrant collections if they don't exist."""
    existing = {c.name for c in client.get_collections().collections}

    if RISK_SIGNALS_COLLECTION not in existing:
        client.create_collection(
            collection_name=RISK_SIGNALS_COLLECTION,
            vectors_config=VectorParams(size=VECTOR_SIZE, distance=Distance.COSINE),
        )

    if DOCUMENTS_COLLECTION not in existing:
        client.create_collection(
            collection_name=DOCUMENTS_COLLECTION,
            vectors_config=VectorParams(size=VECTOR_SIZE, distance=Distance.COSINE),
        )

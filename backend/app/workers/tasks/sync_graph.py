from app.workers.celery_app import celery_app


@celery_app.task(name="app.workers.tasks.sync_graph.sync_graph")
def sync_graph():
    """Batch sync processed risks to Neo4j knowledge graph."""
    # TODO: Implement in Phase 4
    return {"status": "not_implemented"}

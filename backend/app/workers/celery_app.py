from celery import Celery
from celery.schedules import crontab

from app.config import get_settings

settings = get_settings()

celery_app = Celery(
    "ai_risk_intelligence",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
    include=[
        "app.workers.tasks.ingest_rss",
        "app.workers.tasks.ingest_newsapi",
        "app.workers.tasks.process_signal",
        "app.workers.tasks.generate_digest",
        "app.workers.tasks.generate_briefing",
        "app.workers.tasks.pipeline_tasks",
        "app.workers.tasks.data_retention",
        "app.workers.tasks.dedupe_risks",
        "app.workers.tasks.macro_tasks",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
)

# Auto-discover tasks
celery_app.autodiscover_tasks(["app.workers.tasks"])

# Beat schedule — automated pipeline
celery_app.conf.beat_schedule = {
    # Ingestion: fetch new signals from external sources
    "ingest-rss-every-30-min": {
        "task": "app.workers.tasks.ingest_rss.ingest_all_rss_feeds",
        "schedule": 1800.0,  # 30 minutes
    },
    "ingest-newsapi-every-hour": {
        "task": "app.workers.tasks.ingest_newsapi.ingest_newsapi",
        "schedule": 3600.0,  # 1 hour
    },
    # Processing: auto-process unprocessed signals through AI pipeline
    "process-unprocessed-signals": {
        "task": "app.workers.tasks.process_signal.process_unprocessed_batch",
        "schedule": 600.0,  # Every 10 minutes
        "args": [10],       # batch_size
    },
    # Digest: generate daily summary at 6:00 AM UTC
    "generate-daily-digest": {
        "task": "app.workers.tasks.generate_digest.generate_daily_digest_task",
        "schedule": crontab(hour=6, minute=0),
    },
    # Briefing: generate intelligence briefing at 6:30 AM UTC (after digest)
    "generate-daily-briefing": {
        "task": "app.workers.tasks.generate_briefing.generate_daily_briefing_task",
        "schedule": crontab(hour=6, minute=30),
    },
    # Data retention: clean up old data daily at midnight UTC
    "enforce-data-retention": {
        "task": "app.workers.tasks.data_retention.enforce_retention_policy",
        "schedule": crontab(hour=0, minute=0),
    },
    # Dedup: collapse risk_items that collide on raw_signal_id.
    # Runs AFTER retention so the two can't race.
    "dedupe-duplicate-risks": {
        "task": "app.workers.tasks.dedupe_risks.cleanup_duplicate_risks",
        "schedule": crontab(hour=1, minute=0),
    },
    # Macro shock simulator: refresh latest market data daily at 06:30 UTC
    "refresh-macro-series-daily": {
        "task": "app.workers.tasks.macro_tasks.refresh_macro_series",
        "schedule": crontab(hour=6, minute=30),
        "args": [10],  # lookback_days
    },
    # Re-fit elasticities weekly (Sundays 02:00 UTC)
    "fit-macro-links-weekly": {
        "task": "app.workers.tasks.macro_tasks.fit_macro_links_task",
        "schedule": crontab(hour=2, minute=0, day_of_week=0),
    },
}

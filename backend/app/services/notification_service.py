"""Notification service — create in-app notifications for key events."""

import structlog
from sqlalchemy.orm import Session

from app.models.notification import Notification, NotificationType

logger = structlog.get_logger()


def create_notification_sync(
    db: Session,
    notification_type: str,
    title: str,
    message: str,
    link: str | None = None,
    reference_id: str | None = None,
) -> Notification:
    """Create a notification (sync — for use in Celery tasks and sync services)."""
    type_map = {
        "critical_risk": NotificationType.CRITICAL_RISK,
        "pipeline_failure": NotificationType.PIPELINE_FAILURE,
        "digest_ready": NotificationType.DIGEST_READY,
        "system_alert": NotificationType.SYSTEM_ALERT,
    }

    notif = Notification(
        type=type_map.get(notification_type, NotificationType.SYSTEM_ALERT),
        title=title[:256],
        message=message[:2000],
        link=link,
        reference_id=reference_id,
    )
    db.add(notif)
    db.flush()

    logger.info(
        "notification_created",
        type=notification_type,
        title=title[:80],
        id=notif.id,
    )
    return notif

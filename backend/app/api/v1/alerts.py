from uuid import UUID
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select, func, cast, String
from sqlalchemy.ext.asyncio import AsyncSession
import structlog

from app.core.database import get_db
from app.core.auth import get_current_user
from app.models.alert import Alert, AlertStatus
from app.models.audit_log import AuditLog
from app.models.notification import Notification, NotificationType
from app.models.risk import RiskItem
from app.models.user import User

logger = structlog.get_logger()

router = APIRouter()


class AlertUpdate(BaseModel):
    status: AlertStatus | None = None
    acknowledged_by: str | None = None


async def _create_notification_async(
    db: AsyncSession,
    notification_type: NotificationType,
    title: str,
    message: str,
    link: str | None = None,
    reference_id: str | None = None,
) -> Notification:
    """Create a notification (async — for use in FastAPI endpoints)."""
    notif = Notification(
        type=notification_type,
        title=title[:256],
        message=message[:2000],
        link=link,
        reference_id=reference_id,
    )
    db.add(notif)
    await db.flush()
    return notif


@router.get("")
async def list_alerts(
    level: str | None = None,
    status: AlertStatus | None = None,
    region: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    query = select(Alert).order_by(Alert.created_at.desc())
    if level:
        query = query.where(Alert.level == level)
    if status:
        query = query.where(Alert.status == status)
    if region:
        from app.services.region_filter import apply_region_filter
        query = apply_region_filter(
            query.join(RiskItem, Alert.risk_item_id == RiskItem.id),
            RiskItem, region
        )

    count_query = select(func.count()).select_from(query.subquery())
    total = (await db.execute(count_query)).scalar()

    query = query.offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(query)
    alerts = result.scalars().all()

    return {"items": alerts, "total": total, "page": page, "page_size": page_size}


@router.get("/count")
async def alert_counts(
    region: str | None = None,
    db: AsyncSession = Depends(get_db),
):
    query = (
        select(Alert.level, func.count(Alert.id))
        .where(Alert.status == AlertStatus.NEW)
    )
    if region:
        from app.services.region_filter import apply_region_filter
        query = apply_region_filter(
            query.join(RiskItem, Alert.risk_item_id == RiskItem.id),
            RiskItem, region
        )
    query = query.group_by(Alert.level)
    result = await db.execute(query)
    return {row[0]: row[1] for row in result.all()}


@router.patch("/{alert_id}")
async def update_alert(
    alert_id: UUID,
    update: AlertUpdate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
):
    result = await db.execute(select(Alert).where(Alert.id == alert_id))
    alert = result.scalar_one_or_none()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")

    previous_status = alert.status.value if alert.status else "unknown"
    new_status = update.status
    action_description = ""

    if new_status is not None and new_status != alert.status:
        alert.status = new_status

        # ── Status-specific side effects ──────────────────────────

        if new_status == AlertStatus.ACKNOWLEDGED:
            alert.acknowledged_by = update.acknowledged_by or "system"
            action_description = f"Alert acknowledged by {alert.acknowledged_by}"

            await _create_notification_async(
                db,
                NotificationType.SYSTEM_ALERT,
                f"Alert Acknowledged: {alert.title[:80]}",
                f"{alert.acknowledged_by} acknowledged alert '{alert.title}'. Level: {alert.level}.",
                link=f"/alerts",
                reference_id=str(alert.id),
            )

        elif new_status == AlertStatus.INVESTIGATING:
            action_description = "Investigation started"

            await _create_notification_async(
                db,
                NotificationType.SYSTEM_ALERT,
                f"Investigation Started: {alert.title[:80]}",
                f"Alert '{alert.title}' is now under active investigation.",
                link=f"/alerts",
                reference_id=str(alert.id),
            )

        elif new_status == AlertStatus.ESCALATED:
            action_description = "Alert escalated"

            # Bump linked risk severity by +1 (max 10) and set alert_level to critical
            if alert.risk_item_id:
                risk_result = await db.execute(
                    select(RiskItem).where(RiskItem.id == alert.risk_item_id)
                )
                risk = risk_result.scalar_one_or_none()
                if risk:
                    old_severity = risk.severity
                    risk.severity = min(risk.severity + 1, 10)
                    risk.alert_level = "critical"
                    action_description = (
                        f"Alert escalated — linked risk severity bumped "
                        f"from {old_severity} to {risk.severity}/10"
                    )

            await _create_notification_async(
                db,
                NotificationType.CRITICAL_RISK,
                f"🚨 Alert Escalated: {alert.title[:80]}",
                f"Alert '{alert.title}' has been escalated to critical. "
                f"Linked risk severity has been increased. Immediate attention required.",
                link=f"/alerts",
                reference_id=str(alert.id),
            )

        elif new_status == AlertStatus.RESOLVED:
            action_description = "Alert resolved"

            await _create_notification_async(
                db,
                NotificationType.SYSTEM_ALERT,
                f"Alert Resolved: {alert.title[:80]}",
                f"Alert '{alert.title}' has been marked as resolved.",
                link=f"/alerts",
                reference_id=str(alert.id),
            )

        elif new_status == AlertStatus.NEW:
            # Reopening an alert
            alert.acknowledged_by = None
            action_description = "Alert reopened"

            await _create_notification_async(
                db,
                NotificationType.SYSTEM_ALERT,
                f"Alert Reopened: {alert.title[:80]}",
                f"Alert '{alert.title}' has been reopened and requires attention.",
                link=f"/alerts",
                reference_id=str(alert.id),
            )

        logger.info(
            "alert_status_changed",
            alert_id=str(alert_id),
            previous_status=previous_status,
            new_status=new_status.value,
            action=action_description,
        )

    elif update.acknowledged_by is not None:
        alert.acknowledged_by = update.acknowledged_by

    # Audit log for alert mutations
    if action_description:
        audit = AuditLog(
            user_id=current_user.id if current_user else None,
            user_email=current_user.email if current_user else update.acknowledged_by,
            action="alert_status_change",
            resource_type="alert",
            resource_id=str(alert_id),
            details={
                "previous_status": previous_status,
                "new_status": new_status.value if new_status else None,
                "description": action_description,
            },
            ip_address=request.client.host if request.client else None,
        )
        db.add(audit)

    await db.commit()
    await db.refresh(alert)

    return {
        "alert": alert,
        "action": action_description,
        "previous_status": previous_status,
    }

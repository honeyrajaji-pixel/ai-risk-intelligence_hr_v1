"""Notification management API — list, read, dismiss notifications."""

import structlog
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.notification import Notification

logger = structlog.get_logger()
router = APIRouter()


@router.get("/unread-count")
async def unread_count(db: AsyncSession = Depends(get_db)):
    """Get the count of unread notifications (for badge display)."""
    count = (await db.execute(
        select(func.count(Notification.id)).where(Notification.is_read == False)  # noqa: E712
    )).scalar() or 0
    return {"count": count}


@router.get("")
async def list_notifications(
    unread_only: bool = False,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
):
    """List notifications, newest first."""
    query = select(Notification)
    count_query = select(func.count(Notification.id))

    if unread_only:
        query = query.where(Notification.is_read == False)  # noqa: E712
        count_query = count_query.where(Notification.is_read == False)  # noqa: E712

    total = (await db.execute(count_query)).scalar() or 0
    query = query.order_by(Notification.created_at.desc())
    query = query.offset((page - 1) * page_size).limit(page_size)
    items = (await db.execute(query)).scalars().all()

    return {
        "items": [
            {
                "id": n.id,
                "type": n.type.value,
                "title": n.title,
                "message": n.message,
                "is_read": n.is_read,
                "link": n.link,
                "reference_id": n.reference_id,
                "created_at": n.created_at.isoformat() if n.created_at else None,
            }
            for n in items
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.patch("/{notification_id}/read")
async def mark_as_read(notification_id: str, db: AsyncSession = Depends(get_db)):
    """Mark a single notification as read."""
    notif = await db.get(Notification, notification_id)
    if not notif:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Notification not found")
    notif.is_read = True
    await db.commit()
    return {"status": "read"}


@router.post("/mark-all-read")
async def mark_all_read(db: AsyncSession = Depends(get_db)):
    """Mark all notifications as read."""
    await db.execute(
        update(Notification).where(Notification.is_read == False).values(is_read=True)  # noqa: E712
    )
    await db.commit()
    return {"status": "all_read"}

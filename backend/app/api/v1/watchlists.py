from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, func, cast, String
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.watchlist import Watchlist
from app.models.risk import RiskItem

router = APIRouter()


class WatchlistCreate(BaseModel):
    name: str
    regions_json: list[str] | None = None
    entities_json: list[str] | None = None
    categories_json: list[str] | None = None


class WatchlistUpdate(BaseModel):
    name: str | None = None
    regions_json: list[str] | None = None
    entities_json: list[str] | None = None
    categories_json: list[str] | None = None


@router.get("")
async def list_watchlists(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Watchlist).order_by(Watchlist.created_at.desc()))
    return result.scalars().all()


@router.get("/{watchlist_id}")
async def get_watchlist(watchlist_id: UUID, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Watchlist).where(Watchlist.id == watchlist_id))
    wl = result.scalar_one_or_none()
    if not wl:
        raise HTTPException(status_code=404, detail="Watchlist not found")
    return wl


@router.post("")
async def create_watchlist(data: WatchlistCreate, db: AsyncSession = Depends(get_db)):
    wl = Watchlist(
        name=data.name,
        regions_json=data.regions_json,
        entities_json=data.entities_json,
        categories_json=data.categories_json,
    )
    db.add(wl)
    await db.commit()
    await db.refresh(wl)
    return wl


@router.patch("/{watchlist_id}")
async def update_watchlist(watchlist_id: UUID, data: WatchlistUpdate, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Watchlist).where(Watchlist.id == watchlist_id))
    wl = result.scalar_one_or_none()
    if not wl:
        raise HTTPException(status_code=404, detail="Watchlist not found")
    if data.name is not None:
        wl.name = data.name
    if data.regions_json is not None:
        wl.regions_json = data.regions_json
    if data.entities_json is not None:
        wl.entities_json = data.entities_json
    if data.categories_json is not None:
        wl.categories_json = data.categories_json
    await db.commit()
    await db.refresh(wl)
    return wl


@router.delete("/{watchlist_id}")
async def delete_watchlist(watchlist_id: UUID, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Watchlist).where(Watchlist.id == watchlist_id))
    wl = result.scalar_one_or_none()
    if not wl:
        raise HTTPException(status_code=404, detail="Watchlist not found")
    await db.delete(wl)
    await db.commit()
    return {"message": "Deleted"}


@router.get("/{watchlist_id}/summary")
async def watchlist_summary(watchlist_id: UUID, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Watchlist).where(Watchlist.id == watchlist_id))
    wl = result.scalar_one_or_none()
    if not wl:
        raise HTTPException(status_code=404, detail="Watchlist not found")

    # Count matching risks
    query = select(func.count(RiskItem.id))
    if wl.regions_json:
        for region in wl.regions_json:
            query = query.where(cast(RiskItem.regions_json, String).contains(region))
    if wl.categories_json:
        from app.models.risk import RiskCategory
        query = query.where(RiskItem.category.in_([c for c in wl.categories_json]))

    total = (await db.execute(query)).scalar() or 0

    return {"watchlist_id": str(wl.id), "name": wl.name, "matching_risks": total}

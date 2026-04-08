"""Data source management API routes."""

from datetime import datetime, timezone
from uuid import UUID

import structlog
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.source import DataSource
from app.schemas.source import (
    DataSourceCreate,
    DataSourceUpdate,
    DataSourceResponse,
    DataSourceList,
)

logger = structlog.get_logger()
router = APIRouter()


@router.get("", response_model=DataSourceList)
async def list_sources(
    source_type: str | None = None,
    is_active: bool | None = None,
    db: AsyncSession = Depends(get_db),
):
    """List all data sources, with optional filters."""
    query = select(DataSource)
    count_query = select(func.count(DataSource.id))

    if source_type:
        query = query.where(DataSource.source_type == source_type)
        count_query = count_query.where(DataSource.source_type == source_type)
    if is_active is not None:
        query = query.where(DataSource.is_active == is_active)
        count_query = count_query.where(DataSource.is_active == is_active)

    total = (await db.execute(count_query)).scalar() or 0
    query = query.order_by(DataSource.name)
    sources = (await db.execute(query)).scalars().all()

    return DataSourceList(sources=sources, total=total)


@router.get("/{source_id}", response_model=DataSourceResponse)
async def get_source(source_id: UUID, db: AsyncSession = Depends(get_db)):
    """Get a single data source."""
    source = await db.get(DataSource, source_id)
    if not source:
        raise HTTPException(status_code=404, detail="Source not found")
    return source


@router.post("", response_model=DataSourceResponse, status_code=201)
async def create_source(body: DataSourceCreate, db: AsyncSession = Depends(get_db)):
    """Create a new data source."""
    # Check for duplicate name
    existing = await db.execute(
        select(DataSource).where(DataSource.name == body.name)
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail=f"Source with name '{body.name}' already exists")

    source = DataSource(
        name=body.name,
        source_type=body.source_type,
        url=body.url,
        is_active=body.is_active,
        fetch_interval_minutes=body.fetch_interval_minutes,
        config_json=body.config_json,
    )
    db.add(source)
    await db.commit()
    await db.refresh(source)

    logger.info("data_source_created", source_id=str(source.id), name=source.name)
    return source


@router.patch("/{source_id}", response_model=DataSourceResponse)
async def update_source(
    source_id: UUID,
    body: DataSourceUpdate,
    db: AsyncSession = Depends(get_db),
):
    """Update a data source (partial update)."""
    source = await db.get(DataSource, source_id)
    if not source:
        raise HTTPException(status_code=404, detail="Source not found")

    update_data = body.model_dump(exclude_unset=True)

    # If renaming, check for duplicate name
    if "name" in update_data and update_data["name"] != source.name:
        existing = await db.execute(
            select(DataSource).where(DataSource.name == update_data["name"])
        )
        if existing.scalar_one_or_none():
            raise HTTPException(
                status_code=409,
                detail=f"Source with name '{update_data['name']}' already exists",
            )

    for field, value in update_data.items():
        setattr(source, field, value)

    await db.commit()
    await db.refresh(source)

    logger.info("data_source_updated", source_id=str(source_id), fields=list(update_data.keys()))
    return source


@router.delete("/{source_id}", status_code=204)
async def delete_source(source_id: UUID, db: AsyncSession = Depends(get_db)):
    """Delete a data source."""
    source = await db.get(DataSource, source_id)
    if not source:
        raise HTTPException(status_code=404, detail="Source not found")

    await db.delete(source)
    await db.commit()

    logger.info("data_source_deleted", source_id=str(source_id), name=source.name)
    return None


@router.post("/seed", response_model=DataSourceList)
async def seed_sources(db: AsyncSession = Depends(get_db)):
    """Seed database with the default hardcoded RSS feeds. Skips any that already exist by name."""
    from app.ingestion.sources import ALL_FEEDS

    created = []
    for feed in ALL_FEEDS:
        existing = await db.execute(
            select(DataSource).where(DataSource.name == feed.name)
        )
        if existing.scalar_one_or_none():
            continue

        source = DataSource(
            name=feed.name,
            source_type=feed.source_type.value,
            url=feed.url,
            is_active=True,
            fetch_interval_minutes=30,
            config_json={"category_hint": feed.category_hint},
        )
        db.add(source)
        created.append(source)

    if created:
        await db.commit()
        for s in created:
            await db.refresh(s)
        logger.info("data_sources_seeded", count=len(created))

    # Return all sources
    all_sources = (await db.execute(select(DataSource).order_by(DataSource.name))).scalars().all()
    return DataSourceList(sources=all_sources, total=len(all_sources))


@router.patch("/{source_id}/toggle", response_model=DataSourceResponse)
async def toggle_source(source_id: UUID, db: AsyncSession = Depends(get_db)):
    """Toggle a data source's active state."""
    source = await db.get(DataSource, source_id)
    if not source:
        raise HTTPException(status_code=404, detail="Source not found")

    source.is_active = not source.is_active
    await db.commit()
    await db.refresh(source)

    logger.info("data_source_toggled", source_id=str(source_id), is_active=source.is_active)
    return source

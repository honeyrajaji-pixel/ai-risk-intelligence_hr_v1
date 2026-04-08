from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.models.domain import Domain, DomainMicroVariable

router = APIRouter()

@router.get("")
async def list_domains(db: AsyncSession = Depends(get_db)):
    """List all active domains with their micro variables."""
    result = await db.execute(select(Domain).where(Domain.is_active == True).order_by(Domain.name))
    domains = result.scalars().all()
    return [
        {
            "id": str(d.id), "slug": d.slug, "name": d.name,
            "description": d.description, "is_active": d.is_active,
            "variable_count": len(d.variables) if d.variables else 0,
            "variables": [
                {"slug": v.slug, "name": v.name, "description": v.description, "category": v.category, "is_seed": v.is_seed}
                for v in (d.variables or [])
            ],
        }
        for d in domains
    ]

@router.get("/{slug}")
async def get_domain(slug: str, db: AsyncSession = Depends(get_db)):
    """Get a single domain with its micro variables."""
    result = await db.execute(select(Domain).where(Domain.slug == slug))
    domain = result.scalar_one_or_none()
    if not domain:
        raise HTTPException(status_code=404, detail="Domain not found")
    return {
        "id": str(domain.id), "slug": domain.slug, "name": domain.name,
        "description": domain.description, "is_active": domain.is_active,
        "variables": [
            {"id": str(v.id), "slug": v.slug, "name": v.name, "description": v.description,
             "category": v.category, "is_seed": v.is_seed}
            for v in (domain.variables or [])
        ],
    }

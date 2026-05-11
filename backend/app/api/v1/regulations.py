from fastapi import APIRouter, Depends
from sqlalchemy import select, func, cast, String
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.models.regulation import Regulation
from app.models.risk import RiskItem

router = APIRouter()

@router.get("")
async def list_regulations(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Regulation).where(Regulation.is_active == True).order_by(Regulation.name))
    regs = result.scalars().all()
    items = []
    for r in regs:
        count = (await db.execute(
            select(func.count(RiskItem.id))
            .where(cast(RiskItem.regulations_json, String).contains(r.code))
        )).scalar() or 0
        items.append({
            "code": r.code, "name": r.name, "jurisdiction": r.jurisdiction,
            "description": r.description, "applicable_categories": r.applicable_categories,
            "key_requirements": r.key_requirements, "risk_count": count,
        })
    return items

@router.get("/{code}")
async def get_regulation(code: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Regulation).where(Regulation.code == code))
    reg = result.scalar_one_or_none()
    if not reg:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Regulation not found")
    return {
        "code": reg.code, "name": reg.name, "jurisdiction": reg.jurisdiction,
        "description": reg.description, "applicable_categories": reg.applicable_categories,
        "applicable_subcategories": reg.applicable_subcategories,
        "key_requirements": reg.key_requirements,
    }

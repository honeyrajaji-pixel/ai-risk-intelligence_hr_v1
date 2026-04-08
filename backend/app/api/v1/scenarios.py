from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db, SyncSessionLocal
from app.models.scenario import Scenario
from app.services.scenario_service import run_scenario

router = APIRouter()

class ScenarioCreate(BaseModel):
    name: str
    description: str | None = None
    trigger_type: str = "custom"
    trigger_params: dict | None = None
    search_keywords: list[str]
    search_categories: list[str] | None = None

@router.get("")
async def list_scenarios(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Scenario).order_by(Scenario.is_template.desc(), Scenario.name))
    scenarios = result.scalars().all()
    return [
        {
            "id": str(s.id), "name": s.name, "description": s.description,
            "trigger_type": s.trigger_type, "trigger_params": s.trigger_params,
            "search_keywords": s.search_keywords, "search_categories": s.search_categories,
            "is_template": s.is_template,
        }
        for s in scenarios
    ]

@router.post("")
async def create_scenario(body: ScenarioCreate, db: AsyncSession = Depends(get_db)):
    scenario = Scenario(
        name=body.name, description=body.description, trigger_type=body.trigger_type,
        trigger_params=body.trigger_params, search_keywords=body.search_keywords,
        search_categories=body.search_categories, is_template=False,
    )
    db.add(scenario)
    await db.commit()
    await db.refresh(scenario)
    return scenario

@router.post("/{scenario_id}/run")
async def execute_scenario(scenario_id: UUID):
    sync_db = SyncSessionLocal()
    try:
        result = run_scenario(sync_db, str(scenario_id))
        return result
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Scenario execution failed: {str(e)}")
    finally:
        sync_db.close()

@router.delete("/{scenario_id}")
async def delete_scenario(scenario_id: UUID, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Scenario).where(Scenario.id == scenario_id))
    s = result.scalar_one_or_none()
    if not s:
        raise HTTPException(status_code=404, detail="Scenario not found")
    if s.is_template:
        raise HTTPException(status_code=400, detail="Cannot delete template scenarios")
    await db.delete(s)
    await db.commit()
    return {"message": "Deleted"}

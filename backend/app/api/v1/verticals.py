"""GET /verticals — list verticals visible in the top-bar switcher.

Phase 5 Sprint 1 ships with a hardcoded whitelist (insurance + retail_banking)
so pre-existing demo domains (corporate_banking, wealth_management, treasury)
which happen to be flagged is_vertical=True by the migration's server_default
don't leak into the dropdown. Sprint 3 promotes this to data-level hygiene.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models import Domain

router = APIRouter(prefix="/verticals", tags=["verticals"])


# Phase 5 Sprint 1 whitelist — only these slugs surface in the UI dropdown.
# Other Domains with is_vertical=True in the DB (pre-existing seeds) are
# excluded until we promote this filter to a proper schema column.
_VERTICAL_WHITELIST = {"insurance", "retail_banking"}


class VerticalOut(BaseModel):
    slug: str
    name: str
    display_order: int
    default_t1_codes: list[str]


@router.get("", response_model=list[VerticalOut])
async def list_verticals(db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(Domain)
            .where(
                Domain.is_vertical == True,
                Domain.is_active == True,
                Domain.slug.in_(_VERTICAL_WHITELIST),
            )
            .order_by(Domain.display_order, Domain.slug)
        )
    ).scalars().all()
    return [
        VerticalOut(
            slug=r.slug,
            name=r.name,
            display_order=r.display_order,
            default_t1_codes=r.default_t1_codes_json or [],
        )
        for r in rows
    ]

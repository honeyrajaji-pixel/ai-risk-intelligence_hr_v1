"""Retail-banking KPI catalogue + segmented observations + macro elasticities.

Schema is per migration f4c20a7b8e93. The pivoted observation model
(segment carried as JSONB) lets us slice by any combination of
{product, portfolio, portfolio2, customer_type, mob_bucket, rc_bucket}
without bloating the catalogue.
"""
from __future__ import annotations

import enum
from datetime import date, datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


# ──────────────────────────────────────────────────────────────────────
# Segmentation enums — string-only so we don't bind users to a specific
# alphabet at the DB level. Values are validated at the seeder + API.
# ──────────────────────────────────────────────────────────────────────

class Product(str, enum.Enum):
    VEHICLE = "vehicle"
    HOME_LOAN = "home_loan"
    CREDIT_CARD = "credit_card"
    PERSONAL_LOAN = "personal_loan"
    OD = "od"


class Portfolio(str, enum.Enum):
    """Vehicle-finance sub-portfolio. AVAF ≈ 85% of book; Ford is the rest."""
    AVAF = "AVAF"
    FORD = "Ford"


class Portfolio2(str, enum.Enum):
    """Orthogonal vehicle slice. Taxi book is materially riskier."""
    TAXI = "taxi"
    NON_TAXI = "non_taxi"


class CustomerType(str, enum.Enum):
    ETB = "ETB"  # Existing to bank
    NTB = "NTB"  # New to bank


class MOBBucket(str, enum.Enum):
    LE_12 = "le_12"
    GT_12 = "gt_12"


class RCBucket(str, enum.Enum):
    LOW_1_4 = "low_1_4"
    HIGH_5_9 = "high_5_9"


SEGMENT_DIMENSIONS: tuple[str, ...] = (
    "product",
    "portfolio",
    "portfolio2",
    "customer_type",
    "mob_bucket",
    "rc_bucket",
)


# ──────────────────────────────────────────────────────────────────────
# Catalogue
# ──────────────────────────────────────────────────────────────────────

class RetailKPI(Base, TimestampMixin):
    """Catalogue of the 15 retail-banking portfolio KPIs.

    Min/max are the acceptable band; the seeder auto-maps them into
    `kri_thresholds.green_max` / `amber_max` according to `direction`.
    """

    __tablename__ = "retail_kpis"

    slug: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(160))
    category_group: Mapped[str] = mapped_column(String(32))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    unit: Mapped[str] = mapped_column(String(32))
    direction: Mapped[str] = mapped_column(String(20))
    min_acceptable: Mapped[float] = mapped_column(Float)
    max_acceptable: Mapped[float] = mapped_column(Float)
    product_applicability: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    display_order: Mapped[int] = mapped_column(Integer, default=100)
    # Phase F — how this KPI is constructed. Drives the UI hint and gates
    # parent-child composition logic (only aggregate_of_micros KPIs get a
    # "composed of N product KRIs" badge).
    composition_kind: Mapped[str] = mapped_column(
        String(32), default="direct_signal", server_default="direct_signal"
    )


# ──────────────────────────────────────────────────────────────────────
# Observations (time-series, pivoted)
# ──────────────────────────────────────────────────────────────────────

class RetailKPIObservation(Base):
    """One value of a KPI for a particular segment slice at a point in time.

    Aggregate observations have `segment_jsonb = {}`. Sliced observations
    fill in only the relevant dimensions (e.g.
    `{"product": "vehicle", "portfolio": "AVAF"}` aggregates over the
    other 4 dimensions).
    """

    __tablename__ = "retail_kpi_observations"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    kpi_slug: Mapped[str] = mapped_column(
        ForeignKey("retail_kpis.slug", ondelete="CASCADE"), index=True
    )
    segment_jsonb: Mapped[dict] = mapped_column(JSONB, default=dict)
    value: Mapped[float] = mapped_column(Float)
    observed_at: Mapped[date] = mapped_column(Date, index=True)
    source_type: Mapped[str] = mapped_column(String(40), default="manual")
    source_doc: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow
    )


# ──────────────────────────────────────────────────────────────────────
# Macro → KPI elasticities
# ──────────────────────────────────────────────────────────────────────

class MacroKPILink(Base, TimestampMixin):
    """Curated elasticity from a macro driver to a portfolio KPI.

    Mirrors `MacroMicroLink` but operates at the broader KPI level (15
    KPIs vs ~13 micro-variables). The shock simulator can either cascade
    macro shocks through this table to project KPI movements at horizon,
    or use the macro_micro_links path for the original micro-level view.
    """

    __tablename__ = "macro_kpi_links"
    __table_args__ = (
        UniqueConstraint("macro_id", "kpi_slug", name="uq_macro_kpi_link"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    macro_id: Mapped[UUID] = mapped_column(
        ForeignKey("macro_variables.id", ondelete="CASCADE"), index=True
    )
    kpi_slug: Mapped[str] = mapped_column(
        ForeignKey("retail_kpis.slug", ondelete="CASCADE"), index=True
    )
    elasticity_curated: Mapped[float] = mapped_column(Float)
    elasticity_fitted: Mapped[float | None] = mapped_column(Float, nullable=True)
    fit_r2: Mapped[float | None] = mapped_column(Float, nullable=True)
    fit_sample_n: Mapped[int | None] = mapped_column(Integer, nullable=True)
    fit_method: Mapped[str | None] = mapped_column(String(40), nullable=True)
    blend_weight_curated: Mapped[float] = mapped_column(Float, default=1.0)
    lag_months: Mapped[int] = mapped_column(Integer, default=0)
    rationale: Mapped[str] = mapped_column(Text)
    literature_ref: Mapped[str | None] = mapped_column(String(256), nullable=True)

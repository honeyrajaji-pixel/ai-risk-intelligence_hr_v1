"""Macro shock simulator data model.

Tables:
    - macro_variables           : taxonomy of Tier-1 / Tier-2 macro variables
    - macro_series_points       : historical observed values (real, ingested)
    - macro_links               : driver -> target causal edges between macros
    - macro_micro_links         : macro -> Insurance domain micro-variable
    - micro_variable_baselines  : current real value + source attribution
    - shock_scenarios           : reusable named shock templates
    - shock_runs                : execution records (multi-period results)

Every coefficient and baseline is sourced — `rationale`, `literature_ref`,
and `source_*` columns make every number on screen explainable to a CRO.
"""

from datetime import date, datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin


# ---------------------------------------------------------------------------
# Macro variable taxonomy
# ---------------------------------------------------------------------------

class MacroVariable(Base, TimestampMixin):
    __tablename__ = "macro_variables"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    code: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(128))
    tier: Mapped[int] = mapped_column(Integer)  # 1 = exogenous, 2 = SA macro
    # Phase 8 — Global / Local scope, orthogonal to tier. Used by the
    # transmission fitter to pick globals as independents and locals as
    # regression targets.
    scope: Mapped[str] = mapped_column(String(16), default="local", server_default="local")
    unit: Mapped[str] = mapped_column(String(32))
    cadence: Mapped[str] = mapped_column(String(16))  # daily | monthly | quarterly
    source_adapter: Mapped[str] = mapped_column(String(128))  # e.g. "yahoo:ZAR=X"
    is_user_shockable: Mapped[bool] = mapped_column(Boolean, default=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)


class MacroSeriesPoint(Base):
    """Real observed value for a macro variable at a point in time."""

    __tablename__ = "macro_series_points"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    variable_id: Mapped[UUID] = mapped_column(
        ForeignKey("macro_variables.id", ondelete="CASCADE"), index=True
    )
    observed_at: Mapped[date] = mapped_column(Date, index=True)
    value: Mapped[float] = mapped_column(Float)
    ingested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow
    )

    __table_args__ = (
        UniqueConstraint("variable_id", "observed_at", name="uq_macro_series_var_date"),
    )


class MacroForecastPoint(Base):
    """12-month baseline forecast for a macro variable.

    One row per (variable, horizon_month, source). The forecast service
    generates these on a schedule (or on-demand) using ARIMA / SARIMA /
    random-walk-with-drift / a manual external paste. The "S2 — Macro
    Forecast & Shock Trajectory" panel reads these to draw:

      • the dotted baseline forecast line, and
      • (overlaid) the shocked trajectory computed by extending the
        simulator with the user's shock deltas + macro_links + decay.

    `source` lets multiple forecasts coexist for the same macro (e.g.
    ARIMA + SARB MPC paste); a small per-macro config decides which one
    the UI shows by default — see data/seeds/macro_forecast_config.yaml.
    """

    __tablename__ = "macro_forecast_points"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    variable_id: Mapped[UUID] = mapped_column(
        ForeignKey("macro_variables.id", ondelete="CASCADE"), index=True
    )
    # First-of-month convention for monthly horizon points.
    horizon_month: Mapped[date] = mapped_column(Date)
    central: Mapped[float] = mapped_column(Float)
    lo_80: Mapped[float] = mapped_column(Float)
    hi_80: Mapped[float] = mapped_column(Float)
    source: Mapped[str] = mapped_column(String(32), index=True)
    source_ref: Mapped[str | None] = mapped_column(String(128), nullable=True)
    generated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow
    )

    __table_args__ = (
        UniqueConstraint(
            "variable_id", "horizon_month", "source",
            name="uq_macro_forecast_var_month_source",
        ),
    )


# ---------------------------------------------------------------------------
# Causal graph
# ---------------------------------------------------------------------------

class MacroLink(Base, TimestampMixin):
    """Driver -> target causal edge between two macro variables."""

    __tablename__ = "macro_links"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    driver_id: Mapped[UUID] = mapped_column(
        ForeignKey("macro_variables.id", ondelete="CASCADE"), index=True
    )
    target_id: Mapped[UUID] = mapped_column(
        ForeignKey("macro_variables.id", ondelete="CASCADE"), index=True
    )

    elasticity_curated: Mapped[float] = mapped_column(Float)
    elasticity_fitted: Mapped[float | None] = mapped_column(Float, nullable=True)
    fit_r2: Mapped[float | None] = mapped_column(Float, nullable=True)
    fit_sample_n: Mapped[int | None] = mapped_column(Integer, nullable=True)
    fit_method: Mapped[str | None] = mapped_column(String(32), nullable=True)  # ols | var | ridge
    blend_weight_curated: Mapped[float] = mapped_column(Float, default=1.0)
    lag_months: Mapped[int] = mapped_column(Integer, default=0)
    last_fitted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    rationale: Mapped[str] = mapped_column(Text)
    literature_ref: Mapped[str | None] = mapped_column(Text, nullable=True)

    driver = relationship("MacroVariable", foreign_keys=[driver_id], lazy="selectin")
    target = relationship("MacroVariable", foreign_keys=[target_id], lazy="selectin")

    __table_args__ = (
        UniqueConstraint("driver_id", "target_id", name="uq_macro_link_pair"),
    )


class MacroMicroLink(Base, TimestampMixin):
    """Macro variable -> Insurance domain micro-variable causal edge."""

    __tablename__ = "macro_micro_links"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    macro_id: Mapped[UUID] = mapped_column(
        ForeignKey("macro_variables.id", ondelete="CASCADE"), index=True
    )
    micro_id: Mapped[UUID] = mapped_column(
        ForeignKey("domain_micro_variables.id", ondelete="CASCADE"), index=True
    )

    elasticity_curated: Mapped[float] = mapped_column(Float)
    elasticity_fitted: Mapped[float | None] = mapped_column(Float, nullable=True)
    fit_r2: Mapped[float | None] = mapped_column(Float, nullable=True)
    fit_sample_n: Mapped[int | None] = mapped_column(Integer, nullable=True)
    fit_method: Mapped[str | None] = mapped_column(String(32), nullable=True)
    blend_weight_curated: Mapped[float] = mapped_column(Float, default=1.0)
    lag_months: Mapped[int] = mapped_column(Integer, default=0)
    last_fitted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    business_line: Mapped[str | None] = mapped_column(String(64), nullable=True)
    rationale: Mapped[str] = mapped_column(Text)
    literature_ref: Mapped[str | None] = mapped_column(Text, nullable=True)

    macro = relationship("MacroVariable", lazy="selectin")
    micro = relationship("DomainMicroVariable", lazy="selectin")

    __table_args__ = (
        UniqueConstraint("macro_id", "micro_id", name="uq_macro_micro_link_pair"),
    )


# ---------------------------------------------------------------------------
# Insurance baselines
# ---------------------------------------------------------------------------

class MicroVariableBaseline(Base, TimestampMixin):
    """Current observed value for an Insurance domain micro-variable.

    One row per micro-variable. When the client provides actual internal
    numbers, the row is updated in place — every other table referencing
    the micro-variable continues to work unchanged.
    """

    __tablename__ = "micro_variable_baselines"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    micro_id: Mapped[UUID] = mapped_column(
        ForeignKey("domain_micro_variables.id", ondelete="CASCADE"),
        unique=True,
        index=True,
    )

    value: Mapped[float] = mapped_column(Float)
    unit: Mapped[str] = mapped_column(String(32))
    as_of_date: Mapped[date] = mapped_column(Date)

    source_type: Mapped[str] = mapped_column(String(32))  # annual_report | industry_bench | client_provided
    source_doc: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_page: Mapped[int | None] = mapped_column(Integer, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    micro = relationship("DomainMicroVariable", lazy="selectin")


# ---------------------------------------------------------------------------
# Scenarios + runs
# ---------------------------------------------------------------------------

class ShockScenario(Base, TimestampMixin):
    """Reusable named shock scenario template (e.g. 'US-Iran war')."""

    __tablename__ = "shock_scenarios"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(256))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    # JSON: {"<macro_code>": {"delta_pct": float} | {"delta_abs": float}}
    shocks_json: Mapped[dict] = mapped_column(JSON)

    horizon_months: Mapped[int] = mapped_column(Integer, default=12)
    is_template: Mapped[bool] = mapped_column(Boolean, default=True)
    created_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class ShockRun(Base):
    """One execution of a shock scenario — multi-period results, fully real."""

    __tablename__ = "shock_runs"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    scenario_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("shock_scenarios.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    run_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, index=True
    )
    horizon_months: Mapped[int] = mapped_column(Integer)
    user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    # The exact shock applied (denormalised for audit)
    shocks_json: Mapped[dict] = mapped_column(JSON)

    # JSON: {"<macro_code>": [{"t": 0, "v": 18.8, "delta_pct": 0.0}, ...]}
    macro_results_json: Mapped[dict] = mapped_column(JSON)

    # JSON: {"<micro_slug>": [{"t": 0, "v": 96.5, "delta_pct": 0.0, "kri_status": "green"}, ...]}
    micro_results_json: Mapped[dict] = mapped_column(JSON)

    # JSON: {"<kpi_slug>": [{"t": 0, "v": 4.0, "delta_pp": 0.0, "band": "amber",
    #                         "baseline": 3.65, "min_acceptable": 0.3,
    #                         "max_acceptable": 7.0}, ...]}
    # Mirrors the micro_results shape but for the portfolio-level KPI catalogue.
    # Cascaded from macro deltas via macro_kpi_links elasticities.
    kpi_results_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Headline numbers for the CRO card
    summary_json: Mapped[dict] = mapped_column(JSON)

    # LLM-generated explanation (real, not templated)
    narrative: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Snapshot of every elasticity / weight / rationale used by this run.
    # Lets you reproduce historical runs even after the macro_links table
    # is re-seeded with different coefficients.
    # Shape: {
    #   "macro_links": [{driver, target, curated, fitted, blend_weight,
    #                    lag_months, fit_r2, fit_sample_n}, ...],
    #   "micro_links": [...],
    #   "composite_rules": {slug: [[part_slug, weight], ...]},
    #   "shock_decay_per_quarter": float,
    #   "damping_per_period": float,
    # }
    elasticity_snapshot_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Provenance — where did this run come from?
    #   source_type: "threat_cluster" | "manual" | None
    #   source_snapshot_json: full snapshot of the source entity at click time.
    # Denormalised on purpose — the source (e.g. a threat cluster in a daily
    # intelligence brief) can re-cluster/regenerate later without breaking the
    # run's provenance.
    source_type: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    source_snapshot_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)

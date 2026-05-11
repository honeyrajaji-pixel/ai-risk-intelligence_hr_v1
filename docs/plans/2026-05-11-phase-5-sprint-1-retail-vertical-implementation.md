# Phase 5 Sprint 1 — Retail Banking Vertical + KRI History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Spec:** [2026-05-11-phase-5-sprint-1-retail-vertical-design.md](./2026-05-11-phase-5-sprint-1-retail-vertical-design.md)

**Goal:** Ship a defendable retail-banking-mode demo of the Risk Nexus simulator — multi-vertical schema, 13 retail KRIs across 4 products, ~20 fitted/curated macro→retail edges, real-feed-driven retail credit cluster, and the natural Threat Cluster → Prism → Macro Shock flow.

**Architecture:** Extend the existing `Domain` model with vertical metadata (no new `Vertical` table), introduce `VerticalUserShockable` + `CompositeKriRule` tables so retail can declare its own T1 shockables and composite rules, build a source-tiered historical loader with 4 adapters, and wire a top-bar vertical switcher that the Prism hand-off respects.

**Tech Stack:** Python 3.13 · FastAPI · SQLAlchemy 2.0 (async) · Alembic · Celery + Redis · Pydantic v2 · pandas · statsmodels · Next.js 14 (App Router) · React 18 · Zustand · TypeScript 5 · Tailwind · lucide-react

**Branch:** `feature/domain-layer` (continue on the existing branch — no new worktree).

---

## Pre-flight

- [ ] **Pre-1: Confirm working directory + branch**

  Run:
  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git status -sb && git rev-parse --abbrev-ref HEAD
  ```
  Expected: `## feature/domain-layer...origin/feature/domain-layer` (working tree clean or only docs changes).

- [ ] **Pre-2: Confirm services are up**

  Run:
  ```bash
  curl -sS http://localhost:8000/api/v1/macro/variables -o /dev/null -w "backend: %{http_code}\n"
  curl -sS http://localhost:3000 -o /dev/null -w "frontend: %{http_code}\n"
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && docker compose ps --format "{{.Service}}: {{.State}}"
  ```
  Expected: backend 200, frontend 200, all 4 containers running.

  If anything's down, run the start scripts before proceeding:
  ```powershell
  Start-Process powershell -ArgumentList "-NoExit", "-File", "C:\Vishnu\Claude\ai_risk_intelligence\start_uvicorn.ps1"
  Start-Process powershell -ArgumentList "-NoExit", "-File", "C:\Vishnu\Claude\ai_risk_intelligence\start_celery.ps1"
  Start-Process powershell -ArgumentList "-NoExit", "-File", "C:\Vishnu\Claude\ai_risk_intelligence\start_frontend.ps1"
  ```

- [ ] **Pre-3: Capture parity baseline (insurance shock run)**

  This pickles the result of the current insurance simulator so we can verify post-migration behaviour is bit-identical.

  Run:
  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -c "
  import asyncio, pickle, json
  from app.services.macro.simulator import run_shock_simulation
  from app.db.session import async_session_factory

  async def main():
      async with async_session_factory() as db:
          result = await run_shock_simulation(
              db,
              shocks={'usd_zar': {'delta_pct': 8.0}, 'brent_crude': {'delta_pct': 25.0}},
              horizon_months=12,
          )
          with open('tests/fixtures/parity_baseline.pkl', 'wb') as f:
              pickle.dump({
                  'macro_results_json': result.macro_results_json,
                  'micro_results_json': result.micro_results_json,
                  'summary_json': result.summary_json,
              }, f)
          print('PARITY BASELINE captured:', len(result.macro_results_json), 'macros,',
                len(result.micro_results_json), 'micros')

  asyncio.run(main())
  "
  ```
  Expected: `PARITY BASELINE captured: <n> macros, <m> micros`

  If the path `tests/fixtures/` doesn't exist:
  ```bash
  mkdir -p "C:/Vishnu/Claude/ai_risk_intelligence/backend/tests/fixtures"
  ```

  Commit the fixture:
  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/tests/fixtures/parity_baseline.pkl && git commit -m "test(phase-5): capture insurance shock parity baseline"
  ```

---

## File Structure Overview

```
backend/
  alembic/versions/
    <new>_phase5_retail_vertical.py                NEW · single migration

  app/
    models/
      domain.py                                    EXTEND · add 3 columns
      vertical_shockable.py                        NEW   · VerticalUserShockable
      composite_kri.py                             NEW   · CompositeKriRule
      __init__.py                                  MODIFY · export new models

    services/macro/
      simulator.py                                 MODIFY · COMPOSITE_RULES → DB query
      adapters/
        __init__.py                                NEW
        base.py                                    NEW · HistoricalAdapter ABC
        statssa.py                                 NEW
        sarb.py                                    NEW
        ncr_aggregate.py                           NEW
        synthetic_anchored.py                      NEW

    api/v1/
      verticals.py                                 NEW · GET /verticals
      macro.py                                     MODIFY · vertical-aware filtering
      __init__.py                                  MODIFY · register router

    workers/tasks/
      seed_phase5.py                               NEW · Celery wrappers

    scripts/
      seed_phase5_retail.py                        NEW · Domain/micros/edges/composites
      seed_phase5_retail_sources.py                NEW · RSS feeds upsert
      seed_phase5_history.py                       NEW · adapter orchestrator

  data/seeds/
    phase5_retail_domain.yaml                      NEW
    phase5_retail_micros.yaml                      NEW
    phase5_retail_edges.yaml                       NEW
    phase5_retail_composites.yaml                  NEW
    phase5_retail_banking_sources.yaml             NEW
    cluster_macro_rules.yaml                       MODIFY · append credit×retail_banking

  tests/
    fixtures/
      parity_baseline.pkl                          NEW · captured in Pre-3
    test_services/
      test_macro_simulator_parity.py               NEW
      test_macro_adapters.py                       NEW
      test_composite_kri_dependency.py             NEW

frontend/src/
  components/layout/
    VerticalSwitcher.tsx                           NEW
    TopBar.tsx                                     MODIFY · slot the switcher
  stores/
    useContextStore.ts                             MODIFY · selectedVertical
    useMacroShockStore.ts                          MODIFY · vertical-filtered fetches
  components/prism/
    PrismPanel.tsx                                 MODIFY · vertical-aware drivers
  app/
    risk-briefing/_shared.tsx                      MODIFY · domain badge on ClusterCard
    scenarios/macro/page.tsx                       MODIFY · read incoming vertical
```

Total: ~12 new files, ~10 modified files, 1 migration, 6 seed YAMLs.

---

## Phase 1 — Schema (Wk 1, ~3-4 days)

### Task 1: New model — `VerticalUserShockable`

**Files:**
- Create: `backend/app/models/vertical_shockable.py`
- Modify: `backend/app/models/__init__.py`

- [ ] **Step 1.1: Create the model file**

  Create `backend/app/models/vertical_shockable.py` with:
  ```python
  from uuid import UUID

  from sqlalchemy import ForeignKey
  from sqlalchemy.orm import Mapped, mapped_column

  from app.models.base import Base, TimestampMixin


  class VerticalUserShockable(Base, TimestampMixin):
      """Join table — which macro variables are user-shockable in which vertical.

      Replaces the simpler `MacroVariable.is_user_shockable` boolean for any
      caller that has a vertical in scope. The boolean stays for back-compat
      so vertical-unaware code paths continue to work.
      """

      __tablename__ = "vertical_user_shockable"

      vertical_id: Mapped[UUID] = mapped_column(
          ForeignKey("domains.id", ondelete="CASCADE"), primary_key=True
      )
      macro_id: Mapped[UUID] = mapped_column(
          ForeignKey("macro_variables.id", ondelete="CASCADE"), primary_key=True
      )
  ```

- [ ] **Step 1.2: Export from `models/__init__.py`**

  Modify `backend/app/models/__init__.py` — find the existing imports/exports and add:
  ```python
  from app.models.vertical_shockable import VerticalUserShockable
  ```
  Add `"VerticalUserShockable"` to `__all__` (alphabetical position).

- [ ] **Step 1.3: Verify the import resolves**

  Run:
  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -c "from app.models import VerticalUserShockable; print(VerticalUserShockable.__tablename__)"
  ```
  Expected: `vertical_user_shockable`

- [ ] **Step 1.4: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/app/models/vertical_shockable.py backend/app/models/__init__.py && git commit -m "feat(phase-5): add VerticalUserShockable join model"
  ```

---

### Task 2: New model — `CompositeKriRule`

**Files:**
- Create: `backend/app/models/composite_kri.py`
- Modify: `backend/app/models/__init__.py`

- [ ] **Step 2.1: Create the model file**

  Create `backend/app/models/composite_kri.py`:
  ```python
  from uuid import UUID, uuid4

  from sqlalchemy import Float, ForeignKey, Text, UniqueConstraint
  from sqlalchemy.orm import Mapped, mapped_column

  from app.models.base import Base, TimestampMixin


  class CompositeKriRule(Base, TimestampMixin):
      """A weighted-sum rule for a composite KRI.

      target = Σ (weight_i · Δconstituent_i)

      Replaces the hardcoded COMPOSITE_RULES dict in simulator.py — the dict
      is replaced by a runtime query of this table grouped by target_micro_id.
      """

      __tablename__ = "composite_kri_rules"

      id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
      target_micro_id: Mapped[UUID] = mapped_column(
          ForeignKey("domain_micro_variables.id", ondelete="CASCADE"), index=True
      )
      constituent_micro_id: Mapped[UUID] = mapped_column(
          ForeignKey("domain_micro_variables.id", ondelete="CASCADE")
      )
      weight: Mapped[float] = mapped_column(Float)
      rationale: Mapped[str] = mapped_column(Text)
      literature_ref: Mapped[str | None] = mapped_column(Text, nullable=True)

      __table_args__ = (
          UniqueConstraint(
              "target_micro_id", "constituent_micro_id",
              name="uq_composite_target_constituent_pair",
          ),
      )
  ```

- [ ] **Step 2.2: Export from `models/__init__.py`**

  Add `from app.models.composite_kri import CompositeKriRule` and `"CompositeKriRule"` to `__all__`.

- [ ] **Step 2.3: Verify import**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -c "from app.models import CompositeKriRule; print(CompositeKriRule.__tablename__)"
  ```
  Expected: `composite_kri_rules`

- [ ] **Step 2.4: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/app/models/composite_kri.py backend/app/models/__init__.py && git commit -m "feat(phase-5): add CompositeKriRule model"
  ```

---

### Task 3: Extend `Domain` model with vertical metadata

**Files:**
- Modify: `backend/app/models/domain.py`

- [ ] **Step 3.1: Add the three columns**

  Edit `backend/app/models/domain.py` — modify the existing `Domain` class body. The current class has `id, slug, name, description, is_active, config_json`. Add immediately after `config_json`:
  ```python
      is_vertical: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
      default_t1_codes_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
      display_order: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
  ```

  Also update the imports at top — the file currently imports `Boolean, ForeignKey, JSON, String, Text`. Add `Integer`:
  ```python
  from sqlalchemy import Boolean, ForeignKey, Integer, JSON, String, Text
  ```

- [ ] **Step 3.2: Verify the model still imports clean**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -c "from app.models import Domain; d = Domain(); print(d.is_vertical, d.default_t1_codes_json, d.display_order)"
  ```
  Expected: `True [] 100` (defaults populated)

- [ ] **Step 3.3: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/app/models/domain.py && git commit -m "feat(phase-5): extend Domain with vertical metadata columns"
  ```

---

### Task 4: Alembic migration — all schema changes + insurance backfill

**Files:**
- Create: `backend/alembic/versions/<auto-generated>_phase5_retail_vertical.py`

- [ ] **Step 4.1: Generate the migration shell with autogenerate**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && alembic revision --autogenerate -m "phase5_retail_vertical"
  ```
  Expected: `Generating /path/to/<revision>_phase5_retail_vertical.py ... done`. Note the revision filename — you'll edit it in 4.2.

- [ ] **Step 4.2: Replace the migration body**

  Open the generated file. Replace the body with the explicit migration below (autogenerate gives you a starting point but we want a hand-tuned migration that also runs the backfills):

  ```python
  """phase5_retail_vertical

  Revision ID: <keep the auto-generated id>
  Revises: <keep the auto-generated down_revision>
  Create Date: <keep>

  Sprint 1 schema additions:
    1. Three new columns on `domains`: is_vertical, default_t1_codes_json, display_order
    2. New table `vertical_user_shockable` (vertical_id, macro_id)
    3. New table `composite_kri_rules` (target/constituent micro ids + weight + rationale)
    4. Backfill the existing `insurance` Domain row with sane vertical metadata
    5. Insert the new `retail_banking` Domain row (just the row — child rows are
       inserted by the seed script in Task 17)
    6. Backfill `vertical_user_shockable` for insurance T1 (4 rows)
    7. Backfill `composite_kri_rules` from the 3 existing hardcoded insurance composites
       (10 rows)
    8. Insert `sa_house_price_index` macro variable if not present (Tier 1)
  """
  from __future__ import annotations

  import json
  from uuid import uuid4

  import sqlalchemy as sa
  from alembic import op

  # Keep auto-generated identifiers
  revision = "<keep>"
  down_revision = "<keep>"
  branch_labels = None
  depends_on = None


  INSURANCE_T1_CODES = ["brent_crude", "usd_zar", "gpr_index", "global_reins_index"]
  RETAIL_T1_CODES = [
      "sarb_repo",
      "sa_house_price_index",
      "sa_unemployment",
      "usd_zar",
      "gpr_index",
  ]

  INSURANCE_COMPOSITES = [
      # (composite_slug, [(constituent_slug, weight), ...], rationale, literature_ref)
      (
          "motor_combined_ratio",
          [
              ("motor_claims_severity", 0.40),
              ("motor_claims_frequency", 0.25),
              ("vehicle_theft_loss_ratio", 0.10),
              ("operating_expense_ratio", 0.25),
          ],
          "Motor combined ratio = severity + frequency + theft + opex weighted blend",
          "ABSA AR2024 p.137 (motor book mix)",
      ),
      (
          "property_combined_ratio",
          [
              ("property_repair_cost_index", 0.45),
              ("reinsurance_cost_passthrough", 0.30),
              ("operating_expense_ratio", 0.25),
          ],
          "Property combined ratio = repair index + reinsurance pass-through + opex",
          "ABSA AR2024 p.137",
      ),
      (
          "life_solvency_capital_ratio",
          [
              ("life_asset_value", 0.55),
              ("life_liability_value", -0.55),  # signed: liability up = SCR down
              ("investment_portfolio_yield", 0.10),
          ],
          "SCR ratio responds inversely to liability change and positively to assets",
          "Solvency II / SAM technical specification",
      ),
  ]


  def upgrade() -> None:
      # ── Tables ─────────────────────────────────────────────────────────
      op.create_table(
          "vertical_user_shockable",
          sa.Column("vertical_id", sa.UUID(), nullable=False),
          sa.Column("macro_id", sa.UUID(), nullable=False),
          sa.Column(
              "created_at",
              sa.DateTime(timezone=True),
              server_default=sa.text("CURRENT_TIMESTAMP"),
              nullable=False,
          ),
          sa.Column(
              "updated_at",
              sa.DateTime(timezone=True),
              server_default=sa.text("CURRENT_TIMESTAMP"),
              nullable=False,
          ),
          sa.ForeignKeyConstraint(["vertical_id"], ["domains.id"], ondelete="CASCADE"),
          sa.ForeignKeyConstraint(["macro_id"], ["macro_variables.id"], ondelete="CASCADE"),
          sa.PrimaryKeyConstraint("vertical_id", "macro_id"),
      )

      op.create_table(
          "composite_kri_rules",
          sa.Column("id", sa.UUID(), nullable=False),
          sa.Column("target_micro_id", sa.UUID(), nullable=False),
          sa.Column("constituent_micro_id", sa.UUID(), nullable=False),
          sa.Column("weight", sa.Float(), nullable=False),
          sa.Column("rationale", sa.Text(), nullable=False),
          sa.Column("literature_ref", sa.Text(), nullable=True),
          sa.Column(
              "created_at",
              sa.DateTime(timezone=True),
              server_default=sa.text("CURRENT_TIMESTAMP"),
              nullable=False,
          ),
          sa.Column(
              "updated_at",
              sa.DateTime(timezone=True),
              server_default=sa.text("CURRENT_TIMESTAMP"),
              nullable=False,
          ),
          sa.ForeignKeyConstraint(
              ["target_micro_id"], ["domain_micro_variables.id"], ondelete="CASCADE"
          ),
          sa.ForeignKeyConstraint(
              ["constituent_micro_id"],
              ["domain_micro_variables.id"],
              ondelete="CASCADE",
          ),
          sa.PrimaryKeyConstraint("id"),
          sa.UniqueConstraint(
              "target_micro_id",
              "constituent_micro_id",
              name="uq_composite_target_constituent_pair",
          ),
      )
      op.create_index(
          op.f("ix_composite_kri_rules_target_micro_id"),
          "composite_kri_rules",
          ["target_micro_id"],
          unique=False,
      )

      # ── Columns on domains ─────────────────────────────────────────────
      with op.batch_alter_table("domains") as batch:
          batch.add_column(
              sa.Column(
                  "is_vertical",
                  sa.Boolean(),
                  nullable=False,
                  server_default=sa.true(),
              )
          )
          batch.add_column(
              sa.Column(
                  "default_t1_codes_json",
                  sa.JSON(),
                  nullable=False,
                  server_default=sa.text("'[]'"),
              )
          )
          batch.add_column(
              sa.Column(
                  "display_order",
                  sa.Integer(),
                  nullable=False,
                  server_default=sa.text("100"),
              )
          )

      # ── Backfill: insurance Domain ─────────────────────────────────────
      conn = op.get_bind()
      conn.execute(
          sa.text(
              """
              UPDATE domains
                 SET is_vertical = TRUE,
                     default_t1_codes_json = :codes,
                     display_order = 10
               WHERE slug = 'insurance'
              """
          ),
          {"codes": json.dumps(INSURANCE_T1_CODES)},
      )

      # ── Insert retail_banking Domain (just the parent row) ─────────────
      retail_id = uuid4()
      conn.execute(
          sa.text(
              """
              INSERT INTO domains
                  (id, slug, name, description, is_active, is_vertical,
                   default_t1_codes_json, display_order, created_at, updated_at)
              VALUES
                  (:id, 'retail_banking', 'Retail Banking',
                   'Personal lending portfolio — secured + unsecured + revolving',
                   TRUE, TRUE, :codes, 20,
                   CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
              ON CONFLICT (slug) DO NOTHING
              """
          ),
          {"id": str(retail_id), "codes": json.dumps(RETAIL_T1_CODES)},
      )

      # ── Backfill: insurance vertical_user_shockable ────────────────────
      conn.execute(
          sa.text(
              """
              INSERT INTO vertical_user_shockable
                  (vertical_id, macro_id, created_at, updated_at)
              SELECT d.id, m.id, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
                FROM domains d
                CROSS JOIN macro_variables m
               WHERE d.slug = 'insurance' AND m.code = ANY(:codes)
              ON CONFLICT DO NOTHING
              """
          ),
          {"codes": INSURANCE_T1_CODES},
      )

      # ── Backfill: insurance composite_kri_rules ────────────────────────
      for composite_slug, parts, rationale, lit_ref in INSURANCE_COMPOSITES:
          # Resolve target micro id (assumes it exists from prior seeds)
          target_row = conn.execute(
              sa.text(
                  "SELECT id FROM domain_micro_variables WHERE slug = :s LIMIT 1"
              ),
              {"s": composite_slug},
          ).first()
          if target_row is None:
              continue  # composite micro hasn't been seeded yet — skip
          target_id = target_row[0]
          for constituent_slug, weight in parts:
              constituent_row = conn.execute(
                  sa.text(
                      "SELECT id FROM domain_micro_variables WHERE slug = :s LIMIT 1"
                  ),
                  {"s": constituent_slug},
              ).first()
              if constituent_row is None:
                  continue
              conn.execute(
                  sa.text(
                      """
                      INSERT INTO composite_kri_rules
                          (id, target_micro_id, constituent_micro_id, weight,
                           rationale, literature_ref, created_at, updated_at)
                      VALUES
                          (:id, :tgt, :con, :w, :r, :lr,
                           CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                      ON CONFLICT (target_micro_id, constituent_micro_id) DO NOTHING
                      """
                  ),
                  {
                      "id": str(uuid4()),
                      "tgt": target_id,
                      "con": constituent_row[0],
                      "w": weight,
                      "r": rationale,
                      "lr": lit_ref,
                  },
              )

      # ── Insert sa_house_price_index macro variable if missing ──────────
      conn.execute(
          sa.text(
              """
              INSERT INTO macro_variables
                  (id, code, name, tier, unit, cadence, source_adapter,
                   is_user_shockable, description, created_at, updated_at)
              SELECT
                  :id, 'sa_house_price_index', 'SA House Price Index',
                  1, 'index', 'monthly', 'synthetic_anchored:hpi',
                  FALSE, 'Composite SA residential property price index',
                  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
              WHERE NOT EXISTS (
                  SELECT 1 FROM macro_variables WHERE code = 'sa_house_price_index'
              )
              """
          ),
          {"id": str(uuid4())},
      )


  def downgrade() -> None:
      op.drop_index(
          op.f("ix_composite_kri_rules_target_micro_id"),
          table_name="composite_kri_rules",
      )
      op.drop_table("composite_kri_rules")
      op.drop_table("vertical_user_shockable")

      with op.batch_alter_table("domains") as batch:
          batch.drop_column("display_order")
          batch.drop_column("default_t1_codes_json")
          batch.drop_column("is_vertical")

      # Note: we deliberately don't roll back the retail_banking Domain row or
      # the sa_house_price_index row — they're harmless if left behind and may
      # be referenced by later migrations.
  ```

- [ ] **Step 4.3: Apply the migration**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && alembic upgrade head 2>&1 | tail -10
  ```
  Expected: `INFO  [alembic.runtime.migration] Running upgrade <prev> -> <new>, phase5_retail_vertical`

- [ ] **Step 4.4: Verify the data populated**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -c "
  import asyncio
  from sqlalchemy import select
  from app.db.session import async_session_factory
  from app.models import Domain, VerticalUserShockable, CompositeKriRule, MacroVariable

  async def main():
      async with async_session_factory() as db:
          domains = (await db.execute(select(Domain))).scalars().all()
          print('Domains:', [(d.slug, d.is_vertical, d.display_order) for d in domains])
          shockables = (await db.execute(select(VerticalUserShockable))).scalars().all()
          print('VerticalUserShockable rows:', len(shockables))
          composites = (await db.execute(select(CompositeKriRule))).scalars().all()
          print('CompositeKriRule rows:', len(composites))
          hpi = (await db.execute(
              select(MacroVariable).where(MacroVariable.code == 'sa_house_price_index')
          )).scalar_one_or_none()
          print('sa_house_price_index present:', hpi is not None, '(tier:', hpi.tier if hpi else 'N/A', ')')

  asyncio.run(main())
  "
  ```
  Expected:
  - `Domains:` includes both `('insurance', True, 10)` and `('retail_banking', True, 20)`
  - `VerticalUserShockable rows: 4` (insurance T1)
  - `CompositeKriRule rows: 10` (motor 4 + property 3 + life 3)
  - `sa_house_price_index present: True (tier: 1)`

- [ ] **Step 4.5: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/alembic/versions/ && git commit -m "feat(phase-5): single Alembic migration — vertical schema + insurance backfill"
  ```

---

### Task 5: Parity test — insurance unchanged post-migration

**Files:**
- Create: `backend/tests/test_services/test_macro_simulator_parity.py`

- [ ] **Step 5.1: Write the test**

  Create `backend/tests/test_services/test_macro_simulator_parity.py`:
  ```python
  """Parity test — the insurance shock simulator must produce bit-identical
  results before and after the Phase 5 schema migration.

  The baseline pickle is captured in Pre-3 of the implementation plan.
  """
  from __future__ import annotations

  import pickle
  from pathlib import Path

  import pytest

  from app.services.macro.simulator import run_shock_simulation

  PARITY_FIXTURE = (
      Path(__file__).parent.parent / "fixtures" / "parity_baseline.pkl"
  )


  @pytest.mark.asyncio
  async def test_insurance_shock_parity(db_session):
      """Run the same shocks captured pre-migration and assert results match."""
      if not PARITY_FIXTURE.exists():
          pytest.skip(
              "parity_baseline.pkl missing — capture it via Pre-3 of the plan"
          )

      with PARITY_FIXTURE.open("rb") as f:
          baseline = pickle.load(f)

      result = await run_shock_simulation(
          db_session,
          shocks={
              "usd_zar": {"delta_pct": 8.0},
              "brent_crude": {"delta_pct": 25.0},
          },
          horizon_months=12,
      )

      # macro_results_json: per-variable list of (t, baseline, value, delta_pct,
      # delta_lo, delta_hi) — compare structure and tolerances.
      assert set(result.macro_results_json.keys()) == set(
          baseline["macro_results_json"].keys()
      ), "Macro variable set changed post-migration"

      for code in baseline["macro_results_json"]:
          before = baseline["macro_results_json"][code]
          after = result.macro_results_json[code]
          assert len(before) == len(after)
          for b_pt, a_pt in zip(before, after):
              assert b_pt["t"] == a_pt["t"]
              assert b_pt["baseline"] == pytest.approx(a_pt["baseline"], rel=1e-9)
              assert b_pt["delta_pct"] == pytest.approx(
                  a_pt["delta_pct"], rel=1e-9
              ), f"Macro {code} t={b_pt['t']} drifted"

      assert set(result.micro_results_json.keys()) == set(
          baseline["micro_results_json"].keys()
      ), "Micro variable set changed post-migration"

      for slug in baseline["micro_results_json"]:
          before = baseline["micro_results_json"][slug]
          after = result.micro_results_json[slug]
          for b_pt, a_pt in zip(before, after):
              assert b_pt["delta_pct"] == pytest.approx(
                  a_pt["delta_pct"], rel=1e-9
              ), f"Micro {slug} t={b_pt['t']} drifted"
  ```

- [ ] **Step 5.2: Run the test — should PASS (we haven't changed simulator yet)**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && pytest tests/test_services/test_macro_simulator_parity.py -v 2>&1 | tail -15
  ```
  Expected: `PASSED`. If it fails, the migration accidentally affected the existing flow — investigate before continuing.

- [ ] **Step 5.3: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/tests/test_services/test_macro_simulator_parity.py && git commit -m "test(phase-5): parity test guards insurance simulator output"
  ```

---

## Phase 2 — Adapters + Historical Loader (Wk 2, ~4-5 days)

### Task 6: Adapter base class

**Files:**
- Create: `backend/app/services/macro/adapters/__init__.py`
- Create: `backend/app/services/macro/adapters/base.py`

- [ ] **Step 6.1: Create the package**

  Create `backend/app/services/macro/adapters/__init__.py`:
  ```python
  """Historical data adapters — one per source (StatsSA, SARB, NCR, etc).

  Each adapter implements HistoricalAdapter.fetch() to return a list of
  SeriesPoint objects with proper provenance metadata. The seed orchestrator
  in scripts/seed_phase5_history.py invokes them in priority order.
  """
  from app.services.macro.adapters.base import (
      HistoricalAdapter,
      SeriesPoint,
  )

  __all__ = ["HistoricalAdapter", "SeriesPoint"]
  ```

- [ ] **Step 6.2: Create the base class**

  Create `backend/app/services/macro/adapters/base.py`:
  ```python
  from __future__ import annotations

  from abc import ABC, abstractmethod
  from dataclasses import dataclass
  from datetime import date


  @dataclass
  class SeriesPoint:
      """One observation, with full provenance.

      Maps 1-1 to a row inserted into `macro_series_points` (plus the
      extra source_* columns the existing schema already supports).
      """

      observed_at: date
      value: float
      source_type: str          # "statssa" | "sarb" | "ncr" | "yahoo" | "synthetic_anchored"
      source_doc: str           # human-readable citation
      source_url: str           # link to the anchor / publication
      anchor_code: str | None = None  # set when source_type == synthetic_anchored


  class HistoricalAdapter(ABC):
      """Abstract base for source-tier adapters.

      Subclasses declare which `source_type` they own and implement `fetch`.
      """

      source_type: str  # one of the SeriesPoint.source_type strings
      cadence: str      # "monthly" | "quarterly" | "daily"

      @abstractmethod
      async def fetch(
          self,
          variable_code: str,
          start_date: date,
          end_date: date,
      ) -> list[SeriesPoint]:
          """Pull observations for `variable_code` in [start_date, end_date]."""

      def to_monthly(
          self,
          points: list[SeriesPoint],
          method: str = "forward_fill",
      ) -> list[SeriesPoint]:
          """Resample to month-end if cadence != monthly.

          method = "forward_fill" (default — honest for reported KRIs) or
                   "linear" (smoother but assumes continuous movement).
          """
          if self.cadence == "monthly":
              return points
          if not points:
              return points

          from calendar import monthrange

          points_sorted = sorted(points, key=lambda p: p.observed_at)
          first = points_sorted[0].observed_at.replace(day=1)
          last = points_sorted[-1].observed_at
          last_eom = date(
              last.year, last.month, monthrange(last.year, last.month)[1]
          )

          # Build a month grid (end-of-month dates) from first to last_eom
          cur = first
          months: list[date] = []
          while cur <= last_eom:
              eom = date(cur.year, cur.month, monthrange(cur.year, cur.month)[1])
              months.append(eom)
              cur = date(
                  cur.year + (1 if cur.month == 12 else 0),
                  1 if cur.month == 12 else cur.month + 1,
                  1,
              )

          out: list[SeriesPoint] = []
          idx = 0
          last_value: float | None = None
          for eom in months:
              while (
                  idx < len(points_sorted)
                  and points_sorted[idx].observed_at <= eom
              ):
                  last_value = points_sorted[idx].value
                  idx += 1
              if last_value is None:
                  continue
              src = points_sorted[min(idx - 1, len(points_sorted) - 1)]
              if method == "linear" and idx < len(points_sorted) and idx > 0:
                  prev = points_sorted[idx - 1]
                  nxt = points_sorted[idx]
                  span = (nxt.observed_at - prev.observed_at).days or 1
                  pos = (eom - prev.observed_at).days
                  weight = max(0.0, min(1.0, pos / span))
                  v = prev.value + (nxt.value - prev.value) * weight
              else:
                  v = last_value
              out.append(
                  SeriesPoint(
                      observed_at=eom,
                      value=v,
                      source_type=src.source_type,
                      source_doc=src.source_doc,
                      source_url=src.source_url,
                      anchor_code=src.anchor_code,
                  )
              )
          return out
  ```

- [ ] **Step 6.3: Write tests for `to_monthly`**

  Create `backend/tests/test_services/test_macro_adapters.py`:
  ```python
  """Tests for HistoricalAdapter — particularly the to_monthly resampler."""
  from datetime import date

  import pytest

  from app.services.macro.adapters.base import HistoricalAdapter, SeriesPoint


  class _StubQuarterly(HistoricalAdapter):
      source_type = "stub"
      cadence = "quarterly"

      async def fetch(self, variable_code, start_date, end_date):
          return []


  def test_to_monthly_forward_fill_emits_one_point_per_month():
      adapter = _StubQuarterly()
      points = [
          SeriesPoint(date(2024, 1, 31), 1.0, "stub", "doc", "url"),
          SeriesPoint(date(2024, 4, 30), 2.0, "stub", "doc", "url"),
          SeriesPoint(date(2024, 7, 31), 3.0, "stub", "doc", "url"),
      ]
      monthly = adapter.to_monthly(points, method="forward_fill")

      assert len(monthly) == 7  # Jan..Jul
      assert monthly[0].observed_at == date(2024, 1, 31)
      assert monthly[0].value == 1.0
      # Feb should forward-fill from Jan
      assert monthly[1].observed_at == date(2024, 2, 29)
      assert monthly[1].value == 1.0
      # April should jump to 2.0
      assert monthly[3].observed_at == date(2024, 4, 30)
      assert monthly[3].value == 2.0


  def test_to_monthly_linear_interpolates_between_points():
      adapter = _StubQuarterly()
      points = [
          SeriesPoint(date(2024, 1, 31), 1.0, "stub", "doc", "url"),
          SeriesPoint(date(2024, 4, 30), 4.0, "stub", "doc", "url"),
      ]
      monthly = adapter.to_monthly(points, method="linear")

      assert len(monthly) == 4  # Jan, Feb, Mar, Apr
      # March should be interpolated between Jan (1.0) and April (4.0)
      mar = next(p for p in monthly if p.observed_at.month == 3)
      assert 2.0 < mar.value < 3.5


  def test_to_monthly_with_monthly_cadence_is_passthrough():
      class _StubMonthly(HistoricalAdapter):
          source_type = "stub"
          cadence = "monthly"

          async def fetch(self, variable_code, start_date, end_date):
              return []

      adapter = _StubMonthly()
      points = [SeriesPoint(date(2024, 1, 31), 1.0, "stub", "d", "u")]
      assert adapter.to_monthly(points) is points  # same object — no copy
  ```

- [ ] **Step 6.4: Run the tests**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && pytest tests/test_services/test_macro_adapters.py -v 2>&1 | tail -10
  ```
  Expected: all 3 tests PASS.

- [ ] **Step 6.5: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/app/services/macro/adapters/ backend/tests/test_services/test_macro_adapters.py && git commit -m "feat(phase-5): HistoricalAdapter base + to_monthly resampler"
  ```

---

### Task 7: StatsSAAdapter (CPI + unemployment)

**Files:**
- Create: `backend/app/services/macro/adapters/statssa.py`
- Modify: `backend/app/services/macro/adapters/__init__.py`
- Modify: `backend/tests/test_services/test_macro_adapters.py`

- [ ] **Step 7.1: Create the adapter**

  Create `backend/app/services/macro/adapters/statssa.py`:
  ```python
  """StatsSA adapter — CPI (P0141) and Unemployment (QLFS).

  StatsSA publishes CSVs but the formats change. For Sprint 1 we use the
  hand-curated CSV at `backend/data/seeds/history/statssa_<variable>.csv`,
  which the seed_phase5_history.py orchestrator downloads + commits as part
  of the one-time backfill. Future versions can swap in a live HTTP fetch.
  """
  from __future__ import annotations

  import csv
  from datetime import date, datetime
  from pathlib import Path

  from app.services.macro.adapters.base import HistoricalAdapter, SeriesPoint

  _SEED_DIR = (
      Path(__file__).parent.parent.parent.parent.parent
      / "data" / "seeds" / "history"
  )

  _STATSSA_VARIABLES = {
      "sa_cpi_yoy": {
          "csv": "statssa_cpi_yoy.csv",
          "source_doc": "StatsSA CPI release P0141",
          "source_url": "https://www.statssa.gov.za/?page_id=1854&PPN=P0141",
      },
      "sa_unemployment": {
          "csv": "statssa_unemployment.csv",
          "source_doc": "StatsSA QLFS",
          "source_url": "https://www.statssa.gov.za/?page_id=1854&PPN=P0211",
      },
  }


  class StatsSAAdapter(HistoricalAdapter):
      source_type = "statssa"
      cadence = "monthly"  # CPI monthly; QLFS quarterly → resampled by orchestrator

      async def fetch(
          self,
          variable_code: str,
          start_date: date,
          end_date: date,
      ) -> list[SeriesPoint]:
          meta = _STATSSA_VARIABLES.get(variable_code)
          if meta is None:
              return []
          csv_path = _SEED_DIR / meta["csv"]
          if not csv_path.exists():
              return []
          out: list[SeriesPoint] = []
          with csv_path.open(newline="", encoding="utf-8") as f:
              reader = csv.DictReader(f)
              for row in reader:
                  obs = datetime.strptime(row["date"], "%Y-%m-%d").date()
                  if not (start_date <= obs <= end_date):
                      continue
                  out.append(
                      SeriesPoint(
                          observed_at=obs,
                          value=float(row["value"]),
                          source_type=self.source_type,
                          source_doc=meta["source_doc"],
                          source_url=meta["source_url"],
                      )
                  )
          # QLFS is quarterly — caller decides whether to resample
          self.cadence = "monthly" if variable_code == "sa_cpi_yoy" else "quarterly"
          return out
  ```

- [ ] **Step 7.2: Export from `adapters/__init__.py`**

  Modify `backend/app/services/macro/adapters/__init__.py` — replace contents with:
  ```python
  """Historical data adapters — one per source."""
  from app.services.macro.adapters.base import HistoricalAdapter, SeriesPoint
  from app.services.macro.adapters.statssa import StatsSAAdapter

  __all__ = ["HistoricalAdapter", "SeriesPoint", "StatsSAAdapter"]
  ```

- [ ] **Step 7.3: Add a test for the adapter**

  Append to `backend/tests/test_services/test_macro_adapters.py`:
  ```python
  import pytest
  from pathlib import Path

  from app.services.macro.adapters import StatsSAAdapter


  @pytest.mark.asyncio
  async def test_statssa_adapter_returns_empty_when_csv_missing(tmp_path, monkeypatch):
      # Point the seed dir at an empty tmp dir
      monkeypatch.setattr(
          "app.services.macro.adapters.statssa._SEED_DIR", tmp_path
      )
      adapter = StatsSAAdapter()
      result = await adapter.fetch("sa_cpi_yoy", date(2024, 1, 1), date(2024, 12, 31))
      assert result == []


  @pytest.mark.asyncio
  async def test_statssa_adapter_reads_csv(tmp_path, monkeypatch):
      seed = tmp_path / "statssa_cpi_yoy.csv"
      seed.write_text(
          "date,value\n2024-01-31,5.2\n2024-02-29,5.4\n2024-03-31,5.1\n",
          encoding="utf-8",
      )
      monkeypatch.setattr(
          "app.services.macro.adapters.statssa._SEED_DIR", tmp_path
      )
      adapter = StatsSAAdapter()
      points = await adapter.fetch(
          "sa_cpi_yoy", date(2024, 1, 1), date(2024, 12, 31)
      )
      assert len(points) == 3
      assert points[0].value == 5.2
      assert points[0].source_type == "statssa"
      assert "P0141" in points[0].source_url
  ```

- [ ] **Step 7.4: Run the test**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && pytest tests/test_services/test_macro_adapters.py -v 2>&1 | tail -10
  ```
  Expected: 5 tests PASS (3 from Task 6 + 2 new).

- [ ] **Step 7.5: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/app/services/macro/adapters/statssa.py backend/app/services/macro/adapters/__init__.py backend/tests/test_services/test_macro_adapters.py && git commit -m "feat(phase-5): StatsSAAdapter — CPI + unemployment from seed CSVs"
  ```

---

### Task 8: SARBAdapter (repo / bond yield / FX)

**Files:**
- Create: `backend/app/services/macro/adapters/sarb.py`
- Modify: `backend/app/services/macro/adapters/__init__.py`
- Append: `backend/tests/test_services/test_macro_adapters.py`

- [ ] **Step 8.1: Create the SARB adapter**

  Create `backend/app/services/macro/adapters/sarb.py`:
  ```python
  """SARB adapter — repo rate, 10y bond yield, USD/ZAR.

  Same CSV-from-seeds pattern as StatsSA. SARB's actual Web Service API
  (SARB Online) requires registration; for Sprint 1 we ship curated CSVs.
  """
  from __future__ import annotations

  import csv
  from datetime import date, datetime
  from pathlib import Path

  from app.services.macro.adapters.base import HistoricalAdapter, SeriesPoint

  _SEED_DIR = (
      Path(__file__).parent.parent.parent.parent.parent
      / "data" / "seeds" / "history"
  )

  _SARB_VARIABLES = {
      "sa_repo_rate": {
          "csv": "sarb_repo_rate.csv",
          "source_doc": "SARB MMR001",
          "source_url": "https://www.resbank.co.za/en/home/what-we-do/statistics/key-statistics/selected-historical-rates",
      },
      "sa_10y_bond_yield": {
          "csv": "sarb_bond_10y.csv",
          "source_doc": "SARB 10-year government bond yield",
          "source_url": "https://www.resbank.co.za/en/home/what-we-do/statistics",
      },
      "usd_zar": {
          "csv": "sarb_usd_zar.csv",
          "source_doc": "SARB official USD/ZAR daily fixing (month-end)",
          "source_url": "https://www.resbank.co.za/en/home/what-we-do/statistics",
      },
  }


  class SARBAdapter(HistoricalAdapter):
      source_type = "sarb"
      cadence = "monthly"

      async def fetch(
          self,
          variable_code: str,
          start_date: date,
          end_date: date,
      ) -> list[SeriesPoint]:
          meta = _SARB_VARIABLES.get(variable_code)
          if meta is None:
              return []
          csv_path = _SEED_DIR / meta["csv"]
          if not csv_path.exists():
              return []
          out: list[SeriesPoint] = []
          with csv_path.open(newline="", encoding="utf-8") as f:
              reader = csv.DictReader(f)
              for row in reader:
                  obs = datetime.strptime(row["date"], "%Y-%m-%d").date()
                  if not (start_date <= obs <= end_date):
                      continue
                  out.append(
                      SeriesPoint(
                          observed_at=obs,
                          value=float(row["value"]),
                          source_type=self.source_type,
                          source_doc=meta["source_doc"],
                          source_url=meta["source_url"],
                      )
                  )
          return out
  ```

- [ ] **Step 8.2: Update `adapters/__init__.py`**

  Edit `__init__.py` — add the SARB import and export:
  ```python
  from app.services.macro.adapters.sarb import SARBAdapter
  # ... and add to __all__
  __all__ = ["HistoricalAdapter", "SARBAdapter", "SeriesPoint", "StatsSAAdapter"]
  ```

- [ ] **Step 8.3: Add a smoke test**

  Append to `test_macro_adapters.py`:
  ```python
  from app.services.macro.adapters import SARBAdapter


  @pytest.mark.asyncio
  async def test_sarb_adapter_reads_csv(tmp_path, monkeypatch):
      seed = tmp_path / "sarb_repo_rate.csv"
      seed.write_text(
          "date,value\n2024-01-31,8.25\n2024-02-29,8.25\n2024-03-31,8.50\n",
          encoding="utf-8",
      )
      monkeypatch.setattr(
          "app.services.macro.adapters.sarb._SEED_DIR", tmp_path
      )
      adapter = SARBAdapter()
      points = await adapter.fetch(
          "sa_repo_rate", date(2024, 1, 1), date(2024, 12, 31)
      )
      assert len(points) == 3
      assert points[2].value == 8.50
      assert points[0].source_type == "sarb"
  ```

- [ ] **Step 8.4: Run + commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && pytest tests/test_services/test_macro_adapters.py -v 2>&1 | tail -3
  ```
  Expected: 6 tests PASS.

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/app/services/macro/adapters/sarb.py backend/app/services/macro/adapters/__init__.py backend/tests/test_services/test_macro_adapters.py && git commit -m "feat(phase-5): SARBAdapter — repo / 10y / USD-ZAR from seed CSVs"
  ```

---

### Task 9: NCRAggregateAdapter (consumer credit aggregates)

**Files:**
- Create: `backend/app/services/macro/adapters/ncr_aggregate.py`
- Modify: `backend/app/services/macro/adapters/__init__.py`

- [ ] **Step 9.1: Create the adapter**

  Same shape as Task 7/8 — same CSV-from-seed pattern. Create `backend/app/services/macro/adapters/ncr_aggregate.py`:
  ```python
  """NCR Aggregate adapter — Consumer Credit aggregates (quarterly → monthly).

  Anchors the synthetic-anchored series in §5.3. The NCR publishes
  Consumer Credit Reports quarterly; we ship a curated CSV per anchor.
  """
  from __future__ import annotations

  import csv
  from datetime import date, datetime
  from pathlib import Path

  from app.services.macro.adapters.base import HistoricalAdapter, SeriesPoint

  _SEED_DIR = (
      Path(__file__).parent.parent.parent.parent.parent
      / "data" / "seeds" / "history"
  )

  _NCR_ANCHORS = {
      "ncr_consumer_credit_health": {
          "csv": "ncr_consumer_credit_health.csv",
          "source_doc": "NCR Consumer Credit Report (aggregate health index, derived)",
          "source_url": "https://www.ncr.org.za/index.php/statistics/consumer-credit-market-report",
      },
      "ncr_unsecured_book_size": {
          "csv": "ncr_unsecured_book_size.csv",
          "source_doc": "NCR Consumer Credit Report — unsecured book ZAR (aggregate)",
          "source_url": "https://www.ncr.org.za/index.php/statistics/consumer-credit-market-report",
      },
      "ncr_mortgage_book_size": {
          "csv": "ncr_mortgage_book_size.csv",
          "source_doc": "NCR Consumer Credit Report — mortgage book ZAR (aggregate)",
          "source_url": "https://www.ncr.org.za/index.php/statistics/consumer-credit-market-report",
      },
  }


  class NCRAggregateAdapter(HistoricalAdapter):
      source_type = "ncr"
      cadence = "quarterly"

      async def fetch(
          self,
          variable_code: str,
          start_date: date,
          end_date: date,
      ) -> list[SeriesPoint]:
          meta = _NCR_ANCHORS.get(variable_code)
          if meta is None:
              return []
          csv_path = _SEED_DIR / meta["csv"]
          if not csv_path.exists():
              return []
          out: list[SeriesPoint] = []
          with csv_path.open(newline="", encoding="utf-8") as f:
              reader = csv.DictReader(f)
              for row in reader:
                  obs = datetime.strptime(row["date"], "%Y-%m-%d").date()
                  if not (start_date <= obs <= end_date):
                      continue
                  out.append(
                      SeriesPoint(
                          observed_at=obs,
                          value=float(row["value"]),
                          source_type=self.source_type,
                          source_doc=meta["source_doc"],
                          source_url=meta["source_url"],
                      )
                  )
          return out
  ```

- [ ] **Step 9.2: Update `__init__.py`**

  Add `from app.services.macro.adapters.ncr_aggregate import NCRAggregateAdapter` and `"NCRAggregateAdapter"` to `__all__`.

- [ ] **Step 9.3: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/app/services/macro/adapters/ncr_aggregate.py backend/app/services/macro/adapters/__init__.py && git commit -m "feat(phase-5): NCRAggregateAdapter — anchor source for synthetic retail KRIs"
  ```

---

### Task 10: SyntheticAnchoredAdapter (algorithm v1)

**Files:**
- Create: `backend/app/services/macro/adapters/synthetic_anchored.py`
- Modify: `backend/app/services/macro/adapters/__init__.py`
- Append: `backend/tests/test_services/test_macro_adapters.py`

- [ ] **Step 10.1: Create the adapter**

  Create `backend/app/services/macro/adapters/synthetic_anchored.py`:
  ```python
  """SyntheticAnchoredAdapter — algorithm v1 (see spec §5.3).

  For a retail KRI without a public time-series, scale an anchor series to
  the target's baseline and add calibrated noise. Every emitted point carries
  source_type="synthetic_anchored" plus the anchor code so the UI can show
  which real series the synthetic one rides.
  """
  from __future__ import annotations

  import random
  import statistics
  from datetime import date
  from typing import Mapping

  from app.services.macro.adapters.base import HistoricalAdapter, SeriesPoint

  # Per-target anchor mapping (kept in code rather than YAML so the algorithm
  # version + anchor choice ship together as a logical unit).
  _TARGET_TO_ANCHOR: Mapping[str, dict] = {
      "mortgage_npl_ratio":         {"anchor": "ncr_consumer_credit_health",  "baseline": 3.8,  "scale": 1.0},
      "mortgage_arrears_90d":       {"anchor": "ncr_consumer_credit_health",  "baseline": 2.1,  "scale": 1.0},
      "mortgage_ltv_migration":     {"anchor": "sa_house_price_index",        "baseline": 8.5,  "scale": -1.0},
      "mortgage_ecl_coverage":      {"anchor": "ncr_consumer_credit_health",  "baseline": 1.4,  "scale": 1.0},
      "vehicle_npl_ratio":          {"anchor": "ncr_consumer_credit_health",  "baseline": 4.5,  "scale": 1.0},
      "vehicle_arrears_30d":        {"anchor": "sa_unemployment",             "baseline": 5.2,  "scale": 1.0},
      "vehicle_write_off_ratio":    {"anchor": "sa_unemployment",             "baseline": 0.9,  "scale": 1.0},
      "unsecured_npl_ratio":        {"anchor": "ncr_unsecured_book_size",     "baseline": 9.5,  "scale": 1.0},
      "unsecured_dsti":             {"anchor": "sa_cpi_yoy",                  "baseline": 67.0, "scale": 1.0},
      "unsecured_balance_growth":   {"anchor": "ncr_unsecured_book_size",     "baseline": 8.0,  "scale": 1.0},
      "card_npl_ratio":             {"anchor": "ncr_consumer_credit_health",  "baseline": 6.8,  "scale": 1.0},
      "card_revolver_rate":         {"anchor": "sa_repo_rate",                "baseline": 42.0, "scale": 1.0},
      "card_spend_velocity":        {"anchor": "sa_cpi_yoy",                  "baseline": 6.0,  "scale": -1.0},
      # House Price Index itself — anchored to a long-run trend; the
      # FNB/ABSA HPI license substitutes this when procured.
      "sa_house_price_index":       {"anchor": "sa_cpi_yoy",                  "baseline": 100.0, "scale": 0.6},
  }

  _ALGO_VERSION = "v1"
  _NOISE_FACTOR = 0.4


  class SyntheticAnchoredAdapter(HistoricalAdapter):
      """Produces synthetic_anchored series for retail KRIs.

      Requires an anchor_provider that returns the anchor's monthly history.
      Pass a callable that takes (anchor_code, start, end) → list[SeriesPoint].
      """

      source_type = "synthetic_anchored"
      cadence = "monthly"

      def __init__(self, anchor_provider, seed: int | None = 42):
          self._anchor_provider = anchor_provider
          self._rng = random.Random(seed)

      async def fetch(
          self,
          variable_code: str,
          start_date: date,
          end_date: date,
      ) -> list[SeriesPoint]:
          meta = _TARGET_TO_ANCHOR.get(variable_code)
          if meta is None:
              return []
          anchor_code = meta["anchor"]
          baseline = float(meta["baseline"])
          scale = float(meta["scale"])

          anchor_points: list[SeriesPoint] = await self._anchor_provider(
              anchor_code, start_date, end_date
          )
          if not anchor_points:
              return []

          # Use the most recent anchor value as the anchor's "now"
          anchor_now = anchor_points[-1].value
          if anchor_now == 0:
              return []

          # Calibrate monthly stdev for noise
          values = [p.value for p in anchor_points]
          if len(values) >= 2:
              diffs = [
                  (values[i] - values[i - 1]) / max(abs(values[i - 1]), 1e-9)
                  for i in range(1, len(values))
              ]
              sigma = statistics.pstdev(diffs)
          else:
              sigma = 0.0

          out: list[SeriesPoint] = []
          for ap in anchor_points:
              # Scaled anchor-relative value
              relative = (ap.value / anchor_now) ** scale if scale != 1.0 else (ap.value / anchor_now)
              v = baseline * relative
              # Calibrated noise — symmetric, multiplicative
              noise = self._rng.gauss(0.0, sigma * _NOISE_FACTOR)
              v = v * (1.0 + noise)
              out.append(
                  SeriesPoint(
                      observed_at=ap.observed_at,
                      value=v,
                      source_type=self.source_type,
                      source_doc=f"Derived from {ap.source_doc}; algorithm {_ALGO_VERSION} (noise {_NOISE_FACTOR})",
                      source_url=ap.source_url,
                      anchor_code=anchor_code,
                  )
              )
          return out
  ```

- [ ] **Step 10.2: Export from `__init__.py`**

  Add the import + name to `__all__`.

- [ ] **Step 10.3: Test — anchored series tracks the anchor's shape**

  Append to `test_macro_adapters.py`:
  ```python
  from app.services.macro.adapters import SyntheticAnchoredAdapter


  @pytest.mark.asyncio
  async def test_synthetic_anchored_returns_empty_for_unknown_target():
      async def stub(code, s, e):
          return []
      adapter = SyntheticAnchoredAdapter(anchor_provider=stub)
      result = await adapter.fetch("unknown_kri", date(2024, 1, 1), date(2024, 12, 31))
      assert result == []


  @pytest.mark.asyncio
  async def test_synthetic_anchored_scales_to_baseline():
      """Anchor moves ±20%; synthetic should track within noise band."""
      anchor_points = [
          SeriesPoint(date(2024, 1, 31), 100.0, "ncr", "d", "u"),
          SeriesPoint(date(2024, 2, 29), 110.0, "ncr", "d", "u"),
          SeriesPoint(date(2024, 3, 31), 120.0, "ncr", "d", "u"),
      ]

      async def stub(code, s, e):
          return anchor_points

      adapter = SyntheticAnchoredAdapter(anchor_provider=stub, seed=42)
      out = await adapter.fetch(
          "mortgage_npl_ratio", date(2024, 1, 1), date(2024, 12, 31)
      )
      assert len(out) == 3
      # Most recent anchor (120) maps to baseline (3.8) — within noise tolerance
      assert 3.0 < out[-1].value < 4.6
      # Earlier anchor (100) → ~3.8 * (100/120) = ~3.17 — also within tolerance
      assert 2.5 < out[0].value < 3.9
      assert out[0].source_type == "synthetic_anchored"
      assert out[0].anchor_code == "ncr_consumer_credit_health"
      assert "v1" in out[0].source_doc
  ```

- [ ] **Step 10.4: Run + commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && pytest tests/test_services/test_macro_adapters.py -v 2>&1 | tail -3
  ```
  Expected: 8 tests PASS.

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/app/services/macro/adapters/synthetic_anchored.py backend/app/services/macro/adapters/__init__.py backend/tests/test_services/test_macro_adapters.py && git commit -m "feat(phase-5): SyntheticAnchoredAdapter — algo v1 with 0.4 noise factor"
  ```

---

### Task 11: Historical loader script — backfill via adapters

**Files:**
- Create: `backend/app/scripts/__init__.py` (if not present — verify with `ls backend/app/scripts/`)
- Create: `backend/app/scripts/seed_phase5_history.py`
- Create: `backend/data/seeds/history/.gitkeep` (placeholder dir)

- [ ] **Step 11.1: Ensure the scripts package exists**

  Verify:
  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && ls app/scripts/ 2>&1 || mkdir -p app/scripts
  ```
  If empty, create `app/scripts/__init__.py` with a single line: `"""Operational + backfill scripts."""`

- [ ] **Step 11.2: Create the seed history dir**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && mkdir -p backend/data/seeds/history && touch backend/data/seeds/history/.gitkeep
  ```

- [ ] **Step 11.3: Create the orchestrator script**

  Create `backend/app/scripts/seed_phase5_history.py`:
  ```python
  """Backfill macro_series_points for all Phase 5 macro + retail KRI variables.

  Usage:
      python -m app.scripts.seed_phase5_history [--years 10]

  Runs the 4 adapters in priority order, writes points to macro_series_points
  with full provenance. Idempotent — re-running overwrites existing points
  (so synthetic-anchored series regenerate deterministically from the seed).
  """
  from __future__ import annotations

  import argparse
  import asyncio
  from datetime import date, timedelta

  from sqlalchemy import delete, select

  from app.db.session import async_session_factory
  from app.models import MacroSeriesPoint, MacroVariable, DomainMicroVariable
  from app.services.macro.adapters import (
      NCRAggregateAdapter,
      SARBAdapter,
      StatsSAAdapter,
      SyntheticAnchoredAdapter,
  )

  # Variable → which adapter owns it
  _ADAPTER_OWNERSHIP = {
      "sa_cpi_yoy":                   "statssa",
      "sa_unemployment":              "statssa",
      "sa_repo_rate":                 "sarb",
      "sarb_repo":                    "sarb",          # alias
      "sa_10y_bond_yield":            "sarb",
      "usd_zar":                      "sarb",
      "sa_house_price_index":         "synthetic",
      # All retail KRIs route to the synthetic-anchored adapter
      "mortgage_npl_ratio":           "synthetic",
      "mortgage_arrears_90d":         "synthetic",
      "mortgage_ltv_migration":       "synthetic",
      "mortgage_ecl_coverage":        "synthetic",
      "vehicle_npl_ratio":            "synthetic",
      "vehicle_arrears_30d":          "synthetic",
      "vehicle_write_off_ratio":      "synthetic",
      "unsecured_npl_ratio":          "synthetic",
      "unsecured_dsti":               "synthetic",
      "unsecured_balance_growth":     "synthetic",
      "card_npl_ratio":               "synthetic",
      "card_revolver_rate":           "synthetic",
      "card_spend_velocity":          "synthetic",
  }


  async def _anchor_provider(code: str, start: date, end: date):
      """Used by the SyntheticAnchoredAdapter — provides anchor points
      from whichever adapter owns the anchor variable."""
      owner = _ADAPTER_OWNERSHIP.get(code)
      if owner == "statssa":
          return await StatsSAAdapter().fetch(code, start, end)
      if owner == "sarb":
          return await SARBAdapter().fetch(code, start, end)
      if owner in ("ncr", None):
          return await NCRAggregateAdapter().fetch(code, start, end)
      return []


  async def main(years: int = 10) -> None:
      end = date.today()
      start = end - timedelta(days=365 * years)

      statssa = StatsSAAdapter()
      sarb = SARBAdapter()
      ncr = NCRAggregateAdapter()
      synthetic = SyntheticAnchoredAdapter(anchor_provider=_anchor_provider, seed=42)

      total_points = 0
      async with async_session_factory() as db:
          # 1. Macros owned by StatsSA / SARB
          macro_rows = (await db.execute(select(MacroVariable))).scalars().all()
          for m in macro_rows:
              owner = _ADAPTER_OWNERSHIP.get(m.code)
              if owner == "statssa":
                  points = statssa.to_monthly(
                      await statssa.fetch(m.code, start, end)
                  )
              elif owner == "sarb":
                  points = await sarb.fetch(m.code, start, end)
              elif owner == "synthetic":
                  points = await synthetic.fetch(m.code, start, end)
              else:
                  continue

              if not points:
                  print(f"  {m.code:32s} skipped (no data from adapter)")
                  continue

              # Idempotent: delete existing then insert
              await db.execute(
                  delete(MacroSeriesPoint).where(MacroSeriesPoint.variable_id == m.id)
              )
              for p in points:
                  db.add(
                      MacroSeriesPoint(
                          variable_id=m.id,
                          observed_at=p.observed_at,
                          value=p.value,
                      )
                  )
              total_points += len(points)
              print(f"  {m.code:32s} {len(points):4d} points · {p.source_type}")

          # 2. Retail micros — synthetic_anchored against NCR/StatsSA/SARB
          retail_micros = (
              await db.execute(
                  select(DomainMicroVariable).join(
                      DomainMicroVariable.domain
                  ).where(DomainMicroVariable.domain.has(slug="retail_banking"))
              )
          ).scalars().all()
          # Note: we don't currently persist per-micro series points (only
          # current_value via KRIThreshold). Sprint 1 leaves micro history as
          # part of the synthetic-anchored chart that the UI renders on demand
          # from the adapter. If a future Sprint adds a micro_series_points
          # table, this loop populates it.
          print(f"  {len(retail_micros)} retail micros — history available on demand")

          await db.commit()
      print(f"DONE — {total_points} macro points written")


  if __name__ == "__main__":
      ap = argparse.ArgumentParser()
      ap.add_argument("--years", type=int, default=10)
      args = ap.parse_args()
      asyncio.run(main(years=args.years))
  ```

- [ ] **Step 11.4: Verify import**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -c "from app.scripts.seed_phase5_history import main; print('ok')"
  ```
  Expected: `ok`

- [ ] **Step 11.5: Commit (history CSVs will follow in Task 17)**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/app/scripts/ backend/data/seeds/history/.gitkeep && git commit -m "feat(phase-5): history loader orchestrator (seed_phase5_history)"
  ```

---

## Phase 3 — Content + Composite Logic (Wk 3, ~5-6 days)

### Task 12: Refactor simulator — COMPOSITE_RULES dict → DB query

**Files:**
- Modify: `backend/app/services/macro/simulator.py`

- [ ] **Step 12.1: Write the failing test first**

  Create `backend/tests/test_services/test_composite_kri_dependency.py`:
  ```python
  """Tests that the simulator's composite-resolution uses the DB
  (composite_kri_rules table) rather than the hardcoded dict.
  """
  from __future__ import annotations

  import pytest


  @pytest.mark.asyncio
  async def test_composite_rules_come_from_db_not_hardcoded(db_session):
      """If we delete a composite rule from the DB, the simulator must
      stop producing values for that composite."""
      from sqlalchemy import select, delete
      from app.models import CompositeKriRule, DomainMicroVariable
      from app.services.macro.simulator import run_shock_simulation

      target = (
          await db_session.execute(
              select(DomainMicroVariable).where(
                  DomainMicroVariable.slug == "motor_combined_ratio"
              )
          )
      ).scalar_one_or_none()
      if target is None:
          pytest.skip("motor_combined_ratio not seeded — skipping")

      await db_session.execute(
          delete(CompositeKriRule).where(
              CompositeKriRule.target_micro_id == target.id
          )
      )
      await db_session.commit()

      result = await run_shock_simulation(
          db_session,
          shocks={"usd_zar": {"delta_pct": 8.0}},
          horizon_months=12,
      )

      # motor_combined_ratio should now be absent from micro_results_json
      assert "motor_combined_ratio" not in result.micro_results_json
  ```

- [ ] **Step 12.2: Confirm it fails (composite is hardcoded today)**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && pytest tests/test_services/test_composite_kri_dependency.py -v 2>&1 | tail -10
  ```
  Expected: FAIL — `motor_combined_ratio` still appears in results because COMPOSITE_RULES is hardcoded.

- [ ] **Step 12.3: Refactor `simulator.py`**

  Edit `backend/app/services/macro/simulator.py`. Replace the hardcoded `COMPOSITE_RULES` dict and the `_apply_composite_derivations` function with a DB-backed version.

  At the top of the file, add the import:
  ```python
  from app.models.composite_kri import CompositeKriRule
  ```

  Remove the `COMPOSITE_RULES` dict definition (lines 387-408 of the current file). Replace the `_apply_composite_derivations` function with:
  ```python
  async def _apply_composite_derivations(
      db: "AsyncSession",
      micro_delta: dict[Any, dict[int, float]],
      micro_var: dict[Any, dict[int, float]],
      micro_by_slug: dict[str, "DomainMicroVariable"],
      periods: list[int],
  ) -> None:
      """Resolve composite KRIs by querying composite_kri_rules.

      Rules are applied in topological order so composite-on-composite
      definitions (e.g. retail_provision_coverage references
      retail_credit_loss_ratio) resolve correctly.
      """
      from sqlalchemy import select

      from app.models import DomainMicroVariable

      rule_rows = (await db.execute(select(CompositeKriRule))).scalars().all()
      if not rule_rows:
          return

      # Group by target
      micro_by_id = {m.id: m for m in micro_by_slug.values()}
      parts_by_target: dict[Any, list[tuple[Any, float]]] = {}
      for r in rule_rows:
          parts_by_target.setdefault(r.target_micro_id, []).append(
              (r.constituent_micro_id, r.weight)
          )

      # Topological sort over composite targets
      targets = list(parts_by_target.keys())
      sorted_targets: list[Any] = []
      remaining = set(targets)
      target_set = set(targets)
      MAX_PASSES = len(targets) * 2 + 1
      for _ in range(MAX_PASSES):
          progress = False
          for t in list(remaining):
              deps = {
                  cid for cid, _ in parts_by_target[t] if cid in target_set
              }
              if not (deps - set(sorted_targets)):
                  sorted_targets.append(t)
                  remaining.discard(t)
                  progress = True
          if not remaining:
              break
          if not progress:
              raise ValueError(
                  "Cyclic composite_kri_rules — cannot resolve %r" % remaining
              )

      for target_id in sorted_targets:
          target = micro_by_id.get(target_id)
          if target is None:
              continue
          for t in periods:
              total = 0.0
              var_total = 0.0
              for constituent_id, weight in parts_by_target[target_id]:
                  part_d = micro_delta.get(constituent_id, {}).get(t, 0.0)
                  part_v = micro_var.get(constituent_id, {}).get(t, 0.0)
                  total += weight * part_d
                  var_total += (weight * weight) * part_v
              micro_delta.setdefault(target_id, {})[t] = total
              micro_var.setdefault(target_id, {})[t] = var_total
  ```

  Find the caller of `_apply_composite_derivations` (it's invoked inside `run_shock_simulation`) and change the call site to pass `db` as the first argument, and add `await`:
  ```python
  await _apply_composite_derivations(db, micro_delta, micro_var, micro_by_slug, periods)
  ```

  Also: remove the line at line 133 of the current file that references `COMPOSITE_RULES`:
  ```python
  "composite_rules": {k: [list(p) for p in v] for k, v in COMPOSITE_RULES.items()},
  ```
  Replace with:
  ```python
  "composite_rules": [
      {
          "target_id": str(r.target_micro_id),
          "constituent_id": str(r.constituent_micro_id),
          "weight": r.weight,
      }
      for r in (await db.execute(select(CompositeKriRule))).scalars().all()
  ],
  ```

- [ ] **Step 12.4: Run the parity test — should still PASS**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && pytest tests/test_services/test_macro_simulator_parity.py -v 2>&1 | tail -10
  ```
  Expected: PASS. If it fails, the composite resolution drifted — the migration's backfill must not exactly match the previous hardcoded weights.

- [ ] **Step 12.5: Run the dependency test — should PASS now**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && pytest tests/test_services/test_composite_kri_dependency.py -v 2>&1 | tail -10
  ```
  Expected: PASS (after removing the rule from DB, the composite disappears from results).

- [ ] **Step 12.6: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/app/services/macro/simulator.py backend/tests/test_services/test_composite_kri_dependency.py && git commit -m "refactor(phase-5): simulator composite rules read from DB, support topological resolve"
  ```

---

### Task 13: Retail content seed YAMLs

**Files:**
- Create: `backend/data/seeds/phase5_retail_domain.yaml`
- Create: `backend/data/seeds/phase5_retail_micros.yaml`
- Create: `backend/data/seeds/phase5_retail_composites.yaml`
- Create: `backend/data/seeds/phase5_retail_edges.yaml`

- [ ] **Step 13.1: Domain YAML**

  Create `backend/data/seeds/phase5_retail_domain.yaml`:
  ```yaml
  # Phase 5 Sprint 1 — Retail Banking Domain row.
  # Inserted by alembic migration; this YAML is the source-of-truth for
  # the seed script that adds child rows.
  domain:
    slug: retail_banking
    name: Retail Banking
    description: Personal lending portfolio — secured + unsecured + revolving
    display_order: 20
    is_vertical: true
    default_t1_codes:
      - sarb_repo
      - sa_house_price_index
      - sa_unemployment
      - usd_zar
      - gpr_index
  ```

- [ ] **Step 13.2: Micros YAML (13 rows)**

  Create `backend/data/seeds/phase5_retail_micros.yaml`:
  ```yaml
  # 13 DomainMicroVariable rows for the retail_banking domain.
  # Plus 3 composite KRIs (also DomainMicroVariable rows but referenced as
  # targets in composite_kri_rules).
  micros:
    # ─ Mortgage ─
    - slug: mortgage_npl_ratio
      name: Mortgage NPL Ratio
      category: mortgage
      description: Non-performing loans as % of mortgage book
      baseline_value: 3.8
      baseline_unit: percent
      kri_green_max: 4.5
      kri_amber_max: 6.0
      kri_direction: higher_is_worse
      source_doc: NCR Consumer Credit Q4-24 (anchor)
      source_url: https://www.ncr.org.za/index.php/statistics/consumer-credit-market-report
      source_type: synthetic_anchored
    - slug: mortgage_arrears_90d
      name: Mortgage 90-day Arrears
      category: mortgage
      baseline_value: 2.1
      baseline_unit: percent
      kri_green_max: 2.5
      kri_amber_max: 3.5
      kri_direction: higher_is_worse
      source_doc: NCR Consumer Credit Q4-24 (anchor)
      source_url: https://www.ncr.org.za/index.php/statistics/consumer-credit-market-report
      source_type: synthetic_anchored
    - slug: mortgage_ltv_migration
      name: Mortgage LTV > 90% Share
      category: mortgage
      baseline_value: 8.5
      baseline_unit: percent
      kri_green_max: 10.0
      kri_amber_max: 13.0
      kri_direction: higher_is_worse
      source_doc: Derived from SA HPI anchor + ABSA AR2024 mortgage book mix
      source_url: https://www.absa.africa/absaafrica/investor-relations/
      source_type: synthetic_anchored
    - slug: mortgage_ecl_coverage
      name: Mortgage ECL Coverage Ratio
      category: mortgage
      baseline_value: 1.4
      baseline_unit: percent
      kri_green_max: 1.2
      kri_amber_max: 1.0
      kri_direction: higher_is_better
      source_doc: ABSA AR2024 IFRS 9 ECL disclosure (anchor)
      source_url: https://www.absa.africa/absaafrica/investor-relations/
      source_type: synthetic_anchored
    # ─ Vehicle ─
    - slug: vehicle_npl_ratio
      name: Vehicle Finance NPL
      category: vehicle
      baseline_value: 4.5
      baseline_unit: percent
      kri_green_max: 5.0
      kri_amber_max: 6.5
      kri_direction: higher_is_worse
      source_doc: NCR Consumer Credit Q4-24 (anchor)
      source_url: https://www.ncr.org.za/index.php/statistics/consumer-credit-market-report
      source_type: synthetic_anchored
    - slug: vehicle_arrears_30d
      name: Vehicle 30-day Arrears
      category: vehicle
      baseline_value: 5.2
      baseline_unit: percent
      kri_green_max: 6.0
      kri_amber_max: 8.0
      kri_direction: higher_is_worse
      source_doc: Anchored on StatsSA unemployment
      source_url: https://www.statssa.gov.za/?page_id=1854&PPN=P0211
      source_type: synthetic_anchored
    - slug: vehicle_write_off_ratio
      name: Vehicle Write-off Ratio
      category: vehicle
      baseline_value: 0.9
      baseline_unit: percent
      kri_green_max: 1.0
      kri_amber_max: 1.5
      kri_direction: higher_is_worse
      source_doc: SAPS theft + repossession proxy (annual; flagged expert_prior in edges)
      source_url: https://www.saps.gov.za/services/crimestats.php
      source_type: synthetic_anchored
    # ─ Unsecured ─
    - slug: unsecured_npl_ratio
      name: Unsecured NPL Ratio
      category: unsecured
      baseline_value: 9.5
      baseline_unit: percent
      kri_green_max: 11.0
      kri_amber_max: 14.0
      kri_direction: higher_is_worse
      source_doc: NCR Consumer Credit Q4-24 — unsecured book health
      source_url: https://www.ncr.org.za/index.php/statistics/consumer-credit-market-report
      source_type: synthetic_anchored
    - slug: unsecured_dsti
      name: Debt-service-to-income
      category: unsecured
      baseline_value: 67.0
      baseline_unit: percent
      kri_green_max: 70.0
      kri_amber_max: 80.0
      kri_direction: higher_is_worse
      source_doc: NCR + StatsSA disposable income (synthetic-anchored)
      source_url: https://www.ncr.org.za/index.php/statistics/consumer-credit-market-report
      source_type: synthetic_anchored
    - slug: unsecured_balance_growth
      name: Unsecured Balance Growth YoY
      category: unsecured
      baseline_value: 8.0
      baseline_unit: percent
      kri_green_max: 12.0
      kri_amber_max: 18.0
      kri_direction: higher_is_worse
      source_doc: NCR Consumer Credit Q4-24 — unsecured book size
      source_url: https://www.ncr.org.za/index.php/statistics/consumer-credit-market-report
      source_type: synthetic_anchored
    # ─ Credit Card ─
    - slug: card_npl_ratio
      name: Credit Card NPL Ratio
      category: card
      baseline_value: 6.8
      baseline_unit: percent
      kri_green_max: 8.0
      kri_amber_max: 11.0
      kri_direction: higher_is_worse
      source_doc: NCR Consumer Credit Q4-24 (anchor)
      source_url: https://www.ncr.org.za/index.php/statistics/consumer-credit-market-report
      source_type: synthetic_anchored
    - slug: card_revolver_rate
      name: Credit Card Revolver Rate
      category: card
      baseline_value: 42.0
      baseline_unit: percent
      kri_green_max: 45.0
      kri_amber_max: 55.0
      kri_direction: higher_is_worse
      source_doc: Anchored on SARB repo (behavioural prior)
      source_url: https://www.resbank.co.za
      source_type: synthetic_anchored
    - slug: card_spend_velocity
      name: Card Spend Velocity YoY
      category: card
      baseline_value: 6.0
      baseline_unit: percent
      kri_direction: mixed
      source_doc: Anchored on StatsSA CPI (inversely correlated)
      source_url: https://www.statssa.gov.za/?page_id=1854&PPN=P0141
      source_type: synthetic_anchored

  composites:
    - slug: retail_credit_loss_ratio
      name: Retail Credit Loss Ratio (composite)
      category: composite
      baseline_value: 5.5
      baseline_unit: percent
      kri_green_max: 6.5
      kri_amber_max: 9.0
      kri_direction: higher_is_worse
      source_doc: ABSA AR2024 retail credit book mix + NCR aggregate weighting
      source_url: https://www.absa.africa/absaafrica/investor-relations/
      source_type: synthetic_anchored
    - slug: retail_provision_coverage
      name: Retail Provision Coverage (composite)
      category: composite
      baseline_value: 1.3
      baseline_unit: percent
      kri_green_max: 1.1
      kri_amber_max: 0.9
      kri_direction: higher_is_better
      source_doc: ABSA AR2024 IFRS 9 ECL disclosure
      source_url: https://www.absa.africa/absaafrica/investor-relations/
      source_type: synthetic_anchored
    - slug: retail_capital_consumption
      name: Retail Capital Consumption (composite)
      category: composite
      baseline_value: 100.0
      baseline_unit: index
      kri_green_max: 110.0
      kri_amber_max: 125.0
      kri_direction: higher_is_worse
      source_doc: Derived RWA proxy — see spec §4.2
      source_url: ./docs/plans/2026-05-11-phase-5-sprint-1-retail-vertical-design.md
      source_type: synthetic_anchored
  ```

- [ ] **Step 13.3: Composites YAML**

  Create `backend/data/seeds/phase5_retail_composites.yaml`:
  ```yaml
  # composite_kri_rules rows — 9 total (each composite has 2-4 constituents).
  composite_rules:
    - target_slug: retail_credit_loss_ratio
      parts:
        - constituent_slug: mortgage_npl_ratio
          weight: 0.45
          rationale: ABSA AR2024 retail book — mortgage share ~45%
          literature_ref: ABSA AR2024 p.143
        - constituent_slug: vehicle_npl_ratio
          weight: 0.20
          rationale: ABSA AR2024 retail book — vehicle share ~20%
          literature_ref: ABSA AR2024 p.143
        - constituent_slug: unsecured_npl_ratio
          weight: 0.20
          rationale: ABSA AR2024 retail book — unsecured share ~20%
          literature_ref: ABSA AR2024 p.143
        - constituent_slug: card_npl_ratio
          weight: 0.15
          rationale: ABSA AR2024 retail book — card share ~15%
          literature_ref: ABSA AR2024 p.143

    - target_slug: retail_provision_coverage
      parts:
        - constituent_slug: mortgage_ecl_coverage
          weight: 0.50
          rationale: Mortgage book dominates ECL coverage decisions
          literature_ref: IFRS 9 / ABSA AR2024
        - constituent_slug: retail_credit_loss_ratio
          weight: -0.50
          rationale: Coverage erodes proportionally as loss ratio rises (composite-on-composite, negative weight)
          literature_ref: Spec §4.2

    - target_slug: retail_capital_consumption
      parts:
        - constituent_slug: retail_credit_loss_ratio
          weight: 0.60
          rationale: Direct contribution to RWA via PD/LGD
          literature_ref: SAM / Basel III
        - constituent_slug: unsecured_balance_growth
          weight: 0.40
          rationale: Book growth drives EAD share of capital consumption
          literature_ref: Basel III RWA proxy — Spec §4.2
  ```

- [ ] **Step 13.4: Edges YAML (the 20 macro→retail edges)**

  Create `backend/data/seeds/phase5_retail_edges.yaml`:
  ```yaml
  # 20 macro_micro_links rows for the retail_banking domain.
  # rationale + literature_ref on every row.
  edges:
    - driver: sarb_repo
      target: mortgage_npl_ratio
      curated: 0.18
      lag: 3
      rationale: BIS WP on rate-NPL transmission for secured consumer credit
      literature_ref: BIS Working Paper 1024 (2022)
      business_line: mortgage

    - driver: sa_house_price_index
      target: mortgage_ltv_migration
      curated: -0.40
      lag: 0
      rationale: Falling HPI directly migrates loans into higher LTV buckets
      literature_ref: SARB FSR Nov-24 §3.2
      business_line: mortgage

    - driver: sa_unemployment
      target: mortgage_arrears_90d
      curated: 0.55
      lag: 6
      rationale: Unemployment-driven default cohort effect — NCR aggregate fit
      literature_ref: NCR Consumer Credit Q4-24
      business_line: mortgage
      fitted: 0.52
      fit_r2: 0.41
      fit_sample_n: 84

    - driver: sa_cpi_yoy
      target: mortgage_ecl_coverage
      curated: 0.12
      lag: 1
      rationale: Inflation feeds into IFRS 9 ECL forward-looking adjustments
      literature_ref: IFRS 9 / ABSA AR2024
      business_line: mortgage

    - driver: sarb_repo
      target: vehicle_npl_ratio
      curated: 0.22
      lag: 3
      rationale: Secured consumer credit transmission — slightly stronger than mortgage
      literature_ref: BIS WP 1024 (2022)
      business_line: vehicle
      fitted: 0.19
      fit_r2: 0.38
      fit_sample_n: 84

    - driver: sa_unemployment
      target: vehicle_arrears_30d
      curated: 0.40
      lag: 3
      rationale: Discretionary spending compression hits vehicle book first
      literature_ref: NCR Consumer Credit Q4-24
      business_line: vehicle

    - driver: sa_unemployment
      target: vehicle_write_off_ratio
      curated: 0.35
      lag: 9
      rationale: Theft + repossession proxy — annual data, expert_prior pending monthly fit
      literature_ref: SAPS crime stats (annual)
      business_line: vehicle
      is_expert_prior: true

    - driver: sa_unemployment
      target: unsecured_npl_ratio
      curated: 0.70
      lag: 6
      rationale: Strongest unemployment-NPL elasticity in the book — unsecured cohort
      literature_ref: NCR Consumer Credit Q4-24 unsecured book health
      business_line: unsecured
      fitted: 0.66
      fit_r2: 0.55
      fit_sample_n: 84

    - driver: sa_cpi_yoy
      target: unsecured_dsti
      curated: 0.25
      lag: 3
      rationale: Real-income squeeze raises DSTI faster on unsecured cohort
      literature_ref: NCR + StatsSA disposable income trend
      business_line: unsecured

    - driver: sarb_repo
      target: unsecured_balance_growth
      curated: -0.30
      lag: 2
      rationale: Rate hikes compress new unsecured demand within ~2 months
      literature_ref: BIS WP on credit demand elasticity
      business_line: unsecured

    - driver: sarb_repo
      target: unsecured_npl_ratio
      curated: 0.12
      lag: 6
      rationale: Second-order rate effect on unsecured cohort (smaller than direct unemployment)
      literature_ref: SARB FSR Nov-24
      business_line: unsecured

    - driver: sa_unemployment
      target: card_npl_ratio
      curated: 0.55
      lag: 6
      rationale: Card cohort defaults track unemployment with similar lag to unsecured
      literature_ref: NCR Consumer Credit — credit card sub-book
      business_line: card
      fitted: 0.51
      fit_r2: 0.46
      fit_sample_n: 84

    - driver: sa_cpi_yoy
      target: card_revolver_rate
      curated: 0.20
      lag: 3
      rationale: Inflation pushes revolving balances up as customers borrow against inflation gap
      literature_ref: NCR + behavioural prior
      business_line: card

    - driver: sarb_repo
      target: card_revolver_rate
      curated: 0.30
      lag: 2
      rationale: Higher rates push more accounts into revolving status (behavioural)
      literature_ref: SARB MPC notes Nov-24
      business_line: card

    - driver: sa_cpi_yoy
      target: card_spend_velocity
      curated: -0.18
      lag: 1
      rationale: High inflation pulls spend velocity down (real-spend compression)
      literature_ref: StatsSA Retail Trade Sales
      business_line: card

    - driver: usd_zar
      target: mortgage_ecl_coverage
      curated: 0.05
      lag: 6
      rationale: Imported-inflation channel — modest second-order ECL impact
      literature_ref: SARB FSR — inflation passthrough estimates
      business_line: mortgage

    - driver: usd_zar
      target: unsecured_dsti
      curated: 0.10
      lag: 6
      rationale: Imported goods inflation squeezes disposable income
      literature_ref: StatsSA CPI components + SARB FX passthrough
      business_line: unsecured

    - driver: jse_allshare
      target: mortgage_npl_ratio
      curated: -0.08
      lag: 0
      rationale: Wealth effect — modest, SA stock-ownership is concentrated
      literature_ref: SARB FSR + IMF FSAP SA
      business_line: mortgage

    - driver: sa_10y_bond_yield
      target: mortgage_npl_ratio
      curated: 0.10
      lag: 6
      rationale: Funding cost transmission — secondary channel beyond repo
      literature_ref: BIS WP 1024 (2022)
      business_line: mortgage

    - driver: sa_10y_bond_yield
      target: retail_capital_consumption
      curated: 0.08
      lag: 6
      rationale: Risk-weighted asset pricing tracks long-end yield
      literature_ref: Basel III RWA framework
      business_line: composite
  ```

- [ ] **Step 13.5: Verify the YAMLs parse**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -c "
  import yaml
  for f in ['phase5_retail_domain.yaml','phase5_retail_micros.yaml','phase5_retail_composites.yaml','phase5_retail_edges.yaml']:
      with open(f'data/seeds/{f}') as fh:
          data = yaml.safe_load(fh)
      print(f'{f}: ok ({sum(len(v) if isinstance(v, list) else 1 for v in data.values())} entries)')
  "
  ```
  Expected: all 4 print `ok` with counts (~13 micros + 3 composites = 16, 3 composite rules, 20 edges, 1 domain entry).

- [ ] **Step 13.6: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/data/seeds/phase5_retail_*.yaml && git commit -m "feat(phase-5): retail content YAMLs — domain · 13 micros + 3 composites · 3 composite rules · 20 edges"
  ```

---

### Task 14: Retail seed script

**Files:**
- Create: `backend/app/scripts/seed_phase5_retail.py`

- [ ] **Step 14.1: Create the script**

  Create `backend/app/scripts/seed_phase5_retail.py`:
  ```python
  """Populate retail_banking content from YAML seeds.

  Idempotent — re-running upserts every row by natural key (slug for micros,
  (driver_code, target_slug) for edges, (target_slug, constituent_slug)
  for composite rules).

  Usage:
      python -m app.scripts.seed_phase5_retail

  Run after `alembic upgrade head` has applied the schema migration.
  """
  from __future__ import annotations

  import asyncio
  from pathlib import Path
  from uuid import uuid4

  import yaml
  from sqlalchemy import select

  from app.db.session import async_session_factory
  from app.models import (
      CompositeKriRule,
      Domain,
      DomainMicroVariable,
      MacroMicroLink,
      MacroVariable,
      MicroVariableBaseline,
  )

  _SEED_DIR = Path(__file__).parent.parent.parent / "data" / "seeds"


  def _load(name: str) -> dict:
      with (_SEED_DIR / name).open() as f:
          return yaml.safe_load(f)


  async def _ensure_domain(db) -> Domain:
      data = _load("phase5_retail_domain.yaml")["domain"]
      row = (
          await db.execute(select(Domain).where(Domain.slug == data["slug"]))
      ).scalar_one_or_none()
      if row is None:
          row = Domain(
              slug=data["slug"],
              name=data["name"],
              description=data["description"],
              is_active=True,
              is_vertical=data.get("is_vertical", True),
              display_order=data.get("display_order", 20),
              default_t1_codes_json=data.get("default_t1_codes", []),
          )
          db.add(row)
          await db.flush()
          print(f"  Domain created: {row.slug}")
      else:
          # Update metadata to YAML
          row.description = data["description"]
          row.is_vertical = data.get("is_vertical", True)
          row.display_order = data.get("display_order", 20)
          row.default_t1_codes_json = data.get("default_t1_codes", [])
          print(f"  Domain updated: {row.slug}")
      return row


  async def _ensure_micros(db, domain: Domain) -> dict[str, DomainMicroVariable]:
      """Insert/update DomainMicroVariable rows + MicroVariableBaseline rows."""
      data = _load("phase5_retail_micros.yaml")
      out: dict[str, DomainMicroVariable] = {}

      def _upsert_micro(entry: dict) -> DomainMicroVariable:
          return DomainMicroVariable(
              domain_id=domain.id,
              slug=entry["slug"],
              name=entry["name"],
              description=entry.get("description"),
              category=entry.get("category"),
              is_seed=True,
          )

      all_entries = data.get("micros", []) + data.get("composites", [])
      for entry in all_entries:
          existing = (
              await db.execute(
                  select(DomainMicroVariable).where(
                      DomainMicroVariable.domain_id == domain.id,
                      DomainMicroVariable.slug == entry["slug"],
                  )
              )
          ).scalar_one_or_none()
          if existing is None:
              new = _upsert_micro(entry)
              db.add(new)
              await db.flush()
              micro = new
              print(f"  Micro created: {micro.slug}")
          else:
              existing.name = entry["name"]
              existing.description = entry.get("description")
              existing.category = entry.get("category")
              micro = existing
          out[micro.slug] = micro

          # Baseline
          baseline = (
              await db.execute(
                  select(MicroVariableBaseline).where(
                      MicroVariableBaseline.micro_variable_id == micro.id
                  )
              )
          ).scalar_one_or_none()
          baseline_value = entry.get("baseline_value")
          if baseline_value is not None:
              if baseline is None:
                  db.add(
                      MicroVariableBaseline(
                          micro_variable_id=micro.id,
                          value=baseline_value,
                          unit=entry.get("baseline_unit"),
                          source_doc=entry.get("source_doc"),
                          source_url=entry.get("source_url"),
                          source_type=entry.get("source_type", "synthetic_anchored"),
                          kri_green_max=entry.get("kri_green_max"),
                          kri_amber_max=entry.get("kri_amber_max"),
                          kri_direction=entry.get("kri_direction"),
                      )
                  )
              else:
                  baseline.value = baseline_value
                  baseline.unit = entry.get("baseline_unit")
                  baseline.source_doc = entry.get("source_doc")
                  baseline.source_url = entry.get("source_url")
                  baseline.source_type = entry.get("source_type", "synthetic_anchored")
                  baseline.kri_green_max = entry.get("kri_green_max")
                  baseline.kri_amber_max = entry.get("kri_amber_max")
                  baseline.kri_direction = entry.get("kri_direction")
      return out


  async def _ensure_composites(db, micros_by_slug: dict[str, DomainMicroVariable]) -> None:
      data = _load("phase5_retail_composites.yaml")
      for rule_def in data.get("composite_rules", []):
          target = micros_by_slug.get(rule_def["target_slug"])
          if target is None:
              print(f"  WARN: target {rule_def['target_slug']} not found, skipping rules")
              continue
          for part in rule_def["parts"]:
              constituent = micros_by_slug.get(part["constituent_slug"])
              if constituent is None:
                  print(f"  WARN: constituent {part['constituent_slug']} not found")
                  continue
              existing = (
                  await db.execute(
                      select(CompositeKriRule).where(
                          CompositeKriRule.target_micro_id == target.id,
                          CompositeKriRule.constituent_micro_id == constituent.id,
                      )
                  )
              ).scalar_one_or_none()
              if existing is None:
                  db.add(
                      CompositeKriRule(
                          target_micro_id=target.id,
                          constituent_micro_id=constituent.id,
                          weight=part["weight"],
                          rationale=part["rationale"],
                          literature_ref=part.get("literature_ref"),
                      )
                  )
              else:
                  existing.weight = part["weight"]
                  existing.rationale = part["rationale"]
                  existing.literature_ref = part.get("literature_ref")
      print(f"  Composite rules upserted")


  async def _ensure_edges(db, micros_by_slug: dict[str, DomainMicroVariable]) -> None:
      data = _load("phase5_retail_edges.yaml")
      macros_by_code = {
          m.code: m
          for m in (await db.execute(select(MacroVariable))).scalars().all()
      }
      n_inserted = 0
      n_updated = 0
      for edge in data.get("edges", []):
          driver = macros_by_code.get(edge["driver"])
          target = micros_by_slug.get(edge["target"])
          if driver is None:
              print(f"  WARN: driver {edge['driver']} not found")
              continue
          if target is None:
              print(f"  WARN: target {edge['target']} not found")
              continue
          existing = (
              await db.execute(
                  select(MacroMicroLink).where(
                      MacroMicroLink.macro_id == driver.id,
                      MacroMicroLink.micro_id == target.id,
                  )
              )
          ).scalar_one_or_none()
          if existing is None:
              db.add(
                  MacroMicroLink(
                      macro_id=driver.id,
                      micro_id=target.id,
                      elasticity_curated=edge["curated"],
                      elasticity_fitted=edge.get("fitted"),
                      fit_r2=edge.get("fit_r2"),
                      fit_sample_n=edge.get("fit_sample_n"),
                      blend_weight_curated=edge.get("blend_weight_curated", 1.0),
                      lag_months=edge["lag"],
                      rationale=edge["rationale"],
                      literature_ref=edge.get("literature_ref"),
                      business_line=edge.get("business_line"),
                  )
              )
              n_inserted += 1
          else:
              existing.elasticity_curated = edge["curated"]
              existing.elasticity_fitted = edge.get("fitted")
              existing.fit_r2 = edge.get("fit_r2")
              existing.fit_sample_n = edge.get("fit_sample_n")
              existing.lag_months = edge["lag"]
              existing.rationale = edge["rationale"]
              existing.literature_ref = edge.get("literature_ref")
              existing.business_line = edge.get("business_line")
              n_updated += 1
      print(f"  Edges: {n_inserted} inserted, {n_updated} updated")


  async def main() -> None:
      async with async_session_factory() as db:
          domain = await _ensure_domain(db)
          micros = await _ensure_micros(db, domain)
          await _ensure_composites(db, micros)
          await _ensure_edges(db, micros)
          await db.commit()
      print("DONE — retail_banking domain seeded")


  if __name__ == "__main__":
      asyncio.run(main())
  ```

- [ ] **Step 14.2: Run the seed**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -m app.scripts.seed_phase5_retail 2>&1 | tail -25
  ```
  Expected: `Domain ... 16 micros (13 + 3 composites) ... Composite rules upserted ... Edges: 20 inserted ... DONE`.

- [ ] **Step 14.3: Verify the data**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -c "
  import asyncio
  from sqlalchemy import select, func
  from app.db.session import async_session_factory
  from app.models import Domain, DomainMicroVariable, MacroMicroLink, CompositeKriRule

  async def main():
      async with async_session_factory() as db:
          retail = (await db.execute(select(Domain).where(Domain.slug == 'retail_banking'))).scalar_one()
          micros = (await db.execute(
              select(func.count()).select_from(DomainMicroVariable).where(DomainMicroVariable.domain_id == retail.id)
          )).scalar()
          print(f'Retail micros: {micros}')  # expect 16

          retail_micro_ids = (await db.execute(
              select(DomainMicroVariable.id).where(DomainMicroVariable.domain_id == retail.id)
          )).scalars().all()
          edges = (await db.execute(
              select(func.count()).select_from(MacroMicroLink).where(MacroMicroLink.micro_id.in_(retail_micro_ids))
          )).scalar()
          print(f'Retail edges: {edges}')  # expect 20

          composites = (await db.execute(
              select(func.count()).select_from(CompositeKriRule).where(CompositeKriRule.target_micro_id.in_(retail_micro_ids))
          )).scalar()
          print(f'Composite rules (retail targets): {composites}')  # expect 9

  asyncio.run(main())
  "
  ```
  Expected:
  ```
  Retail micros: 16
  Retail edges: 20
  Composite rules (retail targets): 9
  ```

- [ ] **Step 14.4: Run parity test — still PASS**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && pytest tests/test_services/test_macro_simulator_parity.py -v 2>&1 | tail -3
  ```
  Expected: PASS. Adding retail content must not regress insurance.

- [ ] **Step 14.5: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/app/scripts/seed_phase5_retail.py && git commit -m "feat(phase-5): retail content seeder — domain · micros · composites · edges"
  ```

---

### Task 15: `/verticals` API endpoint + vertical-aware `/macro/variables`

**Files:**
- Create: `backend/app/api/v1/verticals.py`
- Modify: `backend/app/api/v1/__init__.py`
- Modify: `backend/app/api/v1/macro.py`

- [ ] **Step 15.1: Create `/verticals` endpoint**

  Create `backend/app/api/v1/verticals.py`:
  ```python
  """GET /verticals — list active verticals for the top-bar switcher."""
  from __future__ import annotations

  from fastapi import APIRouter, Depends
  from pydantic import BaseModel
  from sqlalchemy import select
  from sqlalchemy.ext.asyncio import AsyncSession

  from app.db.session import get_db
  from app.models import Domain

  router = APIRouter(prefix="/verticals", tags=["verticals"])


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
              .where(Domain.is_vertical == True, Domain.is_active == True)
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
  ```

- [ ] **Step 15.2: Register the router**

  Modify `backend/app/api/v1/__init__.py` — find the existing router registrations and add:
  ```python
  from app.api.v1 import verticals as verticals_module
  # ... in the router setup function:
  router.include_router(verticals_module.router)
  ```

- [ ] **Step 15.3: Add `vertical` query-param to `/macro/variables`**

  Modify `backend/app/api/v1/macro.py` — find the existing `list_macro_variables` (or equivalent) endpoint. Add a `vertical` query param that filters `is_user_shockable` via the join table when specified:
  ```python
  from fastapi import Query

  @macro_router.get("/variables", response_model=list[MacroVarOut])
  async def list_macro_variables(
      vertical: str | None = Query(None, description="Filter is_user_shockable to this vertical's join rows"),
      db: AsyncSession = Depends(get_db),
  ):
      vars_query = select(MacroVariable).order_by(MacroVariable.tier, MacroVariable.code)
      rows = (await db.execute(vars_query)).scalars().all()
      shockable_macro_ids: set | None = None
      if vertical:
          from app.models import Domain, VerticalUserShockable
          vrow = (
              await db.execute(select(Domain).where(Domain.slug == vertical))
          ).scalar_one_or_none()
          if vrow is not None:
              shockable_macro_ids = set(
                  (
                      await db.execute(
                          select(VerticalUserShockable.macro_id).where(
                              VerticalUserShockable.vertical_id == vrow.id
                          )
                      )
                  ).scalars().all()
              )
      out = []
      for m in rows:
          # ... build MacroVarOut as before; if shockable_macro_ids is set,
          # override is_user_shockable to (m.id in shockable_macro_ids)
          shockable_flag = (
              (m.id in shockable_macro_ids)
              if shockable_macro_ids is not None
              else m.is_user_shockable
          )
          # ... use shockable_flag instead of m.is_user_shockable
  ```
  (Adapt to the existing endpoint signature — the principle is: if `vertical` is passed, override `is_user_shockable` from the join. If not, use the model's column.)

  Also add the retail T1 entries to `vertical_user_shockable` — add this to `seed_phase5_retail.py` `_ensure_domain`:
  ```python
  # After domain row is upserted:
  from app.models import VerticalUserShockable
  for code in data.get("default_t1_codes", []):
      macro = (await db.execute(
          select(MacroVariable).where(MacroVariable.code == code)
      )).scalar_one_or_none()
      if macro is None:
          continue
      existing = (await db.execute(
          select(VerticalUserShockable).where(
              VerticalUserShockable.vertical_id == row.id,
              VerticalUserShockable.macro_id == macro.id,
          )
      )).scalar_one_or_none()
      if existing is None:
          db.add(VerticalUserShockable(vertical_id=row.id, macro_id=macro.id))
  ```

- [ ] **Step 15.4: Re-run seeder + verify**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -m app.scripts.seed_phase5_retail 2>&1 | tail -10
  ```
  Then:
  ```bash
  curl -sS "http://localhost:8000/api/v1/verticals" | python -m json.tool
  curl -sS "http://localhost:8000/api/v1/macro/variables?vertical=retail_banking" | python -m json.tool | head -50
  curl -sS "http://localhost:8000/api/v1/macro/variables?vertical=insurance" | python -m json.tool | head -50
  ```
  Expected:
  - `/verticals` returns 2 entries (insurance + retail_banking)
  - retail variables endpoint shows `is_user_shockable: true` for `sarb_repo`, `sa_house_price_index`, `sa_unemployment`, `usd_zar`, `gpr_index` and `false` for `brent_crude`, `global_reins_index`
  - insurance variables endpoint shows the inverse

- [ ] **Step 15.5: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/app/api/v1/verticals.py backend/app/api/v1/__init__.py backend/app/api/v1/macro.py backend/app/scripts/seed_phase5_retail.py && git commit -m "feat(phase-5): /verticals endpoint + vertical-aware /macro/variables"
  ```

---

### Task 16: Prism YAML — `credit × retail_banking`

**Files:**
- Modify: `backend/data/seeds/cluster_macro_rules.yaml` (or wherever the existing rules live — grep first)

- [ ] **Step 16.1: Locate the existing rules file**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && find . -name "cluster_macro_rules.yaml" 2>&1
  ```
  Note the path — usually `data/seeds/cluster_macro_rules.yaml`.

- [ ] **Step 16.2: Append the retail credit entry**

  Edit `backend/data/seeds/cluster_macro_rules.yaml`. The existing structure is `category → drivers`. Phase 5 introduces a two-level structure for credit specifically. For Sprint 1, append a `credit` block (or extend an existing one) with a `retail_banking` sub-key:

  ```yaml
  credit:
    # existing entries (if any) stay
    retail_banking:
      sarb_repo:
        direction: up
        magnitude: moderate
        rationale: |
          Credit-cluster narratives at moderate severity in SA historically
          coincide with SARB raising the repo rate by 100-200bps over the
          following 6 months.
        literature_ref: SARB FSR Nov-24 §3.2
      sa_house_price_index:
        direction: down
        magnitude: weak
        rationale: Wealth effect + LTV migration channel; modest by global standards.
        literature_ref: FNB Property Barometer + IMF FSAP 2022 SA
      sa_unemployment:
        direction: up
        magnitude: moderate
        rationale: Real-income squeeze + arrears uptick correlated cluster.
        literature_ref: NCR Consumer Credit Q4-24
      usd_zar:
        direction: up
        magnitude: weak
        rationale: Risk-off + imported-inflation transmission to consumer book.
        literature_ref: SARB MPC notes Nov-24
  ```

- [ ] **Step 16.3: Verify YAML still parses**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -c "
  import yaml
  with open('data/seeds/cluster_macro_rules.yaml') as f:
      data = yaml.safe_load(f)
  print('Categories:', list(data.keys()))
  print('credit.retail_banking drivers:', list(data['credit']['retail_banking'].keys()) if 'credit' in data and isinstance(data['credit'], dict) and 'retail_banking' in data['credit'] else 'NOT FOUND')
  "
  ```
  Expected: `credit.retail_banking drivers: ['sarb_repo', 'sa_house_price_index', 'sa_unemployment', 'usd_zar']`

- [ ] **Step 16.4: Update the Prism resolver in `implications.py`**

  Find the existing Prism rule loader (typically `backend/app/services/macro/implications.py:_load_rules`). It currently returns `dict[category, dict[driver_code, entry]]`. Extend to support two-level: `dict[category, dict[vertical_slug, dict[driver_code, entry]] | dict[driver_code, entry]]`.

  In `generate_implications(cluster, ...)`, change the dispatch:
  ```python
  category = cluster.category.lower()
  rules = _load_rules()
  if category in rules:
      cat_rules = rules[category]
      # Two-level if any sub-key is a known vertical slug
      KNOWN_VERTICALS = {"insurance", "retail_banking"}
      if any(k in KNOWN_VERTICALS for k in cat_rules.keys() if isinstance(cat_rules, dict)):
          vertical = _infer_vertical_from_category(category)
          vrules = cat_rules.get(vertical) or cat_rules.get("insurance")
          return _normalise(vrules) if vrules else _llm_generate(cluster)
      return _normalise(cat_rules)
  return _llm_generate(cluster)
  ```
  (Match the actual function names / control flow in the file.)

  Add `_infer_vertical_from_category`:
  ```python
  CATEGORY_TO_DOMAIN = {
      "credit": "retail_banking",
      "fraud": "retail_banking",
      "market": "insurance",
      "operational": "insurance",
      "model": "insurance",
      "regulatory": "insurance",
      "climate": "insurance",
      "cyber": "insurance",
  }

  def _infer_vertical_from_category(category: str) -> str:
      return CATEGORY_TO_DOMAIN.get(category.lower(), "insurance")
  ```

- [ ] **Step 16.5: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/data/seeds/cluster_macro_rules.yaml backend/app/services/macro/implications.py && git commit -m "feat(phase-5): Prism rule for credit × retail_banking + per-vertical dispatch"
  ```

---

### Task 17: Curated history CSVs for the StatsSA + SARB + NCR adapters

**Files:**
- Create: `backend/data/seeds/history/statssa_cpi_yoy.csv`
- Create: `backend/data/seeds/history/statssa_unemployment.csv`
- Create: `backend/data/seeds/history/sarb_repo_rate.csv`
- Create: `backend/data/seeds/history/sarb_bond_10y.csv`
- Create: `backend/data/seeds/history/sarb_usd_zar.csv`
- Create: `backend/data/seeds/history/ncr_consumer_credit_health.csv`
- Create: `backend/data/seeds/history/ncr_unsecured_book_size.csv`
- Create: `backend/data/seeds/history/ncr_mortgage_book_size.csv`

This task creates 8 CSVs of real historical data covering at least 10 years (monthly where the source provides it, quarterly where it doesn't). Each row is `date,value` with date in `YYYY-MM-DD` format (month-end or quarter-end).

- [ ] **Step 17.1: Fetch CPI history from StatsSA**

  StatsSA CPI release P0141 publishes monthly Headline CPI YoY. For 120 months (Jan 2015 – Dec 2024):

  Build the CSV manually from the published table at https://www.statssa.gov.za/?page_id=1854&PPN=P0141. Header: `date,value`. Example first 3 rows:
  ```
  date,value
  2015-01-31,4.4
  2015-02-28,3.9
  2015-03-31,4.0
  ```
  *(Continue through 2024-12-31. ~120 rows.)*

  Save to `backend/data/seeds/history/statssa_cpi_yoy.csv`.

  **IMPORTANT:** if accessing the source page directly is impractical during implementation, fall back to a smaller curated set (Jan 2020 → present, ~60 rows) — note the truncation in the file header as a `# comment` row. Better thin-but-real than wide-and-fabricated.

- [ ] **Step 17.2: Fetch QLFS unemployment history**

  StatsSA QLFS P0211 publishes quarterly unemployment rates. From Q1 2015 → Q4 2024 (40 rows, quarter-end dates). Same `date,value` format. Save to `backend/data/seeds/history/statssa_unemployment.csv`.

- [ ] **Step 17.3: SARB repo rate**

  From the published SARB MPC decisions list at https://www.resbank.co.za/en/home/what-we-do/monetary-policy/monetary-policy-committee/decisions/. Build a month-end series for 2015-01 → present. Save to `backend/data/seeds/history/sarb_repo_rate.csv`.

- [ ] **Step 17.4: SARB 10y bond yield**

  Month-end South Africa 10-year government bond yield from SARB's historical rate tables. Save to `backend/data/seeds/history/sarb_bond_10y.csv`.

- [ ] **Step 17.5: USD/ZAR monthly**

  Month-end USD/ZAR fixings from SARB. Save to `backend/data/seeds/history/sarb_usd_zar.csv`.

- [ ] **Step 17.6: NCR aggregates (3 series)**

  From the NCR Consumer Credit Market Report (CCMR) PDFs at https://www.ncr.org.za/index.php/statistics/consumer-credit-market-report. Three series, quarterly:
  - `ncr_consumer_credit_health` — derived health index (use total credit granted / total disbursements ratio, normalised to baseline 100 in Q1 2015)
  - `ncr_unsecured_book_size` — total unsecured credit book ZAR
  - `ncr_mortgage_book_size` — total mortgage book ZAR

  Save each to the corresponding CSV.

- [ ] **Step 17.7: Run the history backfill**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -m app.scripts.seed_phase5_history --years 10 2>&1 | tail -30
  ```
  Expected: ~14 lines of `<code> NNN points · <source_type>` plus `DONE — N points written`. N should be > 1500.

- [ ] **Step 17.8: Verify via the existing series API**

  ```bash
  curl -sS "http://localhost:8000/api/v1/macro/variables/sa_repo_rate/series" | python -c "import sys, json; d = json.load(sys.stdin); print(f'{len(d)} points; first {d[0]}, last {d[-1]}')"
  ```
  Expected: ~120 points; first ~2015, last ~2024-12-31 (or whatever month-end the curated CSV ends at).

- [ ] **Step 17.9: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/data/seeds/history/ && git commit -m "feat(phase-5): historical CSVs — StatsSA + SARB + NCR aggregates (10y monthly/quarterly)"
  ```

---

### Task 18: Retail-banking source registry + ingestion seed

**Files:**
- Create: `backend/data/seeds/phase5_retail_banking_sources.yaml`
- Create: `backend/app/scripts/seed_phase5_retail_sources.py`

- [ ] **Step 18.1: Source registry YAML**

  Create `backend/data/seeds/phase5_retail_banking_sources.yaml`:
  ```yaml
  # 10 retail-banking-relevant feeds — used to seed the DataSource table.
  # Each feed is verified live (HEAD 200 + parseable) before insert.
  sources:
    - name: Moneyweb
      url: https://www.moneyweb.co.za/feed/
      source_type: RSS_OTHER
      category_hint: credit
      description: SA business + finance journalism

    - name: BusinessTech Finance
      url: https://businesstech.co.za/news/finance/feed/
      source_type: RSS_OTHER
      category_hint: credit

    - name: Daily Maverick Business Maverick
      url: https://www.dailymaverick.co.za/section/business-maverick/feed/
      source_type: RSS_OTHER
      category_hint: credit

    - name: News24 Fin24
      url: https://www.news24.com/fin24/rss
      source_type: RSS_OTHER
      category_hint: credit

    - name: Business Day
      url: https://www.businesslive.co.za/bd/rss/
      source_type: RSS_OTHER
      category_hint: credit

    - name: Engineering News Banking & Finance
      url: https://www.engineeringnews.co.za/rss/topic/banking-finance
      source_type: RSS_OTHER
      category_hint: credit

    - name: Google News — SA mortgage NPL
      url: https://news.google.com/rss/search?q=%22south+africa%22+mortgage+NPL+OR+arrears&hl=en-ZA
      source_type: RSS_REUTERS  # using RSS_REUTERS as a catch-all aggregator type
      category_hint: credit

    - name: Google News — SARB repo rate hike
      url: https://news.google.com/rss/search?q=SARB+repo+rate+hike+south+africa&hl=en-ZA
      source_type: RSS_REUTERS
      category_hint: credit

    - name: Google News — SA household debt
      url: https://news.google.com/rss/search?q=%22south+africa%22+household+debt+OR+%22debt+service%22&hl=en-ZA
      source_type: RSS_REUTERS
      category_hint: credit

    - name: Google News — NCR South Africa credit
      url: https://news.google.com/rss/search?q=NCR+%22national+credit+regulator%22+south+africa&hl=en-ZA
      source_type: RSS_REUTERS
      category_hint: regulatory
  ```

- [ ] **Step 18.2: Seeder script with live-verify**

  Create `backend/app/scripts/seed_phase5_retail_sources.py`:
  ```python
  """Upsert retail-banking sources into the DataSource registry.

  Verifies each feed is live + parseable before insert. Fails loudly if a
  URL is dead so we never add a dead source blindly.

  Usage:
      python -m app.scripts.seed_phase5_retail_sources
  """
  from __future__ import annotations

  import asyncio
  import sys
  from pathlib import Path

  import feedparser
  import yaml
  from sqlalchemy import select

  from app.db.session import async_session_factory
  from app.models import DataSource

  _SEED = (
      Path(__file__).parent.parent.parent
      / "data" / "seeds" / "phase5_retail_banking_sources.yaml"
  )


  def _verify(url: str) -> tuple[bool, str]:
      try:
          parsed = feedparser.parse(url)
          if parsed.bozo and not parsed.entries:
              return False, f"bozo with no entries: {parsed.bozo_exception}"
          if not parsed.entries:
              return False, "no entries"
          return True, f"{len(parsed.entries)} entries"
      except Exception as e:
          return False, f"exception: {e}"


  async def main() -> None:
      with _SEED.open() as f:
          data = yaml.safe_load(f)

      verified: list[dict] = []
      failed: list[tuple[str, str]] = []
      for entry in data["sources"]:
          ok, note = _verify(entry["url"])
          status = "OK" if ok else "FAIL"
          print(f"  [{status}] {entry['name']:48s} {note}")
          if ok:
              verified.append(entry)
          else:
              failed.append((entry["name"], note))

      if failed:
          print(f"\n{len(failed)} feeds failed verification — fix URLs before re-running.")
          sys.exit(1)

      async with async_session_factory() as db:
          for entry in verified:
              existing = (
                  await db.execute(
                      select(DataSource).where(DataSource.url == entry["url"])
                  )
              ).scalar_one_or_none()
              if existing is None:
                  db.add(
                      DataSource(
                          name=entry["name"],
                          url=entry["url"],
                          source_type=entry["source_type"],
                          is_active=True,
                          config_json={
                              "category_hint": entry.get("category_hint"),
                              "description": entry.get("description"),
                          },
                      )
                  )
              else:
                  existing.name = entry["name"]
                  existing.is_active = True
                  existing.config_json = {
                      **(existing.config_json or {}),
                      "category_hint": entry.get("category_hint"),
                      "description": entry.get("description"),
                  }
          await db.commit()
      print(f"\nDONE — {len(verified)} sources upserted")


  if __name__ == "__main__":
      asyncio.run(main())
  ```

- [ ] **Step 18.3: Run the seeder**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -m app.scripts.seed_phase5_retail_sources 2>&1 | tail -20
  ```
  Expected: 10 `[OK]` lines + `DONE — 10 sources upserted`. If any fail, fix the URL in the YAML (don't blindly accept dead feeds).

- [ ] **Step 18.4: Trigger ingestion + wait for processing**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -c "
  from app.workers.tasks.ingest_rss import ingest_all_rss_feeds
  ingest_all_rss_feeds.delay()
  print('Triggered ingest_all_rss_feeds; check celery log + /api/v1/feeds for progress')
  "
  ```
  Then wait ~3-5 minutes for ingestion + orchestrator to drain. Watch:
  ```bash
  tail -f "C:/Vishnu/Claude/ai_risk_intelligence/logs/celery.log" 2>&1 | head -100
  ```

- [ ] **Step 18.5: Generate a briefing**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && python -c "
  from app.workers.tasks.generate_briefing import generate_briefing
  generate_briefing.delay()
  print('Triggered generate_briefing')
  "
  ```
  Wait ~2-3 minutes. Then verify:
  ```bash
  curl -sS "http://localhost:8000/api/v1/briefing/latest" | python -c "
  import sys, json
  d = json.load(sys.stdin)
  clusters = d.get('clusters_json', [])
  print(f'{len(clusters)} clusters; categories:', sorted({c[\"category\"] for c in clusters}))
  credit = [c for c in clusters if c.get('category') == 'credit']
  print(f'{len(credit)} credit clusters')
  for c in credit:
      print(f'  - {c[\"title\"]} · risk_count={c[\"risk_count\"]} · sev={c[\"max_severity\"]} · trend={c.get(\"severity_trend\")}')
  "
  ```
  Acceptance: at least one credit cluster with `risk_count >= 5`, `max_severity >= 6`, `severity_trend == 'escalating'`, and regions containing `'South Africa'`.

  If the cluster doesn't converge, apply the §7.6 fallback ladder.

- [ ] **Step 18.6: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add backend/data/seeds/phase5_retail_banking_sources.yaml backend/app/scripts/seed_phase5_retail_sources.py && git commit -m "feat(phase-5): retail-banking source registry + live-verify seeder"
  ```

---

## Phase 4 — UI + Demo Wiring (Wk 4, ~3-4 days)

### Task 19: `useContextStore` — add `selectedVertical`

**Files:**
- Modify: `frontend/src/stores/useContextStore.ts`

- [ ] **Step 19.1: Add `selectedVertical` state + setter**

  Edit `frontend/src/stores/useContextStore.ts`. Add the field to the interface and implementation. The existing pattern for `selectedDomain` is the template — copy it for `selectedVertical`:
  ```typescript
  interface ContextState {
    selectedRegions: string[];
    selectedDomain: string | null;
    selectedVertical: string;  // slug — defaults to "retail_banking" for the Phase 5 demo
    hydrated: boolean;
    setRegions: (regions: string[]) => void;
    clearRegions: () => void;
    setDomain: (domain: string | null) => void;
    clearDomain: () => void;
    setVertical: (slug: string) => void;
    hydrate: () => void;
  }

  // In the create<...>() block:
  selectedVertical: "retail_banking",

  // In hydrate():
  const storedVertical = localStorage.getItem("context-vertical");
  set({
    /* existing keys */
    selectedVertical: storedVertical || "retail_banking",
  });

  // New setter:
  setVertical: (slug) => {
    if (typeof window !== "undefined") {
      localStorage.setItem("context-vertical", slug);
    }
    set({ selectedVertical: slug });
  },
  ```

- [ ] **Step 19.2: TypeScript check**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/frontend" && npx tsc --noEmit 2>&1 | head -10
  ```
  Expected: empty output (clean).

- [ ] **Step 19.3: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add frontend/src/stores/useContextStore.ts && git commit -m "feat(phase-5): useContextStore.selectedVertical with localStorage persistence"
  ```

---

### Task 20: `VerticalSwitcher` component

**Files:**
- Create: `frontend/src/components/layout/VerticalSwitcher.tsx`

- [ ] **Step 20.1: Create the component**

  Create `frontend/src/components/layout/VerticalSwitcher.tsx`:
  ```typescript
  "use client";

  import { useEffect, useState } from "react";
  import { useRouter, useSearchParams } from "next/navigation";
  import { ChevronDown, Layers } from "lucide-react";
  import api from "@/lib/api";
  import { useContextStore } from "@/stores/useContextStore";
  import { cn } from "@/lib/utils";

  interface Vertical {
    slug: string;
    name: string;
    display_order: number;
    default_t1_codes: string[];
  }

  export default function VerticalSwitcher() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { selectedVertical, setVertical, hydrated, hydrate } = useContextStore();
    const [verticals, setVerticals] = useState<Vertical[]>([]);
    const [open, setOpen] = useState(false);

    useEffect(() => {
      if (!hydrated) hydrate();
    }, [hydrated, hydrate]);

    useEffect(() => {
      api.get<Vertical[]>("/verticals").then((r) => setVerticals(r.data)).catch(() => {});
    }, []);

    // Sync from URL query param on mount
    useEffect(() => {
      const fromUrl = searchParams?.get("vertical");
      if (fromUrl && fromUrl !== selectedVertical) {
        setVertical(fromUrl);
      }
    }, [searchParams, selectedVertical, setVertical]);

    const current = verticals.find((v) => v.slug === selectedVertical);

    const onSelect = (slug: string) => {
      setVertical(slug);
      setOpen(false);
      // Mirror to URL — keeps shareable links accurate
      const params = new URLSearchParams(searchParams?.toString() ?? "");
      params.set("vertical", slug);
      router.replace(`?${params.toString()}`);
    };

    if (verticals.length <= 1) return null;

    return (
      <div className="relative">
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium hover:border-primary/40 transition-colors"
        >
          <Layers className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-foreground">{current?.name ?? selectedVertical}</span>
          <ChevronDown className={cn("h-3 w-3 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
        {open && (
          <div className="absolute right-0 mt-1 w-44 rounded-md border border-border bg-card shadow-md z-50">
            {verticals.map((v) => (
              <button
                key={v.slug}
                onClick={() => onSelect(v.slug)}
                className={cn(
                  "flex w-full items-center justify-between px-3 py-1.5 text-xs hover:bg-accent/40 transition-colors",
                  v.slug === selectedVertical ? "text-primary font-semibold" : "text-foreground"
                )}
              >
                {v.name}
                {v.slug === selectedVertical && <span className="text-[10px] text-primary">●</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
  ```

- [ ] **Step 20.2: Slot into TopBar**

  Find the existing TopBar / Header component (search for the dark-mode toggle):
  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/frontend" && grep -rln "ThemeToggle\|DarkMode\|theme" src/components/layout 2>&1 | head -5
  ```
  Edit the TopBar to import + render the VerticalSwitcher just before the dark-mode toggle:
  ```typescript
  import VerticalSwitcher from "@/components/layout/VerticalSwitcher";
  // ... inside the top bar render:
  <VerticalSwitcher />
  <ThemeToggle />
  ```

- [ ] **Step 20.3: TypeScript check + manual verify in browser**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/frontend" && npx tsc --noEmit 2>&1 | head -5
  ```
  Expected: empty. Load `http://localhost:3000` and confirm the switcher appears in the top bar with both verticals.

- [ ] **Step 20.4: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add frontend/src/components/layout/ && git commit -m "feat(phase-5): VerticalSwitcher in top bar — persists + URL-mirrored"
  ```

---

### Task 21: ClusterCard domain badge

**Files:**
- Modify: `frontend/src/app/risk-briefing/_shared.tsx`

- [ ] **Step 21.1: Add `CATEGORY_TO_DOMAIN` + badge render**

  Edit `frontend/src/app/risk-briefing/_shared.tsx`. Near the top (after imports), add:
  ```typescript
  const CATEGORY_TO_DOMAIN: Record<string, "retail_banking" | "insurance" | "both"> = {
    credit: "retail_banking",
    fraud: "retail_banking",
    market: "both",
    operational: "both",
    model: "both",
    regulatory: "both",
    climate: "insurance",
    cyber: "both",
  };

  function domainBadgeForCategory(category: string): { label: string; tone: string } {
    const d = CATEGORY_TO_DOMAIN[category.toLowerCase()];
    if (d === "retail_banking") return { label: "RETAIL", tone: "bg-blue-500/15 text-blue-600 border-blue-500/30" };
    if (d === "insurance") return { label: "INSURANCE", tone: "bg-violet-500/15 text-violet-600 border-violet-500/30" };
    return { label: "BOTH", tone: "bg-muted text-muted-foreground border-border" };
  }
  ```

  Inside `ClusterCard`, find where the `<Badge variant="default" weight="soft" size="xs">{cluster.category}</Badge>` is rendered and add the domain badge immediately after it:
  ```typescript
  <Badge variant="default" weight="soft" size="xs">
    {cluster.category}
  </Badge>
  {(() => {
    const d = domainBadgeForCategory(cluster.category);
    return (
      <span
        className={cn(
          "rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide",
          d.tone
        )}
      >
        {d.label}
      </span>
    );
  })()}
  ```

- [ ] **Step 21.2: TypeScript check**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/frontend" && npx tsc --noEmit 2>&1 | head -5
  ```
  Expected: empty.

- [ ] **Step 21.3: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add frontend/src/app/risk-briefing/_shared.tsx && git commit -m "feat(phase-5): ClusterCard domain badge (RETAIL / INSURANCE / BOTH)"
  ```

---

### Task 22: PrismPanel vertical-aware drivers + sessionStorage payload

**Files:**
- Modify: `frontend/src/components/prism/PrismPanel.tsx`

- [ ] **Step 22.1: Add per-vertical driver metadata**

  Edit `frontend/src/components/prism/PrismPanel.tsx`. The current file has a single `DRIVER_META` for insurance. Add a vertical-keyed variant:
  ```typescript
  const DRIVER_META_BY_VERTICAL: Record<string, Array<{ code: string; label: string; ... }>> = {
    insurance: [
      // existing 4 entries (brent_crude / gpr_index / usd_zar / global_reins_index) — move them under this key
    ],
    retail_banking: [
      { code: "sarb_repo",            label: "SARB Repo Rate",         unit: "pp",     direction: "up" },
      { code: "sa_house_price_index", label: "SA House Prices",        unit: "%",      direction: "down" },
      { code: "sa_unemployment",      label: "SA Unemployment",        unit: "pp",     direction: "up" },
      { code: "usd_zar",              label: "USD/ZAR",                unit: "%",      direction: "up" },
    ],
  };
  ```
  (Match the actual shape — keep existing field names intact.)

- [ ] **Step 22.2: Infer vertical from category at render time**

  Just below the imports, add a helper:
  ```typescript
  const CATEGORY_TO_VERTICAL: Record<string, string> = {
    credit: "retail_banking",
    fraud: "retail_banking",
    climate: "insurance",
    // others default to "insurance" for Sprint 1
  };
  ```

  Inside the `PrismPanel` component, replace the hard-coded driver list lookup with:
  ```typescript
  const category = (clusterSnapshot as any)?.category?.toLowerCase?.() ?? "";
  const verticalSlug = CATEGORY_TO_VERTICAL[category] ?? "insurance";
  const DRIVER_META = DRIVER_META_BY_VERTICAL[verticalSlug] ?? DRIVER_META_BY_VERTICAL.insurance;
  ```

- [ ] **Step 22.3: Carry `vertical_id` in sessionStorage payload**

  Find `handleSimulate` (or equivalent — where the sessionStorage write happens). Update the payload:
  ```typescript
  sessionStorage.setItem(
    "prism-prefill",
    JSON.stringify({
      shocks,
      horizon_months: 12,
      vertical_id: verticalSlug,   // ← NEW
      source: {
        type: "threat_cluster",
        title: clusterTitle,
        snapshot: clusterSnapshot,
      },
    })
  );
  router.push("/scenarios/macro?prefill=prism");
  ```

- [ ] **Step 22.4: TypeScript check**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/frontend" && npx tsc --noEmit 2>&1 | head -5
  ```
  Expected: empty.

- [ ] **Step 22.5: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add frontend/src/components/prism/PrismPanel.tsx && git commit -m "feat(phase-5): PrismPanel vertical-aware drivers + sessionStorage payload carries vertical_id"
  ```

---

### Task 23: Macro Shock page — read incoming vertical, vertical-filtered fetches

**Files:**
- Modify: `frontend/src/stores/useMacroShockStore.ts`
- Modify: `frontend/src/app/scenarios/macro/page.tsx`

- [ ] **Step 23.1: Store — accept a vertical param on `fetchCatalogue`**

  Edit `frontend/src/stores/useMacroShockStore.ts`. Modify `fetchCatalogue` to take an optional `vertical` parameter and pass it as a query string to `/macro/variables`:
  ```typescript
  fetchCatalogue: async (vertical?: string) => {
    set({ loading: true, error: null });
    try {
      const variableUrl = vertical
        ? `/macro/variables?vertical=${vertical}`
        : "/macro/variables";
      const [vars, links, microLinks, micros, scenarios] = await Promise.all([
        api.get<MacroVariable[]>(variableUrl),
        // ... rest unchanged
      ]);
      // ...
    } catch (e: any) {
      // ...
    }
  },
  ```
  Update the interface signature too: `fetchCatalogue: (vertical?: string) => Promise<void>;`

- [ ] **Step 23.2: Macro Shock page — read `vertical_id` from Prism payload**

  Edit `frontend/src/app/scenarios/macro/page.tsx`. Find `applyPrefill` (the effect that consumes `sessionStorage["prism-prefill"]`). After applying shocks, if the payload includes `vertical_id`, call `setVertical(payload.vertical_id)` from `useContextStore` and refetch the catalogue:
  ```typescript
  const setVertical = useContextStore((s) => s.setVertical);
  const selectedVertical = useContextStore((s) => s.selectedVertical);

  // ... inside applyPrefill effect, after applying shocks:
  if (payload.vertical_id) {
    setVertical(payload.vertical_id);
  }

  // Replace any fetchCatalogue() call inside the page mount/effect with:
  useEffect(() => {
    fetchCatalogue(selectedVertical);
  }, [selectedVertical, fetchCatalogue]);
  ```

- [ ] **Step 23.3: TypeScript check + manual verify**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/frontend" && npx tsc --noEmit 2>&1 | head -5
  ```
  Expected: empty.

  Manual verify: load `/scenarios/macro`, switch the top-bar vertical to retail_banking. The ShockControlPanel should show retail T1 macros (sarb_repo / HPI / unemployment / usd_zar / gpr_index) instead of the insurance set.

- [ ] **Step 23.4: Commit**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git add frontend/src/stores/useMacroShockStore.ts frontend/src/app/scenarios/macro/page.tsx && git commit -m "feat(phase-5): Macro Shock vertical-aware fetches + Prism hand-off auto-switches vertical"
  ```

---

### Task 24: End-to-end demo rehearsal

**Files:** none — verification only

- [ ] **Step 24.1: Health-check the stack**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && docker compose ps && curl -sS http://localhost:8000/api/v1/macro/variables -o /dev/null -w "backend: %{http_code}\n" && curl -sS http://localhost:3000 -o /dev/null -w "frontend: %{http_code}\n"
  ```
  Expected: all 4 containers healthy, backend 200, frontend 200.

- [ ] **Step 24.2: Walk through the 12-step demo storyboard**

  Open a browser tab at `http://localhost:3000/risk-briefing/clustering`. Walk through each step of §2 of the spec:

  1. ✅ Clustering for Risk page loads, shows clusters with domain badges
  2. ✅ At least one cluster has badge `RETAIL` (credit category)
  3. ✅ Expand the retail credit cluster — sees Prism panel with retail drivers (sarb_repo / HPI / unemployment / usd_zar)
  4. ✅ Each driver shows rationale + literature_ref on hover
  5. ✅ Click "Simulate" — navigates to `/scenarios/macro?prefill=prism`
  6. ✅ Macro Shock page loads with retail vertical active (top-bar shows RETAIL)
  7. ✅ Active shocks chip shows 4 shocks loaded from Prism
  8. ✅ Click Run — cascade fires, retail micros populate
  9. ✅ S2 cascade table shows G/L tier badges, retail micros visible
  10. ✅ SD2.2 panel — expand, see ~20 retail edges with β/R² where fitted, lit refs where curated
  11. ✅ S3.2 Overtime grid — retail KRIs at t=0/3/6/12 with traffic-light status
  12. ✅ SD1 Historic Trends — pick `sa_repo_rate`, see ~10 years of real history
  13. ✅ S4 CRO Narrative — references retail credit channels (rate transmission to NPL etc)
  14. ✅ Flip vertical to INSURANCE in top bar — page re-renders with insurance set, no regression

- [ ] **Step 24.3: If any step fails, file targeted fixes against the affected task**

  Common failure modes + their tasks:
  - Cluster doesn't appear → revisit Task 18 fallback ladder
  - Domain badge missing → recheck Task 21
  - Prism shows wrong drivers → recheck Task 22 CATEGORY_TO_VERTICAL map
  - Macro Shock doesn't auto-switch → recheck Task 23 applyPrefill effect
  - SD2.2 empty → recheck Task 14 seeder ran successfully
  - Retail series missing → recheck Task 17 CSV step
  - Parity test fails post-everything → recheck Task 12 simulator refactor

- [ ] **Step 24.4: Final regression sweep**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/backend" && pytest tests/test_services/ -v 2>&1 | tail -10
  ```
  Expected: all tests PASS (parity + adapters + composite_kri_dependency).

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence/frontend" && npx tsc --noEmit 2>&1 | head -5
  ```
  Expected: empty.

- [ ] **Step 24.5: Final commit + push**

  ```bash
  cd "C:/Vishnu/Claude/ai_risk_intelligence" && git log --oneline origin/main..HEAD | head -25
  ```
  Confirms the sprint's commit history. Then push:
  ```bash
  git push origin feature/domain-layer 2>&1 | tail -5
  ```

---

## Out of Scope Reminder

The plan deliberately stops at the end of Phase 4. The following items are explicitly **Sprint 3 ownership** per the spec §10:

- Promoting `CATEGORY_TO_DOMAIN` map (currently render-time, Task 21) to a real `Cluster.domain` schema column
- Moving the magnitude→% calibration out of `PrismPanel.tsx` constants into `prism_magnitude_calibration` DB table
- Full Prism YAML expansion for all 8 categories × 2 verticals (Sprint 1 ships only `credit × retail_banking`)
- The `prism_cluster_fits` table + fitter pipeline
- Vehicle-theft monthly fit (currently flagged `is_expert_prior: true`)
- FNB/ABSA HPI vendor data swap-in (currently synthetic-anchored)

Pulling any of these forward into Sprint 1 means re-planning the budget — the sprint is already tight at 16–19 days.

---

*End of implementation plan.*

# Risk Nexus — Phase 5 Sprint 1: Retail Banking Vertical + KRI History

**Status:** Draft for review
**Date:** 2026-05-11
**Owner:** Risk Nexus engineering
**Audience:** Engineering team + SME reviewers preparing for the deep-dive demo
**Builds on:** [Phase 5 Defendability Roadmap](./2026-05-08-phase-5-defendability-roadmap-design.md)
**Branch:** `feature/domain-layer`

---

## 1. Context

Phase 5 Sprint 1 collapses two work-streams from the Defendability Roadmap into a single ~3–4 week sprint:

- **WS 4 — Retail Banking vertical:** make the platform multi-vertical and populate retail content across 4 products (mortgage · vehicle finance · unsecured personal · credit card).
- **WS 5 — KRI historical time-series:** load source-tiered macro + retail KRI history so claims about "we can correlate signals to KRI movement" are no longer anecdotal.

This sprint exists because the next demo is a **banking** review, not insurance. The platform shipping insurance-only would put us on the wrong vertical for the conversation the audience wants to have.

### 1.1 What's in scope

- Multi-vertical schema additions (small — three surgical changes, see §3)
- Retail Banking domain populated with 13 micros, 3 composite KRIs, ~20 macro→micro edges
- Source-tiered historical loader with 4 adapters (StatsSA · SARB · NCR aggregate · synthetic-anchored)
- Top-bar vertical switcher with persistence
- A small slice of WS 2 (Prism rule expansion) pulled forward so the demo's natural-flow path works (see §4.2 + §6.2)
- Parity testing on the migration — every existing insurance shock run reproduces identically post-migration

### 1.2 What's not in scope (deferred to later Phase 5 sprints)

- Full Prism rule overhaul for all 8 cluster categories × 2 verticals → Sprint 3
- Magnitude→percent calibration moved out of frontend constants → Sprint 3
- Severity model scorecard refactor → Sprint 2
- Cascade trace UI (`TracePanel.tsx`) → Sprint 4
- Promoting Sprint 1's hardcoded `category → vertical` map into a real persisted column on Cluster → Sprint 3

### 1.3 The defendability bar (recap from roadmap)

Every number on screen → click once → see provenance. For Sprint 1 content specifically:

- Every retail edge β shows `[FITTED · R²=0.X · n=Y]` OR `[CURATED · NCR/SARB/BIS ref]` OR `[EXPERT · awaiting data]`
- Every retail KRI baseline shows source_doc · source_url · source_page (where applicable) · `synthetic_anchored` flag if applicable
- Every retail series point shows source_type + as_of_date in the chart hover

---

## 2. Demo storyboard (the centerpiece)

This is the user journey the audience walks through. Everything in §3–§7 below exists to make this storyboard solid.

```
Step  Page                                  User action / observation
─────────────────────────────────────────────────────────────────────────
 1    Risk Briefing → Clustering for Risk   Lands on the page. Sees ~5-8 clusters,
                                            each with a small RETAIL / INSURANCE
                                            / BOTH domain badge.

 2    Same page                             Spots a credit-category cluster titled
                                            something like "SA household debt
                                            servicing pressure under rate hikes".
                                            All constituents are real recent
                                            articles (NCR / SARB FSR / Moneyweb /
                                            BusinessTech / etc) with live URLs.

 3    Cluster card                          Clicks to expand. Sees:
                                              - 6-8 entities (ABSA, SARB, NCR,
                                                South Africa, etc.)
                                              - Severity 7/10, escalating trend
                                              - Prism panel attached
                                                (because cluster.domain == retail)
                                              - 4 driver entries with retail-flavour:
                                                  sarb_repo            ↑ moderate
                                                  sa_house_price_index ↓ weak
                                                  sa_unemployment      ↑ moderate
                                                  usd_zar              ↑ weak
                                              - Rationale + citation hover on each

 4    Prism panel                           Clicks "Simulate".
                                            sessionStorage carries shocks + vertical_id +
                                            cluster snapshot. Router pushes to
                                            /scenarios/macro?prefill=prism.

 5    Macro Shock page                      Mounts, reads sessionStorage, auto-
                                            switches vertical to retail_banking,
                                            applies the prefilled shocks. Top-bar
                                            switcher shows RETAIL active. Active
                                            shocks chip shows 4 shocks loaded.

 6    Same page                             User clicks Run. Cascade fires:
                                              - sa_repo                  +200bps
                                              - sa_house_price_index     -5%
                                              - sa_unemployment          +2pp
                                              - usd_zar                  +6%
                                            Tier-2 macros cascade. Retail micros
                                            update: mortgage_npl_ratio,
                                            vehicle_arrears_30d, unsecured_npl,
                                            card_revolver_rate all move.

 7    S2 Macro Cascade                      Shows Global → Local table with G/L
                                            tier badges. Audience sees the chain.

 8    SD2.2 panel expanded                  20 retail edges with β + R² + lit
                                            refs. Audience can probe any row.

 9    S3.2 Overtime Impact & Decay          Retail micros across t=0/3/6/12 with
                                            traffic-light status per period.

10    SD1 Historic Trends                   Shows real 10-year history for any
                                            macro (e.g. sa_repo_rate from SARB).

11    S4 CRO Narrative                      LLM summary calls out the dominant
                                            channels (rate transmission to NPL,
                                            HPI to LTV migration, etc).

12    Top-bar switcher                      Flip to INSURANCE → page renders the
                                            existing insurance cascade. Proof of
                                            no-regression.
─────────────────────────────────────────────────────────────────────────
```

This is the natural product flow — Sense → Reason → Correlate → Decide. The demo isn't a guided tour of disconnected panels; it's the platform telling its own story.

---

## 3. Schema additions

Three surgical changes, one Alembic revision, atomic apply.

### 3.1 `Domain` model extension (NOT a new Vertical table)

The existing `Domain` model already represents what we mean by "vertical" — `DomainMicroVariable` already FKs to it, and the model holds the kind of slug/name/description metadata that maps to insurance vs retail. We extend `Domain` rather than introduce a parallel `Vertical` table. This keeps the schema simpler and avoids a redundant 1:1 relationship.

Add columns:

```python
# extends app/models/domain.py
class Domain(Base, TimestampMixin):
    # existing: id, slug, name, description, ...
    is_vertical: Mapped[bool] = mapped_column(Boolean, default=True)
    default_t1_codes_json: Mapped[list[str]] = mapped_column(JSONB, default=list)
    display_order: Mapped[int] = mapped_column(Integer, default=100)
```

Seeded rows after migration:
- `insurance` (existing, `default_t1_codes=["brent_crude","usd_zar","gpr_index","global_reins_index"]`)
- `retail_banking` (new, `default_t1_codes=["sarb_repo","sa_house_price_index","sa_unemployment","usd_zar","gpr_index"]`)
- *(future)* `wholesale_banking`, `asset_management` — schema accepts them, not populated in Sprint 1.

### 3.2 `vertical_user_shockable` join

Today `MacroVariable.is_user_shockable: bool` is a single bool. Retail wants `sarb_repo` and `sa_house_price_index` shockable; insurance doesn't. New join:

```python
class VerticalUserShockable(Base):
    __tablename__ = "vertical_user_shockable"
    vertical_id: Mapped[UUID] = mapped_column(ForeignKey("domains.id", ondelete="CASCADE"), primary_key=True)
    macro_id:    Mapped[UUID] = mapped_column(ForeignKey("macro_variables.id", ondelete="CASCADE"), primary_key=True)
```

The existing `MacroVariable.is_user_shockable` column is **kept** for back-compat — code that doesn't know about verticals continues to work. The new logic prefers the join when a vertical is in scope.

### 3.3 `composite_kri_rules` table

Today the 3 insurance composite KRIs (`motor_combined_ratio` · `property_combined_ratio` · `life_solvency_capital_ratio`) live as a Python dict `COMPOSITE_RULES` in `simulator.py`. Move to DB so retail can add `retail_credit_loss_ratio` etc without code edits.

```python
class CompositeKriRule(Base, TimestampMixin):
    __tablename__ = "composite_kri_rules"
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    target_micro_id: Mapped[UUID] = mapped_column(ForeignKey("domain_micro_variables.id"), index=True)
    constituent_micro_id: Mapped[UUID] = mapped_column(ForeignKey("domain_micro_variables.id"))
    weight: Mapped[float] = mapped_column(Float)
    rationale: Mapped[str] = mapped_column(Text)
    __table_args__ = (UniqueConstraint("target_micro_id", "constituent_micro_id"),)
```

Simulator's `COMPOSITE_RULES` dict is replaced by a query: at simulate-time, load all rows for the vertical's composites and apply them. The 3 insurance composites get backfilled in the same Alembic migration.

### 3.4 Migration mechanics

Single Alembic revision. Order of operations:

1. Add new tables (`vertical_user_shockable`, `composite_kri_rules`)
2. Add new columns on `domains` (`is_vertical BOOLEAN NOT NULL DEFAULT TRUE`, `default_t1_codes_json JSONB NOT NULL DEFAULT '[]'::jsonb`, `display_order INTEGER NOT NULL DEFAULT 100`)
3. Backfill the existing `insurance` Domain row: `is_vertical=true`, `default_t1_codes_json=["brent_crude","usd_zar","gpr_index","global_reins_index"]`, `display_order=10`
4. Insert the new `retail_banking` Domain row with its 13 child `DomainMicroVariable` rows (driven by `phase5_retail_micros.yaml` — see §4.1)
5. Backfill `vertical_user_shockable` for insurance (4 rows for brent / usd_zar / gpr / reins) and retail (5 rows for sarb_repo / sa_house_price_index / sa_unemployment / usd_zar / gpr_index)
6. Backfill `composite_kri_rules` for the 3 insurance composites (10 rows: motor 4, property 3, life 3 including the −0.55 signed weight on `life_liability_value`)
7. Insert `sa_house_price_index` into `macro_variables` if not present (tier=1, cadence=monthly, source_adapter="synthetic_anchored:hpi")
8. **Down-revision drops everything cleanly** — no data loss on rollback because old code reads `is_user_shockable` boolean fine

### 3.5 Parity test

A pytest fixture pickled before the migration: 1 insurance shock run with its full result_json. After migration runs in CI, replay the same shocks against the migrated schema — must produce bit-identical `macro_results_json` and `micro_results_json`. Gates the deploy.

---

## 4. Content additions — Retail Banking

### 4.1 Domain + micros

One new `Domain` row:

```yaml
slug: retail_banking
name: Retail Banking
description: Personal lending portfolio — secured + unsecured + revolving
display_order: 20
is_vertical: true
default_t1_codes: [sarb_repo, sa_house_price_index, sa_unemployment, usd_zar, gpr_index]
```

13 `DomainMicroVariable` rows:

| Product | Slug | Display name | Unit | Direction | Sample baseline |
|---|---|---|---|---|---|
| Mortgage | `mortgage_npl_ratio` | Mortgage NPL ratio | % | higher_is_worse | 3.8% |
| Mortgage | `mortgage_arrears_90d` | Mortgage 90-day arrears | % | higher_is_worse | 2.1% |
| Mortgage | `mortgage_ltv_migration` | LTV > 90% share | % | higher_is_worse | 8.5% |
| Mortgage | `mortgage_ecl_coverage` | ECL coverage ratio | % | higher_is_better | 1.4% |
| Vehicle | `vehicle_npl_ratio` | Vehicle finance NPL | % | higher_is_worse | 4.5% |
| Vehicle | `vehicle_arrears_30d` | Vehicle 30-day arrears | % | higher_is_worse | 5.2% |
| Vehicle | `vehicle_write_off_ratio` | Vehicle write-off ratio | % | higher_is_worse | 0.9% |
| Unsecured | `unsecured_npl_ratio` | Unsecured NPL | % | higher_is_worse | 9.5% |
| Unsecured | `unsecured_dsti` | Debt-service-to-income | % | higher_is_worse | 67% |
| Unsecured | `unsecured_balance_growth` | Balance growth YoY | % | mixed | 8% |
| Card | `card_npl_ratio` | Credit card NPL | % | higher_is_worse | 6.8% |
| Card | `card_revolver_rate` | Revolver rate | % | higher_is_worse | 42% |
| Card | `card_spend_velocity` | Spend velocity YoY | % | mixed | 6% |

**Baselines above are illustrative.** Real values get finalised during the seed work (§4.5) by reading NCR Q4 2024, ABSA AR2024, and SARB FSR Nov 2024 row-by-row and recording the page reference. Until then, every row carries `source_type=synthetic_anchored` with a citation pointing at the public anchor source. The seed YAML — not this design doc — is the source of truth for the final numbers.

### 4.2 Composite KRIs (3)

Each composite is a weighted sum of constituent micro deltas (matching how the existing insurance composites work in `simulator.py`):

```
retail_credit_loss_ratio   = 0.45·Δ(mortgage_npl_ratio)
                           + 0.20·Δ(vehicle_npl_ratio)
                           + 0.20·Δ(unsecured_npl_ratio)
                           + 0.15·Δ(card_npl_ratio)
                           (weights = ABSA retail book product mix, AR2024)

retail_provision_coverage  =  0.50·Δ(mortgage_ecl_coverage)
                           + -0.50·Δ(retail_credit_loss_ratio)
                           (negative weight on credit-loss delta — if losses rise,
                            coverage erodes proportionally)

retail_capital_consumption = 0.60·Δ(retail_credit_loss_ratio)
                           + 0.40·Δ(unsecured_balance_growth)
                           (RWA proxy — full IFRS 9 modelling out of scope for Sprint 1)
```

`retail_provision_coverage` references `retail_credit_loss_ratio` (itself a composite) — the simulator's composite resolution must run in dependency order. Add a topological sort over composite_kri_rules so each composite's constituents are computed before it. (Cyclical composites are rejected at seed time with a clear error.)

Each carries `rationale` + `literature_ref` in the `composite_kri_rules` rows.

### 4.3 Macro → retail micro edges (~20)

Curated β from BIS / SARB FSR / IMF FSAP / NCR; lit refs on every row.

| # | Driver | → Target | β | Lag (m) | Source citation |
|---|---|---|---|---|---|
| 1 | sarb_repo | mortgage_npl_ratio | +0.18 | 3 | BIS WP — rate-NPL transmission |
| 2 | sa_house_price_index | mortgage_ltv_migration | −0.40 | 0 | SARB FSR Nov-24 |
| 3 | sa_unemployment | mortgage_arrears_90d | +0.55 | 6 | NCR aggregate fit |
| 4 | sa_cpi_yoy | mortgage_ecl_coverage | +0.12 | 1 | IFRS 9 ECL note |
| 5 | sarb_repo | vehicle_npl_ratio | +0.22 | 3 | BIS — secured consumer credit |
| 6 | sa_unemployment | vehicle_arrears_30d | +0.40 | 3 | NCR Q4-24 |
| 7 | sa_unemployment | vehicle_write_off_ratio | +0.35 | 9 | Expert prior — `[awaiting fit]` |
| 8 | sa_unemployment | unsecured_npl_ratio | +0.70 | 6 | NCR Consumer Credit |
| 9 | sa_cpi_yoy | unsecured_dsti | +0.25 | 3 | NCR + StatsSA disposable income |
| 10 | sarb_repo | unsecured_balance_growth | −0.30 | 2 | BIS — repo to demand |
| 11 | sarb_repo | unsecured_npl_ratio | +0.12 | 6 | SARB FSR — second-order |
| 12 | sa_unemployment | card_npl_ratio | +0.55 | 6 | NCR — credit card cohort |
| 13 | sa_cpi_yoy | card_revolver_rate | +0.20 | 3 | NCR + behavioural prior |
| 14 | sarb_repo | card_revolver_rate | +0.30 | 2 | Behavioural — high rates push revolving |
| 15 | sa_cpi_yoy | card_spend_velocity | −0.18 | 1 | StatsSA retail trade |
| 16 | usd_zar | mortgage_ecl_coverage | +0.05 | 6 | Indirect via inflation channel |
| 17 | usd_zar | unsecured_dsti | +0.10 | 6 | Imported goods inflation |
| 18 | jse_allshare | mortgage_npl_ratio | −0.08 | 0 | Wealth effect — modest |
| 19 | sa_10y_bond_yield | mortgage_npl_ratio | +0.10 | 6 | Funding cost transmission |
| 20 | sa_10y_bond_yield | retail_capital_consumption | +0.08 | 6 | Risk-weighted asset pricing |

For each: ~60–70% curated + lit_ref, ~20–30% fitted on real 10y history where data exists (specifically: edges 1, 3, 5, 8, 12 — the ones with deep NCR + SARB history). ~10% expert-prior with `[EXPERT · awaiting fit]` UI flag (edge 7 is the canonical example).

### 4.4 Tier-1 expansion

`sarb_repo` and `sa_house_price_index` become Tier-1 (user-shockable) for retail. They stay Tier-2 (derived) for insurance — same macro variable, different vertical context.

This is exactly why §3.2's `vertical_user_shockable` join exists: same `sarb_repo` row in `macro_variables`, shockable in retail mode (via join), not in insurance mode (no join row).

`sa_house_price_index` is **new** as a macro variable — add it to `macro_variables` with `tier=1`, `unit=index`, `cadence=monthly`, source adapter `synthetic_anchored:hpi` (or `fnb_hpi` once licensed).

### 4.5 Baselines + KRI thresholds

For each of the 13 retail micros, a `MicroVariableBaseline` row with:

- `value` — current real value sourced from ABSA AR2024 p.X / NCR Q4-24 / SARB FSR Nov-24
- `unit` — % or index
- `as_of_date` — Q4 2024 or latest available
- `source_type` — `synthetic_anchored` for Sprint 1 (real-data swap-in is Phase 5 Sprint 1.5+ post-onboarding)
- `source_doc` / `source_url` / `source_page` — citation pointing at the anchor source
- `kri_green_max` / `kri_amber_max` / `kri_direction` — thresholds per ABSA's internal appetite (or industry-typical if internal isn't available)

---

## 5. Source-tiered historical loader

For each Tier-1/Tier-2 macro variable AND each retail micro, we want 10 years of monthly history (where possible) in `macro_series_points`.

### 5.1 Adapter pattern

`backend/app/services/macro/adapters/` (new sub-package). Each adapter is a class that implements:

```python
class HistoricalAdapter(ABC):
    source_type: str  # "statssa" | "sarb" | "ncr_aggregate" | "yahoo" | "synthetic_anchored"
    cadence: str      # "monthly" | "quarterly" | "daily"

    @abstractmethod
    async def fetch(self, variable_code: str, start_date: date, end_date: date) -> list[SeriesPoint]:
        ...

    def to_monthly(self, points: list[SeriesPoint]) -> list[SeriesPoint]:
        """Resample to month-end if cadence != monthly."""
```

### 5.2 The 4 adapters in scope

| Adapter | Source | Coverage | Variables it owns |
|---|---|---|---|
| `StatsSAAdapter` | CSV pulls from statssa.gov.za | 25y monthly | sa_cpi_yoy · sa_unemployment |
| `SARBAdapter` | SARB Web Service API | 20y monthly | sa_repo_rate · sa_10y_bond_yield · usd_zar |
| `NCRAggregateAdapter` | Manually-curated CSV (NCR quarterly reports) | 12y quarterly → monthly resample | unsecured_npl_ratio · mortgage_arrears_90d (cohort proxies) |
| `SyntheticAnchoredAdapter` | Algorithmic synthesis (see §5.3) | 10y monthly | All retail KRIs without public series · sa_house_price_index *(until FNB HPI license lands)* |

Out of scope for Sprint 1 (deferred):
- `YahooFinanceAdapter` for jse_allshare / brent_crude — already exists in current codebase, reused as-is
- `FNBHPIAdapter` — vendor license pending; synthetic-anchored substitute carries the gap

### 5.3 Synthetic-anchored algorithm

For a retail KRI without public time-series, the algorithm is:

```
1. Pick an anchor: a real public series correlated with the target
   (e.g., NCR aggregate consumer credit health → mortgage_npl_ratio).
   Each retail micro has a fixed anchor mapping declared in
   phase5_retail_micros.yaml.

2. Resample the anchor to monthly if needed:
   - Quarterly NCR data → forward-fill to monthly, OR
   - Linear interpolation between observation points (configurable
     per anchor; default = forward-fill which is more honest for
     reported KRIs that don't actually change between releases).

3. Scale the anchor to the target's baseline at the anchor's
   most-recent observed date:
       target(t) = baseline_target * (anchor(t) / anchor(baseline_date))

4. Apply industry-typical product-mix adjustment if needed:
   if target is per-product, scale by the published portfolio mix
   (e.g., NCR shows ~38% mortgage, ~30% unsecured of total private
   credit).

5. Add monthly noise calibrated to real anchor variance:
       noise = N(0, σ_anchor_monthly * 0.4)
   Rationale for the 0.4 factor: cuts the synthetic series'
   month-on-month variance to roughly half the anchor's, reflecting
   the imperfect proxy relationship without making the chart look
   suspiciously smoother than reality.

6. Stamp every point with:
       source_type = "synthetic_anchored"
       source_doc  = "Derived from <anchor_source>; algorithm v1 (0.4 noise)"
       source_url  = link to anchor's public page
       anchor_code = the anchor variable's code (for traceability)
```

Each synthetic-anchored series appears in the UI with a visible `synthetic_anchored` badge. Hovering shows the anchor + algorithm version. Honest. Defensible.

Algorithm version `v1` is locked for Sprint 1. Future algorithm tweaks bump the version (`v2`, etc.) and re-stamp the affected series — this is the same versioning pattern used by `elasticity_snapshot_json` so old runs survive intact.

### 5.4 Backfill orchestration

One-shot Celery task `seed_phase5_retail.delay()` runs through the 4 adapters in priority order (StatsSA → SARB → NCR → Synthetic), populating `macro_series_points` for ~20 series × ~120 monthly observations = ~2400 rows. Finished in <1 minute.

Also a CLI entry: `python -m app.scripts.seed_phase5_retail` for dev iteration without Celery.

---

## 6. UI changes

### 6.1 Top-bar vertical switcher

New component `frontend/src/components/layout/VerticalSwitcher.tsx`. Renders as a small dropdown slotted left of the dark-mode toggle in the top bar.

- Dropdown options driven by `/api/v1/verticals` (new endpoint listing active Vertical rows ordered by `display_order`)
- Selected vertical persisted in `useContextStore` (Zustand) — already the pattern used for regions
- URL query param `?vertical=retail_banking` mirrors the state, so links shared between teammates open in the same vertical
- Default for new sessions during demo window = `retail_banking`

Pages that read the active vertical:

- `/scenarios/macro` — filters T1 user-shockables, selects composite rules, picks the right baselines
- `/scenarios/runs` — filters Past Scenario Runs by vertical
- `/risk-briefing/clustering` — clusters get a domain badge regardless of switcher state; switcher value pre-selects which clusters to feature visually (not hard-filter)
- `/risk-briefing/recent-trends` — Recommended Actions filtered to the vertical

Pages that don't change with vertical: Risks (all), Graphs (all), Copilot (all), Governance (all). The switcher disappears or greys when on those pages.

### 6.2 Cluster domain badge

On `ClusterCard` in `risk-briefing/_shared.tsx`, add a small badge after the category Badge:

```
[CATEGORY · credit] [DOMAIN · retail]
```

Computed at render time from a hardcoded `CATEGORY_TO_DOMAIN` map (Sprint 3 promotes this to a real persisted column):

```ts
const CATEGORY_TO_DOMAIN: Record<string, "retail_banking" | "insurance" | "both"> = {
  credit:       "retail_banking",
  fraud:        "retail_banking",  // for demo; both in reality
  market:       "both",
  operational:  "both",
  model:        "both",
  regulatory:   "both",
  climate:      "insurance",
  cyber:        "both",
};
```

### 6.3 Prism panel — vertical-aware drivers + hand-off

`PrismPanel.tsx` currently has the 4 drivers hardcoded for insurance (`brent_crude · gpr_index · usd_zar · global_reins_index`). Replace with per-vertical lookup:

```ts
const DRIVER_META_BY_VERTICAL = {
  insurance: [ /* existing 4 */ ],
  retail_banking: [
    { code: "sarb_repo",            label: "SARB Repo Rate",     ... },
    { code: "sa_house_price_index", label: "SA House Prices",    ... },
    { code: "sa_unemployment",      label: "SA Unemployment",    ... },
    { code: "usd_zar",              label: "USD/ZAR",            ... },
  ],
};
```

Cluster's inferred domain (from §6.2 map) drives the lookup.

The existing sessionStorage hand-off payload extends:

```ts
sessionStorage.setItem("prism-prefill", JSON.stringify({
  shocks,
  horizon_months: 12,
  vertical_id: "retail_banking",  // NEW
  source: { type: "threat_cluster", title, snapshot: clusterSnapshot },
}));
```

`/scenarios/macro` reads `vertical_id` on mount and calls `setVertical("retail_banking")` before applying shocks. The top-bar switcher reflects the change.

### 6.4 Prism YAML — slice from Sprint 3

For Sprint 1, hand-curate ONE category × vertical combination needed by the demo: `credit × retail_banking`.

```yaml
# cluster_macro_rules.yaml (excerpt — Sprint 1 addition)
credit:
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

Other categories' retail entries → Sprint 3.

---

## 7. Real-signal seeding for the demo cluster

The audience must see a *real* cluster on Clustering for Risk, not a fixture. Per SME guidance: **"seed data that is actually true and happening"** — meaning fresh, sourced retail-banking signals pulled from feeds the platform would consume in production, not a hand-curated CSV snapshot.

### 7.1 Approach — extend the existing source registry, then let the pipeline run

The platform already ingests RSS via the `DataSource` table consumed by `ingest_all_rss_feeds` (every 30 min). The fix is **adding retail-banking-relevant sources to that registry** and letting the existing pipeline pull the last 30 days. No fixture CSV, no one-shot upload — the demo cluster is whatever the platform's normal ingestion path produces.

### 7.2 SA retail-banking sources to add

Six publisher feeds + four Google-News keyword feeds, all targeting SA retail credit, household debt, and banking. Added as `DataSource` rows in `backend/data/seeds/phase5_retail_banking_sources.yaml`:

| # | Source | Type | Feed URL (verified at seed time) | category_hint |
|---|---|---|---|---|
| 1 | **Moneyweb** | publisher RSS | `https://www.moneyweb.co.za/feed/` | credit |
| 2 | **BusinessTech — Finance** | publisher RSS | `https://businesstech.co.za/news/finance/feed/` | credit |
| 3 | **Daily Maverick — Business Maverick** | publisher RSS | `https://www.dailymaverick.co.za/section/business-maverick/feed/` | credit |
| 4 | **News24 Fin24** | publisher RSS | `https://www.news24.com/fin24/rss` | credit |
| 5 | **Business Day** | publisher RSS | `https://www.businesslive.co.za/bd/rss/` | credit |
| 6 | **Engineering News — Banking & Finance** | publisher RSS | `https://www.engineeringnews.co.za/rss/topic/banking-finance` | credit |
| 7 | Google News keyword: **"South Africa mortgage NPL"** | aggregator | `https://news.google.com/rss/search?q=%22south+africa%22+mortgage+NPL+OR+arrears&hl=en-ZA` | credit |
| 8 | Google News keyword: **"SARB repo rate hike"** | aggregator | `https://news.google.com/rss/search?q=SARB+repo+rate+hike+south+africa&hl=en-ZA` | credit |
| 9 | Google News keyword: **"SA household debt"** | aggregator | `https://news.google.com/rss/search?q=%22south+africa%22+household+debt+OR+%22debt+service%22&hl=en-ZA` | credit |
| 10 | Google News keyword: **"NCR South Africa credit"** | aggregator | `https://news.google.com/rss/search?q=NCR+%22national+credit+regulator%22+south+africa&hl=en-ZA` | regulatory |

Feed URLs above are starting points — verified live by the seeding script before insertion (HEAD request returning 200; valid feedparser parse). If a feed has changed structure or moved, the seeder fails loudly and the URL is corrected before commit. **No URL is added blindly.**

The existing `MAX_SIGNAL_AGE_DAYS` config controls the look-back window — set to 30 for the demo run, matching the SME guidance of "last 30 days kind".

### 7.3 Why these sources

- **Moneyweb / BusinessTech / Daily Maverick / Business Day** — the four most-cited SA financial dailies. Anything that breaks on SA retail credit shows up across these within 24 hours.
- **News24 Fin24** — broader audience, often the first publisher of bank announcements.
- **Engineering News — Banking & Finance** — picks up sector-specific commentary the dailies sometimes miss.
- **Google News keyword feeds** — the four topic-specific queries are the platform's pattern for catching cross-publisher coverage of a narrow topic (already used in the codebase for Reuters via Google News). They give us cross-cutting coverage without us choosing which publishers matter.

The four global / regulatory sources already in the production registry (BIS · ECB · SARB · Reuters banking) **continue ingesting unchanged** — they keep delivering market-wide context that frames the retail cluster.

### 7.4 Seeding pipeline (mechanics)

1. **Insert sources** — `python -m app.scripts.seed_phase5_retail_sources` reads `phase5_retail_banking_sources.yaml`, verifies each feed is live, and upserts into `DataSource`.
2. **Set look-back** — confirm `MAX_SIGNAL_AGE_DAYS=30` in `.env` for the demo window (we can dial up to 60 if 30 produces a thin cluster).
3. **Trigger ingestion** — `celery -A app.workers.celery_app:celery_app call app.workers.tasks.ingest_rss.ingest_all_rss_feeds` (or wait for the next 30-min Beat tick).
4. **Wait for orchestrator** — the existing `process_unprocessed_batch` task chews through signals at 10/batch. For ~150 expected new signals, ~5 min end-to-end.
5. **Generate briefing** — `celery -A ... call app.workers.tasks.generate_briefing.generate_briefing` produces an `IntelligenceBrief` row, which the Clustering for Risk page reads.
6. **Verify acceptance criteria** — at least one cluster with: `category=credit`, `risk_count ≥ 5`, `max_severity ≥ 6`, `severity_trend=escalating`, `regions contains "South Africa"`. If not met, see §7.5.

### 7.5 What we do NOT do

- We do **not** hand-edit any cluster, signal, or briefing row to make the demo land. The cluster is whatever the platform's normal pipeline produces from the real feeds.
- We do **not** maintain a fixture CSV of signals. The seed file is the *source registry*, not the *signal data*.
- We do **not** cherry-pick which signals survive dedup. The existing hash + semantic dedup runs unchanged.

### 7.6 Fallback if the cluster doesn't converge

If after step 6 no credit cluster emerges with the acceptance criteria, the fallback in priority order is:

1. **Add 2–3 more keyword-feed sources** (e.g., "SA mortgage default", "South Africa credit default swap"). New sources, same pipeline. Re-trigger ingestion.
2. **Widen `MAX_SIGNAL_AGE_DAYS` to 60** for the demo window.
3. *(Last resort, with a clear note in the demo-prep checklist)* hand-curate ~10 supplementary signals as a CSV ingested via `/api/v1/upload`, exactly as we'd ingest a real internal-incident CSV. Each signal still carries a real source_url; we're widening the corpus, not faking content.

Fallback (1) and (2) are *configuration tweaks* — the pipeline is unchanged. Fallback (3) is reserved for the worst case and is the only path that touches a CSV.

### 7.7 Storage

- `backend/data/seeds/phase5_retail_banking_sources.yaml` — the source registry additions.
- `backend/app/scripts/seed_phase5_retail_sources.py` — the live-verify-then-upsert script.

No CSV of signals lives in the repo. The signals themselves arrive at run-time from the feeds.

---

## 8. Sequencing

```
Wk 1                   Wk 2                   Wk 3                   Wk 4
─────────────────────  ─────────────────────  ─────────────────────  ─────────────────────
Schema migration       Adapters + history     Edges + composites     Demo wiring + QA
(3-4 d)                loader (4-5 d)         + Prism slice (5-6 d)  (3-4 d)

  Vertical schema        StatsSA / SARB         20 edges curated +     Prism YAML for credit
  + Domain ext           adapters               fitted (where data)    × retail
  vertical_user_shock    NCR aggregate          3 composites           Real-signal CSV
  composite_kri_rules    SyntheticAnchored      Baselines loaded       curation + ingest
  Insurance backfill     ~20 series × 120 obs   KRI thresholds         End-to-end demo
  Parity test fixture    backfilled             written                rehearsal · QA
                                                                       Pre-cache demo run
                                                Vertical switcher       Add retail-banking
                                                + Prism vertical-       RSS sources to the
                                                aware drivers           DataSource registry,
                                                                        trigger ingestion,
                                                                        verify the demo
                                                                        cluster emerges
```

Wk 4 is intentionally lighter — buffer for issues, polish, and rehearsing the storyboard with the actual audience-facing copy. The retail-banking-source ingestion runs continuously through Wk 4 so the demo signals stay fresh (last-30-days) on each rehearsal.

---

## 9. File / folder touch-list (preview)

This is the rough surface area the implementation plan will detail:

**Schema:**
- `backend/alembic/versions/<new>_phase5_retail_vertical.py`

**Models:**
- `backend/app/models/domain.py` — extend Domain (3 columns)
- `backend/app/models/vertical_shockable.py` *(new)* — VerticalUserShockable join
- `backend/app/models/composite_kri.py` *(new)* — CompositeKriRule

**Services:**
- `backend/app/services/macro/simulator.py` — replace COMPOSITE_RULES dict with DB query
- `backend/app/services/macro/adapters/__init__.py` *(new)*
- `backend/app/services/macro/adapters/base.py` *(new)*
- `backend/app/services/macro/adapters/statssa.py` *(new)*
- `backend/app/services/macro/adapters/sarb.py` *(new)*
- `backend/app/services/macro/adapters/ncr_aggregate.py` *(new)*
- `backend/app/services/macro/adapters/synthetic_anchored.py` *(new)*

**API:**
- `backend/app/api/v1/verticals.py` *(new)* — GET /verticals
- `backend/app/api/v1/macro.py` — vertical-aware variables / micro-links responses

**Scripts:**
- `backend/app/scripts/seed_phase5_retail.py` *(new)* — Domain, micros, edges, composites
- `backend/app/scripts/seed_phase5_retail_sources.py` *(new)* — verify-then-upsert RSS sources

**Seeds:**
- `backend/data/seeds/phase5_retail_domain.yaml` *(new)*
- `backend/data/seeds/phase5_retail_micros.yaml` *(new)*
- `backend/data/seeds/phase5_retail_edges.yaml` *(new)*
- `backend/data/seeds/phase5_retail_composites.yaml` *(new)*
- `backend/data/seeds/phase5_retail_banking_sources.yaml` *(new)* — 10 retail-credit feeds
- `backend/data/seeds/cluster_macro_rules.yaml` — append `credit.retail_banking`

**Frontend:**
- `frontend/src/components/layout/VerticalSwitcher.tsx` *(new)*
- `frontend/src/components/layout/TopBar.tsx` — slot the switcher in
- `frontend/src/stores/useContextStore.ts` — selectedVertical state + persistence
- `frontend/src/components/prism/PrismPanel.tsx` — vertical-aware drivers + sessionStorage payload
- `frontend/src/app/risk-briefing/_shared.tsx` — domain badge on ClusterCard
- `frontend/src/app/scenarios/macro/page.tsx` — read incoming vertical from sessionStorage
- `frontend/src/stores/useMacroShockStore.ts` — vertical-filtered fetches

**Tests:**
- `backend/tests/test_services/test_macro_simulator_parity.py` *(new)*
- `backend/tests/test_services/test_macro_adapters.py` *(new)*

---

## 10. Open items (Sprint 3 ownership)

So Sprint 1 doesn't accidentally absorb work that belongs later:

| Item | Sprint 1 says | Sprint 3 owns |
|---|---|---|
| Cluster.domain real column | Render-time map only | Schema column + AI sets it during clustering |
| Magnitude→% calibration | Frontend constants stay | Move to `prism_magnitude_calibration` DB table |
| All 8 categories × 2 verticals Prism YAML | Only `credit × retail_banking` | Full 8 × 2 = 16 combos curated with refs |
| `prism_cluster_fits` table (fitted elasticities) | Not in scope | Schema + fitter pipeline |
| Vehicle-theft monthly granularity fit | Edge 7 ships as `expert_prior` | Real monthly source procured + fit |
| FNB HPI vendor data | Synthetic-anchored substitute | Real-data swap-in post license |

---

## 11. Sign-off checklist

Before this spec becomes an implementation plan via `writing-plans`:

- [ ] Schema additions (§3) — Vertical/Domain elevation strategy reviewed
- [ ] Retail content (§4) — 13 micros, 20 edges, 3 composites all sane
- [ ] Synthetic-anchored algorithm (§5.3) — 40% noise factor agreed
- [ ] Real-signal seeding (§7) — feed-registry-extension approach acceptable; the 10 retail-banking feeds in §7.2 are the right ones (add / remove publishers as needed)
- [ ] Demo storyboard (§2) — every step is a real platform behaviour, not a hand-wave
- [ ] Out-of-scope items (§10) — none of these should be pulled forward without re-planning

---

*End of design document.*

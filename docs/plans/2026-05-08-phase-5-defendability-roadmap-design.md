# Risk Nexus — Phase 5: Defendability Roadmap

**Status:** Draft for SME review
**Date:** 2026-05-08
**Owner:** Risk Nexus engineering
**Audience:** Business SMEs (ABSA risk function), product, engineering

---

## 1. Executive Summary

### The problem in one sentence

Today, large parts of Risk Nexus's analytical surface — severity scoring, threat-cluster macro implications, and (in places) elasticity assertions — depend on LLM judgement without a quantitative audit trail. This is fine for an exploratory tool. It does not survive a deep-dive review where every number on screen will be probed.

### The single defensibility bar we are aiming for

> **Pick any number on screen → click once → see its provenance.**

For every value the platform displays — a severity score, a Prism driver direction, a cascade β, a projected KRI — there must be an answer to "where did this come from" that is either:

1. A **fitted statistical relationship** (with R², sample size, fit method), OR
2. A **curated value** with a **literature citation** (paper, regulator publication, vendor data with page reference), OR
3. An **expert prior**, **explicitly flagged** in the UI as such — never implicit.

If any value answers "the LLM said so" or "trust me", we have not yet shipped Phase 5.

### What we are proposing

Five work-streams, sequenced into four sprints, ~10 weeks of solo engineering work.

| # | Work-stream | What it fixes |
|---|---|---|
| 1 | **Severity model** | Today 100% LLM-driven. Becomes a feature-explainable scorecard with LLM as one capped input among eight. |
| 2 | **Prism rule expansion** | Today only 2 of 8 cluster categories have curated rules. All 8 get YAML rules + literature refs, plus a fitted-elasticity layer that activates as data accumulates. |
| 3 | **Cascade visualisation** | Today the math is solid but invisible. Trace-on-click, with full β provenance, makes every cascade step inspectable on screen. |
| 4 | **Retail Banking vertical** | Today insurance-only. Adds a parallel retail vertical (mortgage, vehicle finance, unsecured personal, credit card) with its own T1/T2/KRIs. |
| 5 | **KRI historical time-series** | Today a single `current_value` per KRI. Becomes 5–10 years of monthly history, sourced and citable, enabling fitted relationships everywhere upstream. |

### Sequencing

Work-streams **4 + 5 collapse into the urgent demo sprint**. Work-streams **1, 2, 3 follow serially** post-demo.

```
Sprint 1 (Wk 0–4) ── WS 4 + 5  ── Retail vertical + history loader (DEMO)
Sprint 2 (Wk 5–6) ── WS 1      ── Severity model
Sprint 3 (Wk 7–8) ── WS 2      ── Prism rule expansion
Sprint 4 (Wk 9–10) ── WS 3     ── Cascade visualisation
```

### What we need from SMEs

Five concrete decisions, captured at the end of this document. The most consequential are: (1) tolerance for synthetic data while real-data onboarding completes, and (2) whether ~10% of edges shipping as "expert prior" with explicit UI flagging is acceptable for the demo bar.

---

## 2. The defensibility problem today

Risk Nexus has five layers where a sceptical reviewer could probe and find an unsatisfying answer.

| Layer | What's defensible today | What isn't |
|---|---|---|
| **Ingestion** | Source URL, published date, hash + semantic dedup all logged | — |
| **Severity scoring** | LLM produces 1–10 score, recency modifier applied | No feature breakdown · LLM is non-deterministic · "why this 7 not 6" has no answer |
| **Threat clustering** | Algorithm is deterministic, thresholds documented | — |
| **Prism (cluster → macro implications)** | 2 of 8 categories (climate, cyber) curated in YAML with rationale | 6 of 8 categories: LLM picks direction + magnitude with no citation · magnitude→% lookup is hardcoded frontend constants · drivers are insurance-shaped (irrelevant for retail clusters) |
| **Macro shock simulator** | Math correct · elasticity_snapshot persisted per run · curated β have rationale + literature_ref | Trace forensics not exposed in UI · Insurance-only vertical · KRI baselines have no historical series |

The math in the simulator is the strongest part of the platform; it is also the one least visible to a reviewer because the UI does not surface where each number came from. Phase 5 fixes both the actual gaps (severity, Prism, retail vertical, history) and the visibility gap (cascade trace).

---

## 3. The five work-streams

### 3.1 Work-stream 1 — Severity Model

**Today.** The `score_severity` LLM tool returns 1–10 inside each specialist agent. Multi-agent path uses an LLM aggregation with `max(severities)` fallback. Recency modifier added. Clamped. End of chain. No feature breakdown. No calibration. No replayability.

**Phase 5 approach: hybrid scorecard with LLM as one capped feature.**

```
severity = normalise_to_1_10(
    w_source  · source_authority           [0..2]   ← from RawSignal.source family
  + w_entity  · entity_watchlist_overlap   [0..2]   ← cosine sim to watchlist entities
  + w_sent    · sentiment_intensity        [-1..+1] ← existing sentiment field
  + w_kri     · current_kri_pressure       [0..2]   ← KRI traffic-light state at signal time
  + w_hist    · historic_analogue_sim      [0..2]   ← Qdrant similarity to past labelled high-sev
  + w_llm     · llm_severity_capped        [0..3]   ← existing tool output, capped at 3 of 13
  + w_agree   · multi_agent_agreement      [0..1]   ← count of specialists that fired
  + w_recent  · recency_modifier           [-2..+1] ← existing time-decay rule
)
```

The LLM still contributes — but capped at 3 points of 13 total, so it can no longer dominate. Every other component traces to a named upstream value. The dossier UI gets a stacked-bar "Severity breakdown" panel. Auditor probes "why 7?" → the bars + tooltip table answer with arithmetic.

**Why this fits cold-start.** We do not yet have 1000+ analyst-labelled signals required for a pure ML model. Expert-prior weights are set by an analyst panel, periodically re-tuned. As labels accumulate (front-loaded by 300 grades during Sprint 2 + organic grading from analysts using the dossier), Phase 6 may migrate to a calibrated ensemble.

**Why this is the highest-ROI defensibility win.** "100% LLM-driven severity" is the most jarring single thing in the platform. Fixing it ripples into every alert, briefing, KRI feedback computation downstream.

**System changes.**

- New `SeverityScorer` service in `backend/app/services/severity/` — pure-Python, deterministic given inputs
- New `severity_breakdown_json` column on `RiskItem` storing every feature contribution
- `assemble_output` in `specialist_base.py` calls the new scorer instead of LLM-only severity
- Dossier UI gets a "Severity breakdown" panel (stacked bar + tooltip-able feature table)

**Effort.** ~7–10 days.

---

### 3.2 Work-stream 2 — Prism Rule Expansion

**Today.** 2 of 8 cluster categories (climate · cyber) have hand-curated YAML rules in `cluster_macro_rules.yaml`. The other 6 (credit · fraud · market · operational · model · regulatory) fall through to a free-form LLM generation that asserts direction and magnitude with no quantitative backing. The qualitative→percentage conversion is a hardcoded frontend constants block in `PrismPanel.tsx` with no calibration source visible. The driver list is insurance-shaped (brent · gpr · usd_zar · global_reins_index) — irrelevant for retail credit clusters.

**Phase 5 approach: curated backbone + fitted refinement (mirrors macro graph pattern).**

This is the same architectural shape used today for `macro_links`: a `curated` value with literature reference is the day-one default; a `fitted` value (β, R², n) is computed when historical data supports it; resolution at runtime prefers fitted when **R² > 0.4 AND n ≥ 30**, else uses curated. Quarterly refit cadence keeps fits current.

**Three concrete changes.**

1. **Per-vertical drivers.** A retail credit cluster doesn't push reinsurance — it pushes provision coverage. Driver lists become vertical-aware:
   - *Insurance clusters:* brent · gpr · usd_zar · global_reins_index (current set)
   - *Retail clusters:* repo · sa_house_price_index · sa_unemployment · usd_zar
   - *Cross-vertical (fraud, regulatory):* usd_zar · gpr + a category-specific driver

2. **Magnitude calibration moves to a database table, not frontend constants.** New `prism_magnitude_calibration(driver_id, magnitude_tag, percentage, source_doc, source_url)`. Every weak/moderate/strong number is now sourced and migration-tracked, not buried in TypeScript. (For demo, we ship with the current values; Phase 6 plans a proper data-fit calibration.)

3. **Citations surface in the UI.** Each driver entry in the Prism panel gets a hover/click revealing: direction · magnitude · % · rationale · literature_ref · `[fitted on N obs, R²=X.XX]` indicator when fitted-path was used.

**LLM path becomes an explicit fallback** only when YAML and fits are both empty, and is **flagged in the UI** as "AI-generated, awaiting curation".

**System changes.**

- `cluster_macro_rules.yaml` expanded to **8 categories × 2 verticals** with literature refs
- New `prism_magnitude_calibration` table (replaces frontend constants)
- New `prism_cluster_fits` table (analogous to macro_links fitted columns)
- New `prism_resolver` service in `backend/app/services/prism/` — returns final entries with full provenance
- N-vertical schema (future-proofs wholesale, asset_management for Phase 6)

**Effort.** ~8–10 days.

---

### 3.3 Work-stream 3 — Cascade Visualisation

**Today.** The math in the simulator is solid: every macro→macro and macro→micro edge has a per-period contribution; `elasticity_snapshot_json` persisted per run captures every β used; trace endpoint exists at `GET /shock/runs/{id}/trace?target=...&period=...`. What's missing is the **UI consumer** for this trace data.

**Phase 5 approach: trace-on-click + period scrubber.**

Click any node — Sankey or grid — and a side-pane opens showing:

- Variable, period, projected value, KRI status
- **Inbound contributions** as a table: `(driver · src_period_value · β · lag · damping · contribution)` with `Σ contributions = total`
- For **composites:** "this is a derived KRI" + the weighted-sum breakdown (composites aren't cascade nodes; they are algebra over constituents)
- For **each β:** whether **curated, fitted, or expert-prior** — pulled from `elasticity_snapshot_json`. Fitted shows R² and n; curated shows literature_ref; expert-prior shows the "awaiting fit" badge.

**Plus a period scrubber** above the Sankey with positions {0, 3, 6, 12}, defaulting to t=12 (horizon). Auto-play preview animates through periods on first open.

**Why this nails the brief.** Every old ShockRun reproduces its own forensics retroactively because we already persist `elasticity_snapshot_json`. Even when coefficients are re-seeded, prior runs survive intact — trace reads from snapshot, never from current `macro_links` rows.

**Plus an "Export trace" button** producing a one-page PDF with the arithmetic + provenance — for committee packs.

**System changes.**

- New `TracePanel.tsx` — sidebar component bound to `selected_node` zustand state
- `Sankey.tsx` and the macro/micro grid views both wire `onClick` → set `selected_node`
- API tweak: `/shock/runs/{id}/trace` extended to return per-contribution `(beta_used, beta_source, r2_if_fitted, literature_ref_if_curated)`
- Period scrubber component + auto-play
- Server-side PDF export for trace pages

**Effort.** ~6–8 days.

---

### 3.4 Work-stream 4 — Retail Banking Vertical

**Today.** Every retail-shaped asset is implicitly insurance: the `absa_insurance_baselines.yaml` seed file, composite KRI rules hardcoded in `simulator.py`, a single `business_line` enum on micro links. The data model already permits multi-vertical use (the schema is generic), but every populated row is insurance.

**Phase 5 approach: schema refactor + retail population.**

**Schema changes (multi-vertical foundation):**

- New `Vertical` table: `(code, label, default_t1_codes_json, is_active)`
- `micro_variable_baselines` and `macro_micro_links` gain `vertical_id` FK
- Composite rules move from Python dict in `simulator.py` to a `composite_kri_rules` table
- `is_user_shockable` becomes vertical-scoped via a join table
- UI gets a vertical switcher (top-bar dropdown), defaulting to retail for the demo
- Insurance state survives the migration unchanged — full functional regression test gates each schema deploy

**Retail population (breadth-first):**

| Product | KRIs (sample) | Macro→micro edges (count) |
|---|---|---|
| **Mortgage** | NPL ratio · arrears 30/90 · LTV migration · ECL coverage | ~4 |
| **Vehicle finance** | Vehicle NPL · vehicle arrears · write-off ratio | ~3 |
| **Unsecured personal** | Unsecured NPL · DSTI · balance growth · provision coverage | ~4 |
| **Credit card** | Card NPL · revolver rate · spend velocity | ~3 |

**Composite KRIs (3):**

- `retail_credit_loss_ratio` — book-weighted across products
- `retail_provision_coverage`
- `retail_capital_consumption` — RWA × default rate

**T1 (user-shockable in retail mode):** `usd_zar` · `gpr_index` · `sarb_repo` *(promoted from T2)* · `sa_house_price_index` *(new)* · `sa_unemployment` *(promoted from T2)*.

**Edge-mix calibration target:**

- ~60–70% **curated** with literature refs (BIS, SARB FSR, IMF FSAP, NCR)
- ~20–30% **fitted** on 10y monthly history where data exists (rate-sensitive edges to mortgage NPL/arrears, unemployment-sensitive edges to unsecured arrears, HPI-sensitive edges to LTV migration)
- ~10% **expert-prior** with an explicit flag (e.g., vehicle-theft → write-off ratio where data is annual)

**Effort.** Folded into Sprint 1 alongside WS 5 — ~16–19 days for both combined.

---

### 3.5 Work-stream 5 — KRI Historical Time-Series

**Today.** Each `KRIThreshold` row has a single `current_value`. There is no time-series. Claims about "we can show how this KRI moved through the 2020 shock" cannot be substantiated; everything that should follow from history (fitted Prism elasticities, KRI-pressure feature in severity model, event-correlation narrative) stays anecdotal.

**Phase 5 approach: source-tiered historical loader.**

Three tiers of source, each with a clearly-flagged provenance:

| Tier | Source | Coverage | Confidence |
|---|---|---|---|
| **Public free** | StatsSA P0141 (CPI), SARB MMR/bond_10y/repo, QLFS (unemployment), Yahoo Finance for JSE/oil/FX | 10–25y monthly, citable | High |
| **Vendor-licensed** | FNB HPI / ABSA HPI for house prices · NCR Consumer Credit detail | 12y monthly, citable, needs license | High once procured |
| **Synthetic-anchored** *(demo path)* | Per-product arrears synthesised from NCR aggregate × industry-typical product mix; tagged `source_type=synthetic_anchored` | Medium, transparent | Acceptable for demo; replaced by real data on client onboarding |

**Decision (per SME guidance):** Phase 5 ships with **synthetic-anchored data** for the demo, with a clearly-flagged migration path to real-data sources after the client onboards. The synthetic-anchored values are not arbitrary — they are derived from public NCR / SARB aggregates scaled to industry-typical proportions, surfaced in the UI with the synthetic flag, and replaced row-by-row as real data lands.

**Adapter implementation pattern.** One adapter per source family, all in `backend/app/services/macro/adapters/`. Each adapter normalises to monthly cadence, writes to `macro_series_points` with full provenance fields. Backfill runs once per source on Sprint 1; Celery Beat schedules ongoing catch-up.

**Coverage target.**

- 10y monthly for SA macros (Tier 1 + Tier 2)
- 5–7y for retail KRIs (vendor-licensed when available, synthetic-anchored otherwise)
- All series tagged with `source_type · source_url · source_doc · as_of_date`

**System changes.**

- New `macro_series_loader` service + 6+ source adapters
- Backfill orchestration via Celery
- Series-points UI surface in the KRI dossier (sparkline + drill-through to source)
- Provenance badges on every chart

**Effort.** Folded into Sprint 1 alongside WS 4 — ~16–19 days for both combined.

---

## 4. Multi-vertical: Insurance + Retail Banking

Why retail matters now: the upcoming demo audience is a banking — not insurance — review. Showing only insurance shocks would put the platform on the wrong vertical for the conversation that's actually about to happen.

The data model already permits multi-vertical use; what doesn't is the **populated content** (every YAML, every Python dict, every threshold YAML is insurance-shaped). Phase 5 turns the model from monomorphic (insurance-only by content) to genuinely multi-vertical (insurance + retail, with schema room for wholesale and asset management).

**Where insurance and retail differ:**

| | Insurance (today) | Retail Banking (Phase 5) |
|---|---|---|
| **T1 (user-shockable)** | brent · usd_zar · gpr · global_reins_index | usd_zar · gpr · repo · sa_house_price_index · sa_unemployment |
| **T2 most relevant** | fuel · CPI · JSE all-share | repo · 10y bond · unemployment · CPI · HPI · disposable income |
| **Micros** | combined ratios, severity, frequency, lapse, SCR | NPL ratio, arrears by product, LTV, DSTI, ECL coverage |
| **Composites** | motor / property combined ratio · life SCR | retail credit loss ratio · provision coverage · capital consumption |

`global_reins_index` is irrelevant for retail. `sa_house_price_index` is irrelevant for insurance (today). Some T2s (CPI, unemployment, repo) are shared and matter to both — driving the *case* for a generic multi-vertical schema rather than two parallel single-vertical builds.

---

## 5. Sequencing & timeline

### Critical path

```
                  ┌─ provides KRI history → WS 1 (kri_pressure feature)
WS 4+5 (Sprint 1) ┤
                  └─ provides macro history → WS 2 (prism fitter)

WS 1 (Sprint 2) ── provides labels (severity grades) → WS 2 (fit refinement)

WS 2 (Sprint 3) ── independent

WS 3 (Sprint 4) ── independent (only needs elasticity_snapshot_json, already persisted)
```

### Sprint plan

| Sprint | Calendar | Work-streams | Effort | Deliverable |
|---|---|---|---|---|
| **1** | Wk 0–4 | WS 4 + 5 | 16–19 d | **Demo-ready retail vertical** with multi-vertical schema, source-tiered history, retail edges (curated + fitted where data permits), narrative + Sankey wired |
| **2** | Wk 5–6 | WS 1 | 7–10 d | **Severity scorecard live** in the orchestrator; dossier shows feature breakdown panel; 300 backfilled labels from analyst grading |
| **3** | Wk 7–8 | WS 2 | 8–10 d | **All 8 cluster categories curated** with literature refs; magnitude calibration in DB; per-vertical Prism panels |
| **4** | Wk 9–10 | WS 3 | 6–8 d | **Trace-on-click everywhere**; period scrubber; PDF export of trace |
| **Total** | **10 weeks** | | **37–47 d** | Phase 5 done |

### Parallel free-start

The **analyst-grading workflow** for the 300 historic-signal labels needed by WS 1 can begin during Sprint 1. No engineering blocker — it's a UI affordance plus a CSV export. Worth scoping ~1 day in Sprint 1 to surface the grading panel so labels accumulate while WS 4+5 builds.

---

## 6. Success criteria

The single defensibility bar — **pick any number on screen → click once → see provenance** — translates per work-stream:

| WS | Click-target | Provenance expected |
|---|---|---|
| 4 | retail edge β | `[FITTED · R²=0.X · n=Y]` or `[CURATED · SARB FSR p.42]` or `[EXPERT · awaiting data]` |
| 5 | KRI series point | `source_type · source_url · source_doc · as_of_date` |
| 1 | severity score | feature breakdown bar chart (8 components, weighted, named) |
| 2 | Prism driver entry | rationale + literature_ref OR `[fitted on N obs, R²=X]` |
| 3 | cascade node value | per-contribution arithmetic + per-β provenance from snapshot |

**A run is "Phase-5 ready" when every cell of every dashboard answers click-for-provenance within 1 click.** No exceptions.

---

## 7. Risks & mitigations

| Risk | Likelihood | Mitigation |
|---|---|---|
| **Vendor data licensing (FNB HPI, BankservAfrica) blocks history loader** | Medium | Phase 5 ships **synthetic-anchored** for affected series with explicit UI flag. Real-data swap-in is a row-by-row migration post-client-onboarding. *(Decided per SME guidance.)* |
| **Vehicle-theft data is annual, not monthly** | High | Mark vehicle-theft → write-off-ratio as `expert_prior` from day 1. Acknowledge gap in the UI; Phase 6 work-stream when monthly granularity is sourced. |
| **SME pushback: "we want everything fitted, no priors"** | Medium | Show the data-limits matrix upfront. Roughly 10% of edges ship as expert-prior with explicit flagging. The honest alternative is silent assertion which fails deep-dive harder. |
| **Schema migration breaks live insurance flows** | Medium | Parity matrix test (existing insurance shock runs reproduce identically post-migration) gates each schema deploy. |
| **LLM cost regression from severity scorer** | Low | Net LLM call count is flat — we cap LLM influence, we don't add calls. Cost test in Sprint 2 to confirm. |
| **Sprint 1 timeline slips (16-19 d in 20 working days is tight)** | Medium | Fallback: demo with **insurance retained as live + retail in shadow mode** (read-only, populated with curated-only edges, no fitted ones). Less powerful but ships. |

---

## 8. Phase 6 — Explicitly deferred

So the SME audience can see the boundary clearly:

- **Migration of severity model to a calibrated ensemble** (gated on accumulating ≥1000 labels)
- **Cascade replay animation** (educational walk-through of the cascade firing in topo order; expensive to build, narrow audience)
- **Additional verticals** — wholesale banking, asset management (schema supports them; Phase 6 populates)
- **Multi-tenant isolation** — different banks, different brand (orthogonal to defensibility)
- **Real-time fitter** — refit on every new observation (Phase 5 fits quarterly)
- **Magnitude calibration data-fit** — Phase 5 ships the values currently in frontend constants; Phase 6 fits them on history
- **Real-data swap-in** for synthetic-anchored series — kicks in row-by-row as client onboarding lands real licensed feeds

---

## 9. Open questions for SMEs

The five concrete items where SME input is most valuable. Recommended answers in italics; final calls are theirs.

1. **Synthetic data for the demo, real data on onboarding — confirmed direction?**
   *Recommended: yes — proceed with synthetic-anchored loader for vendor-locked series; replace row-by-row post-onboarding. UI flag stays visible until replaced.*

2. **Expert-prior tolerance — is ~10% of retail edges shipping as `[EXPERT · awaiting fit]` acceptable for the demo?**
   *Recommended: yes — explicit flagging is the defensible answer; silent assertion is the alternative and fails harder under scrutiny.*

3. **Severity weights — analyst panel sets initial values, periodic re-tune as labels accumulate?**
   *Recommended: yes — analyst panel for cold-start, re-tune via 5-fold CV every 6 months once labels reach n ≥ 200.*

4. **Magnitude calibration values — current frontend constants ship for the demo, Phase 6 plans the data-fit?**
   *Recommended: yes for demo. Phase 6 commitment to refit calibration on history once stable.*

5. **Phase 5 vs Phase 6 boundary — anything in section 8 that should be pulled forward, or anything in Phase 5 that should be pushed back?**
   *Recommended: hold the boundary as drawn. Defendability work first, polish and additional verticals next.*

---

## 10. Appendix — Glossary of system terms

| Term | What it means in Risk Nexus |
|---|---|
| **RawSignal** | One ingested feed item (RSS / NewsAPI / CSV). Persistent row with source URL, hash, dedup status. |
| **RiskItem** | Output of the LangGraph orchestrator after a RawSignal is processed. Has severity, category, entities, alert_level. |
| **Cluster** | A group of RiskItems sharing entities (greedy seed-and-grow). Surface-level unit for daily briefings. |
| **Prism** | The macro-implications panel attached to a cluster. Translates "what is this cluster" → "which macros move how". SA-relevance gated. |
| **Cascade** | The simulator's propagation of shocks through the macro DAG: T1 → T2 → Insurance / Retail micros, with elasticity, lag, damping. |
| **T1** | Tier-1 macro — exogenous, user-shockable (e.g., brent_crude, usd_zar). |
| **T2** | Tier-2 macro — derived via cascade (e.g., sa_cpi_yoy is derived from fuel + zar pass-through). |
| **Micro** | Per-vertical KRI input variable (e.g., motor_claims_severity, mortgage_npl_ratio). |
| **Composite KRI** | Algebra over micros (e.g., motor_combined_ratio = weighted sum of severity, frequency, theft, opex). Not a cascade node. |
| **β (beta)** | Elasticity — driver→target sensitivity. Curated (literature-cited) or fitted (regression on history) or expert-prior (flagged). |
| **Elasticity snapshot** | JSON blob persisted with each ShockRun capturing every β used at run time. Enables retroactive trace forensics. |
| **KRI traffic-light** | Green / amber / red status of a KRI vs its threshold (`higher_is_worse` or `higher_is_better`). |

---

*End of design document.*

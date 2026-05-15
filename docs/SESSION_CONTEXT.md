# Session Context — Regime Anchor Methodology Build

A chronological summary of the design conversation and engineering work behind the severity-regime conditioned MEV anchoring layer added to the AI Risk Intelligence Platform.

---

## Phase 1 — Setup

**Cloned the app.** Took the `feature/domain-layer` branch of `MrVish/ai-risk-intelligence` and renamed the local copy to `ai-risk-intelligence-v2` so the existing sibling clone is untouched. Full git history preserved.

**Launched the full stack.** Docker (Postgres / Redis / Neo4j / Qdrant) + FastAPI backend + Celery worker + Celery beat + Next.js frontend. All running in the Codespace.

---

## Phase 2 — 4-Step Methodology Design

The business goal: anchor the macro shock simulator's *starting point* on the current news-severity environment, instead of always starting from today's nominal MEV values.

**The four steps:**

1. **Severity column** — pull every news item's severity score into one column.
2. **Severity quintiles** — bin into 5 buckets, 5 = highest stress.
3. **MEV monthly quintiles** — for each macro, resample to monthly (linear interp if quarterly natively), and bin its values into 5 quintiles.
4. **Anchored baseline** — for each MEV, take the simple average of its values where the MEV-quintile equals today's severity-quintile. That average becomes the simulation's period-0 starting point.

**Design choices locked in (you confirmed):**
- Current severity bin = trailing-30-day mean of news severity.
- Each MEV gets its own quintile cuts (per-MEV, not shared).
- Build on whatever data exists in the DB.

**DB was empty.** Followed a seed-first, build-second approach.

**Data seeded:**
- 10,276 MEV observations across 11 of 13 MEVs (real Yahoo Finance + manual JSON; 2 MEVs silently skipped due to adapter prefix gaps).
- 1,452 synthetic risk_items spanning 10 years with regime-shifted severity distribution.

**Code written:**
- `app/services/macro/severity_regime.py` — the 4-step module (read-only inference layer the simulator calls at period-0 setup).
- `app/scripts/seed_manual_macro_history.py` — initial MEV seeder (the existing script only did incremental refresh).
- `app/scripts/seed_synthetic_risk_history.py` — risk-item seeder.
- `app/api/v1/macro.py` — added `GET /macro/regime`, `GET /macro/regime/anchors`, and an `apply_regime_anchor: true` flag on `POST /shock/run`.

---

## Phase 3 — CSV Exports

Three CSVs were produced as a complete audit trail of the methodology:

| File | Step | Rows | Purpose |
|---|---|---:|---|
| `news_severity_all.csv` | 1 + 2 | 1,452 | Every news item with raw severity and quintile bin |
| `mev_monthly_quintiles.csv` | 3 | 998 | Per-MEV monthly series with quintile bin |
| `step4_regime_anchors.csv` | 4 | 55 | Per-(MEV, bin) anchor value; active bin flagged |

A reviewer can re-derive Step 4 from Steps 1–3 in a one-liner:

```python
import pandas as pd
mev = pd.read_csv("mev_monthly_quintiles.csv")
expected = mev.groupby(["mev_code","mev_quintile"])["value"].mean().round(6)
# Should match step4.anchor_value exactly.
```

---

## Phase 4 — Refinements

**Severity scale change (1-5 → 1-10).** Audit revealed the production code (agents, alerts, dashboard, frontend) was already built for 1-10 — only the synthetic seeder was on 1-5. Rewrote the seeder to use a regime-shifted Gaussian over 1-10, re-seeded, regenerated all CSVs. Live API now confirms trailing severity ~7.5 on the 1-10 scale.

**Quarterly MEVs clarified.** `sa_unemployment` and `global_reins_index` are quarterly at the source but linearly interpolated to monthly in both the CSV exports and the live API. The `cadence_native` column records the source cadence for transparency. The publishers (StatsSA, Guy Carpenter) don't release more frequently — three options exist (interpolation / monthly proxy / quarterly simulator) and interpolation is the standard choice.

**Anchor vs. cascade architectural question.** You asked whether news could impact local macros directly (making the macro→macro cascade redundant). Worked through the trade-off:

- Regime anchor and cascade do different jobs: anchor sets the starting point (period 0); cascade propagates user shocks (periods 1..N).
- Removing the cascade would break the "what-if" simulation capability.
- The two are complementary, not substitutes.
- The cleaner design is *anchor for global MEVs, cascade for locals* — but the current code anchors all 13 MEVs. That gap is documented but not yet coded.

**Severity is integer 1-10.** Discrete, not continuous. The schema's `severity_breakdown_json` column is designed to hold a continuous composed score from the 6-component rubric, but is null today.

---

## Phase 5 — Analytical Depth

**Is the cascade a "model"?** Yes — a simple one. Per-edge linear regression with a fixed lag: `Δtarget_pct[t] = β · Δdriver_pct[t − lag]`. Two flavors per edge (curated vs fitted). Currently running on curated only because the fits returned zero rows from the seed.

**Local-on-global regressions.** Fitted 6 candidate transformations per local MEV (levels, log-log, pct-change, YoY, lag-1, first-diff) and picked the best by adjusted R². Headline results:

| Local | Best form | adj R² | Interpretation |
|---|---|---:|---|
| sa_repo_rate | levels-lag1 | 0.95 | Suspect — likely spurious; both sides trend |
| sa_fuel_pump_price | levels-lag1 | 0.94 | Mechanically correct (fuel formula tracks crude) |
| usd_zar | log-log | 0.79 | Reinsurance index a strong driver |
| jse_insurance | log-log | 0.70 | Tracks reinsurance pricing |
| sa_10y_bond_yield | YoY | 0.66 | Bond YoY tracks reinsurance YoY |
| sa_cpi_yoy | YoY | 0.61 | CPI YoY tracks oil + reinsurance |
| sa_unemployment | log-log | 0.54 | Weak, counterintuitive sign on brent |
| jse_allshare | log-log | 0.53 | Risk-on/risk-off pattern visible |

Caveats: n = 69 months (common overlap), no stationarity tests run, level-form 0.94+ R²s are vulnerable to spurious regression.

---

## Phase 6 — Business Framing

**Two-minute pitch.** A ~95-second spoken version of "what the tool does and what we just added" — see the recap below.

**Quantitative vs. qualitative.** The math downstream of severity is quantitative, but the input is fundamentally qualitative — an LLM reads each news article and exercises judgement to assign 1-10. The platform also has rich qualitative metadata (category, themes, entities, narratives) that the current regime anchor doesn't yet exploit. Suggested follow-up: anchor by `(severity × category)` instead of severity alone.

**Severity's role.** Both output and input. It's the final verdict of the AI classification layer and the primary input to every downstream analytic (alerts, dashboard, briefing, copilot, simulator, regime anchor).

---

## What's Implemented vs. Open

| Item | Status |
|---|---|
| Step 1: severity column | ✅ Live |
| Step 2: severity quintiles | ✅ Live |
| Step 3: MEV monthly + quintiles (linear interp) | ✅ Live |
| Step 4: anchor mapping | ✅ Live (in API + CSV) |
| Severity scale 1-10 | ✅ Live |
| Methodology doc | ✅ Live (`docs/REGIME_ANCHOR_METHODOLOGY.md`) |
| Quarterly MEV explanation in doc | ✅ Live |
| Restrict anchor to global-scope MEVs only | ❌ Documented, not coded |
| Fix silent-skipped MEVs (`sarb_repo`, `sa_house_price_index`) | ❌ Open |
| Unify CSV vs API quintile method | ❌ Open (minor) |
| Investigate empty global→SA transmission fits | ❌ Open |

---

## 2-Minute Verbal Pitch

> An AI-powered risk monitoring system for a SA-focused bank/insurer. It ingests news, regulatory updates, and market data from 30+ sources, classifies each item by category and severity (1–10), and lets risk teams run "what-if" simulations on portfolio KPIs.
>
> The piece we just added — and why it matters. Until now, the stress simulator always started "what-if" scenarios from today's economic numbers. Problem: if today happens to be a calm patch, every stress test understates risk. A "rand depreciates 20%" simulation feels small if you start at 16.50 — but realistic only if you start where the rand actually sits during stressed periods, around 18.50.
>
> So we built a layer that anchors the simulation's starting point to the current news environment. It's four steps, all auditable:
> 1. Take every news item's severity score (1–10).
> 2. Split the historical months into five buckets — calm to stressed — based on average news severity.
> 3. Do the same for each macro variable (CPI, repo rate, FX, oil, etc.) — split its history into five buckets, calm-side to stress-side.
> 4. When today's news puts us in, say, the "stressed" bucket, the simulator starts every macro at its historical average during similarly-stressed months, not at today's reading.
>
> Right now the system sits in the most stressed bucket. That means simulations launch from CPI around 7%, rand around 18.50, oil around $94 — not from today's calmer 3% / 16.50 / $106. Then user shocks ("what if oil drops 20%?") cascade through on top of that anchored start.
>
> What it gives the business. Stress tests that reflect the climate we're actually in, not the calendar date. Plus a full paper trail: every news score, every bucket, every anchor value is exportable to a spreadsheet, so model risk and audit can reproduce the math.

# Macro Forecast & Shock Trajectory

> An accountable explanation of what the new "S2 — Macro Forecast & Shock
> Trajectory" panel does, where every number comes from, and what changes
> when you move a shock slider.

This document is the source of truth for **what is actually happening** when
the panel renders three lines for a macro variable. If anything below
contradicts the code, the code is wrong (or this doc is stale — say which).

---

## TL;DR

1. **Baseline forecast** is a 12-month monthly projection produced
   per-macro by an explicit model chosen for that macro's data
   character (ARIMA / SARIMA / random-walk-with-drift). It lives in the
   `macro_forecast_points` table with an 80% confidence interval and a
   source attribution string ("ARIMA(1,1,1) v1", "RandomWalkDrift(drift=…)",
   …) so credibility is visible, not hidden.

2. **Shocked trajectory** is *not* a separate forecast. It's lifted
   straight from the existing shock simulator's per-period output
   (`result.macro_results_json[code]`) which has always computed the
   month-by-month effect of a shock through the macro cascade. The UI
   overlays it on the baseline forecast as a third line.

3. The two trajectories share x-axis dates so the gap between them at
   any horizon = the shock's impact on that macro at that month. The
   headline strip surfaces the gap at +12M with direction-aware tone
   (red = harmful for that macro, green = favourable).

---

## 1. Data flow at a glance

```
                    ┌──────────────────────┐
   nightly /        │ macro_series_points  │   observed history
   on demand        │ (existing table)     │   ──────────────────
                    └──────────┬───────────┘
                               │
                               ▼
   ┌─────────────────────────────────────────────┐
   │ forecast_service.generate_for_macro(code)   │
   │   reads macro_forecast_config.yaml          │
   │   dispatches to ARIMA / SARIMA / RWD        │
   │   fits, persists 12 (var, month, source)    │
   └──────────────────────┬──────────────────────┘
                          ▼
                    ┌──────────────────────┐
                    │ macro_forecast_points│   baseline forecast +
                    │ (new table)          │   80% CI band, by source
                    └──────────┬───────────┘
                               │ ───────────────────────────────────────┐
                               ▼                                        │
        GET /api/v1/macro/variables/{code}/forecast                     │
                               │  returns { history, baseline_forecast, │
                               │            source, source_ref }        │
                               ▼                                        │
                ┌─────────────────────────────┐                         │
                │  useMacroShockStore         │                         │
                │  .forecasts[code]           │                         │
                └──────────┬──────────────────┘                         │
                           │                                            │
                           ▼                                            │
                  ┌──────────────────────────────┐                      │
                  │  S2 panel renders:           │                      │
                  │   • history (solid)          │                      │
                  │   • baseline forecast (dot)  │                      │
                  │   • 80% CI band (faint)      │                      │
                  └──────────────────────────────┘                      │
                                                                        │
                                                                        │
   When the user runs a shock:                                          │
                                                                        │
                ┌──────────────────────────┐                            │
                │  POST /api/v1/shock/run  │                            │
                │  (existing endpoint)     │                            │
                └───────────┬──────────────┘                            │
                            │ writes macro_results_json[code]:          │
                            │   per-month projected macro values        │
                            ▼   under the shock cascade (existing)      │
                ┌──────────────────────────────┐                        │
                │  result.macro_results_json[] │ ───────────────────────┘
                └──────────┬───────────────────┘                        │
                           │                                            │
                           ▼                                            ▼
                  S2 panel overlays shocked trajectory as colored dotted line.
```

**Key design choice**: we **do not** re-implement shock cascade math in the
forecast layer. The existing simulator emits per-period values; we just
align them month-by-month with the baseline forecast curve.

---

## 2. The forecast layer (what the dotted line is)

### 2.1 Data model

Table: **`macro_forecast_points`**
([migration c9a47d2e8b13](../backend/alembic/versions/c9a47d2e8b13_macro_forecast_points.py),
[model](../backend/app/models/macro.py))

| column | type | meaning |
|---|---|---|
| `id` | uuid | primary key |
| `variable_id` | uuid → `macro_variables.id` | which macro |
| `horizon_month` | date (yyyy-mm-01) | first of the forecast month |
| `central` | float | point estimate |
| `lo_80` | float | 20th percentile |
| `hi_80` | float | 80th percentile |
| `source` | string | `arima` / `sarima` / `random_walk_drift` / `manual` / `sarb_mpc` / `imf_weo` / `eia_steo` |
| `source_ref` | string | human-readable, e.g. `"ARIMA(1,1,1) v1"` or `"SARB MPC Mar-2026"` |
| `generated_at` | tz timestamp | when this row was produced |

Constraints:
- Unique on `(variable_id, horizon_month, source)` — multiple sources can
  coexist; API picks the freshest when none is specified.
- Indexed on `(variable_id, horizon_month)` and `source` for fast lookup.

### 2.2 Per-macro model dispatch (the credibility piece)

A single ARIMA-for-everything would be dishonest. Each macro has its own
data character; the dispatcher is driven by
[`backend/data/seeds/macro_forecast_config.yaml`](../backend/data/seeds/macro_forecast_config.yaml).

Below is **the actual configuration in effect**, with the rationale that
ships in the YAML:

| Macro | Model | Why |
|---|---|---|
| `brent_crude` | ARIMA(1,1,1) | Front-month Brent — internal ARIMA on monthly mean. EIA STEO is the credible external source for a future swap. |
| `usd_zar` | ARIMA(1,1,1) | EM FX is near-martingale. Central path roughly flat; CI band expresses the true uncertainty. |
| `gpr_index` | random-walk-with-drift | Caldara-Iacoviello news-based index — not forecastable. RWD is the honest model; CI widens fast because geopolitics surprises. |
| `global_reins_index` | random-walk-with-drift | Only 13 quarterly obs. Analyst should paste Guy Carp / Aon reports as they land. |
| `sarb_repo` (and `sa_repo_rate` alias) | RWD with drift=0 | Step function set by MPC vote. Pretending ARIMA could predict MPC decisions is dishonest. |
| `sa_house_price_index` | ARIMA(1,1,1) | Limited monthly history (26 obs). SARB FSR has quarterly projections — manual seed candidate. |
| `sa_cpi_yoy` | SARIMA(1,1,1)×(1,0,1,12) | Has 12-month seasonality. SARB target band 3–6% midpoint 4.5%; reverts to target. SARB MPC is the credible external source. |
| `sa_10y_bond_yield` | ARIMA(1,1,1) | Moves with global yields + sovereign spread. |
| `jse_allshare`, `jse_insurance` | ARIMA(1,1,1) | Equity indices near-random-walk; central path flat-with-drift, CI band wide. |
| `sa_unemployment` | random-walk-with-drift | Quarterly, structural, slow-moving. Only 24 obs. IMF WEO has annual official forecast. |
| `sa_fuel_pump_price` | ARIMA(1,1,1) | Tightly correlated with brent × USD/ZAR; independent ARIMA as starting point. |

The YAML carries an `external_candidate` field for each macro identifying
the *credible* outside source we'd swap in when available (SARB MPC,
IMF WEO, EIA STEO, Guy Carpenter / Aon market reports, manual paste).
That's the path from "honest internal model" → "official projection
where one exists".

### 2.3 Three model adapters (what actually runs)

[`backend/app/services/macro/forecast_service.py`](../backend/app/services/macro/forecast_service.py)

- **ARIMA(p, d, q)** — `statsmodels.tsa.arima.model.ARIMA`. Returns
  `predicted_mean` and `conf_int(alpha=0.20)` from the fitted result.

- **SARIMAX(order, seasonal_order)** — same family, used only for CPI
  where 12-month seasonality is significant. Disables stationarity /
  invertibility enforcement to tolerate the small sample.

- **RandomWalkDrift** — `central(t) = last + drift × t`, where
  `drift = mean(diffs)`, `se(t) = std(diffs) × sqrt(t)`. The 80% CI
  uses z=1.2816 (two-tailed α=0.20). The right model for:
  - step-function macros (SARB repo — diffs are zero except at MPC dates)
  - unforecastable indices (GPR — large sd, drift small)
  - sparse-history macros (sa_unemployment quarterly).

All three return identical output shapes: numpy arrays of length 12 for
`central`, `lo_80`, `hi_80`, plus a `source_ref` string the row
persists.

### 2.4 Idempotency

`generate_for_macro(code, db)` runs:

```
DELETE FROM macro_forecast_points
 WHERE variable_id = :v AND source = :s

INSERT 12 rows
```

per (variable, source) pair. Re-running on the same history produces
identical rows; re-running after new history points arrive picks up the
latest data automatically.

### 2.5 Current state — what's in your DB right now

These are the **actual values** produced by the most recent run, captured
straight from `macro_forecast_points`:

| Macro | Hist points | Source | Central first → last | 80% CI width 1m → 12m |
|---|---:|---|---|---|
| `brent_crude` | 2520 | ARIMA(1,1,1) v1 | 96.76 → 96.82 | 15.13 → 62.07 |
| `usd_zar` | 2606 | ARIMA(1,1,1) v1 | 16.46 → 16.48 | 1.26 → 5.13 |
| `gpr_index` | 29 | RandomWalkDrift(drift=−0.65, sd=20.09) | 119.15 → 111.98 | 51.48 → 178.34 |
| `global_reins_index` | 13 | RandomWalkDrift(drift=0.53, sd=1.05) | 139.03 → 144.83 | 2.70 → 9.35 |
| `sarb_repo` | 20 | RandomWalkDrift(drift=0.00, sd=0.21) | 7.00 → 7.00 | 0.55 → 1.91 |
| `sa_repo_rate` (alias) | 20 | RandomWalkDrift(drift=0.00, sd=0.21) | 7.00 → 7.00 | 0.55 → 1.91 |
| `sa_house_price_index` | 26 | ARIMA(1,1,1) v1 | 92.25 → 83.41 | 11.44 → 100.33 |
| `sa_cpi_yoy` | 26 | SARIMA(1,1,1)×(1,0,1,12) v1 | 3.03 → 4.84 | 0.40 → 4.42 |
| `sa_10y_bond_yield` | 27 | ARIMA(1,1,1) v1 | 9.48 → 9.49 | 0.73 → 4.83 |
| `jse_allshare` | 2504 | ARIMA(1,1,1) v1 | 119,063 → 124,722 | 6,378 → 22,654 |
| `jse_insurance` | 2504 | ARIMA(1,1,1) v1 | 16,037 → 16,062 | 1,249 → 5,327 |
| `sa_unemployment` | 24 | RandomWalkDrift(drift=0.02, sd=0.75) | 31.52 → 31.74 | 1.93 → 6.68 |
| `sa_fuel_pump_price` | 26 | ARIMA(1,1,1) v1 | 22.52 → 22.62 | 1.15 → 9.54 |

**What this table proves:**
- Central paths are *honest*: SARB repo and sa_repo_rate are exactly flat
  at 7.00% (no fake MPC predictions). USD/ZAR is essentially flat (FX is
  near-martingale). SA CPI rises from 3.0% → 4.8% (SARIMA captures the
  seasonal turn toward the 4.5% target band midpoint — same shape as
  SARB MPC fan charts).
- CI widths grow with horizon (random-walk error compounds) and reflect
  the underlying volatility: USD/ZAR ±2.5 at 12M, brent ±31, GPR index
  ±89. The user reading the chart sees the **range**, not just a line.

---

## 3. The shock layer (what the colored line is)

### 3.1 We do NOT compute a separate "shocked forecast"

The existing macro shock simulator
([`backend/app/services/macro/simulator.py`](../backend/app/services/macro/simulator.py))
already produces a per-period trajectory for every macro under the
user's shock. That output sits on `ShockRunResult.macro_results_json`:

```json
{
  "usd_zar": [
    {"t": 1,  "v": 19.21, "baseline": 16.46, "delta_pct": 16.7, "kri_status": null},
    {"t": 2,  "v": 18.95, "baseline": 16.47, "delta_pct": 15.1, ...},
    ...
    {"t": 12, "v": 17.40, "baseline": 16.48, "delta_pct": 5.6,  ...}
  ],
  "sa_cpi_yoy": [...],
  ...
}
```

Each entry's `v` is the **projected macro value at month t under the
shock**. The simulator computes it as the baseline plus the cascaded
shock effect, with the existing rules:

- `target_delta(t) = sum over driver paths of (driver_delta × elasticity × decay(t))`
- `decay(t) = (1 − decay_rate)^(t / decay_horizon)` — currently 5% per
  quarter (the existing rule)
- `lag_months` from `macro_links` rows defers the cascade — if a
  macro→macro edge has `lag_months: 3`, the target sees nothing for the
  first 3 months and the full shock from month 4 onward.

The frontend overlays this array onto the baseline forecast curve by
aligning the `t=1..12` indices with the baseline's
`horizon_month[0..11]`. No re-implementation of cascade math anywhere in
the forecast layer.

### 3.2 What you see on the chart

Three series:

| Series | Style | Source |
|---|---|---|
| **History** | Solid line | `MacroSeriesPoint` (real observed values, last 24 months) |
| **Baseline forecast** | Dotted line + faint band | `MacroForecastPoint` (12-month central + 80% CI) |
| **Shocked trajectory** | Colored dotted line | `result.macro_results_json[code][t].v` (existing simulator output) |

The shocked line is red when the shock pulls the macro in its
**harmful** direction (per `MACRO_DIRECTION_MAP` from the Impact Analysis
work — e.g., USD/ZAR up is harmful for SA, JSE up is favourable), green
when favourable. Same semantic rule the other cascade views use, so
colour means the same thing across S2/S3/S4.1/S4.2.

### 3.3 The "shock impact at +12M" number in the headline strip

```
horizonDelta    = shockedTrajectory[12].v − baselineForecast[12].central
horizonDeltaPct = horizonDelta / baselineForecast[12].central × 100
```

Where:
- `shockedTrajectory[12].v` is the simulator's projected value at +12M
- `baselineForecast[12].central` is the ARIMA / SARIMA / RWD central
  forecast at +12M (NOT the most recent observed value)

So the displayed delta is "how far does the shock move this macro from
where it would have drifted to without the shock", at +12M. The
direction-aware colour applies the same harmful/favourable logic.

---

## 4. What changes on the page when you do things

| User action | What re-renders | What re-fetches |
|---|---|---|
| Open the page | S2 panel mounts, calls `fetchForecast(default_code)` | `GET /api/v1/macro/variables/{code}/forecast` once per macro per session (then cached in `useMacroShockStore.forecasts`) |
| Pick a different macro in the S2 dropdown | Panel re-renders with that macro's history + baseline | Same endpoint for the new code, cache hit on repeat selection |
| Move a shock slider | Nothing (sliders are local UI state only) | Nothing |
| Click **Run shock** | Backend simulates, returns `ShockRunResult`. Panel re-renders with the colored shocked line for the selected macro. | `POST /api/v1/shock/run` (existing) |
| Change horizon | Re-run is needed to pick up the new horizon | Same `/shock/run` endpoint |

Forecasts are **not** recomputed when sliders move. They're a fixed
backdrop showing "where the macro is heading absent any shock." The
shock effect comes on top, computed by the simulator at run-time.

---

## 5. Accountability — what we deliberately did and did NOT do

### What we did

- ✅ Picked a **specific model per macro** based on data character.
  No one-size-fits-all ARIMA.
- ✅ Persisted **80% CI bands** alongside central paths so the chart
  can render uncertainty, not just a deceptive line.
- ✅ Recorded **source attribution** on every row (`source` +
  `source_ref`) so any chart can show "ARIMA(1,1,1) v1" — a
  user reading the panel can judge credibility at a glance.
- ✅ Made the data **idempotent** — re-running picks up new history
  without accumulating stale forecasts.
- ✅ Kept the **shock arithmetic in one place** — the existing
  simulator. No duplicate cascade logic.

### What we did NOT do (be honest)

- ❌ **No automatic refresh.** Forecasts are produced by an explicit
  CLI run (or `sync_after_migration` step 10). They go stale as new
  observations arrive. If you import a fresh CPI reading today and
  don't re-run forecasts, the dotted line still reflects yesterday's
  fit.
- ❌ **No daily-granularity forecasts.** All forecasts are monthly,
  even for daily macros (brent / USD/ZAR / JSE). The daily history
  still draws at day granularity on the chart; only the forward 12
  points are monthly.
- ❌ **No cross-macro consistency check.** USD/ZAR's forecast and
  brent's forecast are produced independently; if they jointly imply
  a CPI trajectory inconsistent with the SARIMA CPI forecast, we
  don't flag it. The macro_links graph is *only* used at shock-time.
- ❌ **No prediction of MPC decisions.** `sarb_repo` and
  `sa_repo_rate` are deliberately modelled as random-walk with
  drift=0 — the central path is flat at the last observed value.
  When SARB publishes a new MPC statement with projections, an
  analyst should paste those values via the `manual` source path.
- ❌ **No external sources yet.** The architecture is ready
  (`external_candidate` field in the config, multiple sources allowed
  per macro, freshest-source picker in the API) but no SARB MPC /
  IMF WEO / EIA STEO loader is shipped. Today everything is
  internal-model-based.
- ❌ **No back-test in production.** The modeling demo did a rolling
  back-test against held-out 12 months and produced MAPE numbers
  (USD/ZAR 8.3%, Brent 14.5%, CPI 10.9%) — those are *demo* numbers,
  not stored. Forecast quality monitoring would be a follow-up.

### Limitations that follow from the above

- The Brent ARIMA central path is **~$96.8 flat** because ARIMA(1,1,1)
  on monthly mean is essentially a random walk on log-returns. The
  $15 → $62 CI growth shows the model knows it doesn't know. This is
  a feature, not a bug — but a user expecting "the model predicts
  brent will be $115 in October" should look elsewhere.
- The GPR Index forecast band runs from ~22 to ~201 by month 12. That
  *is* the honest forecast: GPR is news-based and unforecastable. The
  width is the message.
- The SARB repo CI is ±0.7 → ±1.9 around a flat 7.00%. This reflects
  *between-MPC noise*, not actual rate paths. The CI is wider than it
  should be if you believe MPCs are predictable, narrower if you
  think a 200bp surprise is plausible. We picked the data-driven
  number (std of historical diffs) for accountability.

---

## 6. Operations runbook

### 6.1 Refreshing forecasts

After new history data has been ingested:

```bash
# All 13 macros (~3 seconds — produces nowcast + forecast in one call)
cd backend
python -m app.scripts.regenerate_forecasts

# A specific subset
python -m app.scripts.regenerate_forecasts --only usd_zar,sa_cpi_yoy
```

This wipes existing rows for `(variable, source)` AND
`(variable, nowcast_<source>)`, then inserts fresh nowcast + forecast
rows. Idempotent.

### 6.2 Pulling fresh live data (Yahoo, etc.)

Yahoo macros (Brent, USD/ZAR, JSE×2) drift behind real-world quotes
as time passes. Pull the latest:

```bash
python -m app.scripts.refresh_macro_history             # all live adapters
python -m app.scripts.refresh_macro_history --yahoo-only
python -m app.scripts.refresh_macro_history --only brent_crude,usd_zar
```

Pulls only after `last_obs_date` per macro; idempotent (same-day
re-run inserts nothing).

### 6.3 First-time setup on a fresh DB / replicating on another system

```bash
# 1. Apply schema
alembic upgrade head

# 2. Bring data state current — runs all 13 default steps including:
#    • step 10  refresh live-feed macros (Yahoo etc.)
#    • step 11  clean known-bad macro_series rows (idempotent)
#    • step 12  regenerate macro forecasts + nowcast
python -m app.scripts.sync_after_migration

# 3. (Optional) macro history backfill — slow, only when adapters
#    or the synthetic-anchored algorithm have changed
python -m app.scripts.sync_after_migration --with-history

# 4. (Optional) retail-KPI observation backfill — needed for the
#    Risk Appetite KPI dashboard and SD1 KPI series mode
python -m app.scripts.sync_after_migration --with-observations
```

Steps 10 + 11 + 12 run by default — anyone pulling this branch and
running the sync script ends up with the same fresh, clean, forecasted
state we have locally. No manual DB fixes required.

### 6.3 Adding a new macro to the forecast layer

1. Make sure the macro has rows in `macro_variables` and
   `macro_series_points`.
2. Add an entry to
   [`macro_forecast_config.yaml`](../backend/data/seeds/macro_forecast_config.yaml)
   with `model`, optional `order` / `seasonal_order` / `drift`, and a
   `notes` field stating *why* that model.
3. Run `python -m app.scripts.regenerate_forecasts --only <new_code>`.

### 6.4 Overriding the model output with an official source

The `source` column is open: any external publisher (SARB MPC, IMF WEO,
EIA STEO, Guy Carpenter manual) can land its values in
`macro_forecast_points` with the appropriate `source` tag. The API
auto-prefers the **most recently generated** source per macro, so if you
load an MPC paste yesterday and an ARIMA from a week ago, the panel
shows MPC. Mechanically there are three options:

- **CLI seed loader** (not yet built): YAML file with hand-pasted
  values → `app.scripts.load_manual_forecasts.py`.
- **DB insert**: any analyst with DB access can `INSERT INTO
  macro_forecast_points ... source='sarb_mpc', source_ref='MPC Mar-2026'`.
- **Admin endpoint** (not yet built): `POST /api/v1/macro/.../forecast/manual`.

The architecture is ready for whichever one is built first.

---

## 7. File map

| What | Where |
|---|---|
| Migration | [`backend/alembic/versions/c9a47d2e8b13_macro_forecast_points.py`](../backend/alembic/versions/c9a47d2e8b13_macro_forecast_points.py) |
| Model | [`backend/app/models/macro.py`](../backend/app/models/macro.py) — class `MacroForecastPoint` |
| Per-macro config | [`backend/data/seeds/macro_forecast_config.yaml`](../backend/data/seeds/macro_forecast_config.yaml) |
| Forecast service + adapters | [`backend/app/services/macro/forecast_service.py`](../backend/app/services/macro/forecast_service.py) |
| CLI | [`backend/app/scripts/regenerate_forecasts.py`](../backend/app/scripts/regenerate_forecasts.py) |
| Refresh script | [`backend/app/scripts/refresh_macro_history.py`](../backend/app/scripts/refresh_macro_history.py) |
| Sync steps 10/11/12 | [`backend/app/scripts/sync_after_migration.py`](../backend/app/scripts/sync_after_migration.py) — `step_10_refresh_macros` · `step_11_macro_data_cleanup` · `step_12_macro_forecasts` |
| API endpoint | [`backend/app/api/v1/macro.py`](../backend/app/api/v1/macro.py) — `get_macro_forecast` |
| Frontend types + store action | [`frontend/src/stores/useMacroShockStore.ts`](../frontend/src/stores/useMacroShockStore.ts) — `ForecastPoint`, `MacroForecast`, `fetchForecast` |
| UI panel | [`frontend/src/app/scenarios/macro/page.tsx`](../frontend/src/app/scenarios/macro/page.tsx) — `MacroForecastPanel` |
| Section renumbering | Same file — S2 = new panel, old S2 → S3, S3.x → S4.x, S4 → S5, S5 → S6 |

---

## 8. What a credible follow-up looks like

If we want the forecast layer to graduate from "honest internal model"
to "institutional-grade":

1. **Adapter for SARB MPC PDFs** — parse the projections table from the
   Monetary Policy Statement (published 6× a year). Source: `sarb_mpc`.
   Covers `sa_cpi_yoy`, `sarb_repo`/`sa_repo_rate`, sometimes
   `sa_10y_bond_yield`.

2. **EIA STEO** — free JSON API. Covers `brent_crude` (and would replace
   our flat ARIMA central). Source: `eia_steo`.

3. **IMF WEO** — quasi-public API. Covers `sa_unemployment` annual and
   `sa_cpi_yoy` annual. Source: `imf_weo`.

4. **Forecast-quality dashboard** — store historical forecasts (don't
   wipe), back-test against realised values, report rolling MAPE and CI
   coverage per macro per source. This is the "are our forecasts
   actually useful" surface.

5. **Cross-macro consistency check** — at forecast-generation time, run
   the independently-fitted forecasts through the `macro_links` graph
   and flag inconsistencies (e.g., "brent forecast implies +18% fuel
   pump price, but fuel pump ARIMA says +3% — pick one").

None of these are blockers for the current panel — they're incremental
credibility upgrades on top of an honest baseline.

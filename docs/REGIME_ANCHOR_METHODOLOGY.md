# Severity-Regime Conditioned MEV Anchors

A methodology for anchoring the macro shock simulator's period-0 starting point on the current news-severity environment, rather than on the most recent observed MEV value.

## The 4-Step Methodology

| Step | What | Where it lives |
|---|---|---|
| 1 | Pull every risk item's severity score into a single column. | `risk_items.severity` (integer 1-10, set by `agents/tools/severity_scorer.py`). Exported to `exports/news_severity_all.csv`. |
| 2 | Bin those scores into quintiles 1-5 (5 = highest stress). | Rank-based quintile via `pd.qcut` to handle ties on the discrete 1-10 scale. Column `severity_quintile` in the same CSV. |
| 3 | For every MEV, resample to monthly (linear-interp if natively quarterly) and bin into quintiles 1-5. | `app/services/macro/severity_regime.py::_load_mev_monthly` + `pd.qcut`. Exported to `exports/mev_monthly_quintiles.csv`. |
| 4 | For each MEV, take the simple average of values where `mev_quintile == current_severity_quintile`. That average is the regime-anchored period-0 baseline. | `severity_regime.py::get_anchored_baseline`. Exported to `exports/step4_regime_anchors.csv`. |

**Current severity quintile** is the trailing-30-day mean severity placed into the quintile cut-points fitted over the monthly-mean severity history.

## Live API

| Endpoint | Returns |
|---|---|
| `GET /api/v1/macro/regime` | Current bin, trailing severity, cut-points |
| `GET /api/v1/macro/regime/anchors` | Per-MEV anchored value + delta from latest |
| `POST /api/v1/shock/run` with `apply_regime_anchor: true` | Runs the simulator with regime-anchored deltas auto-injected as period-0 pre-shocks |

User-specified shocks always win on conflict.

## Validation Files

- `exports/news_severity_all.csv` — Steps 1 + 2 (one row per news item, with raw severity and quintile bin)
- `exports/mev_monthly_quintiles.csv` — Step 3 (one row per (month, MEV), with value and quintile bin)
- `exports/step4_regime_anchors.csv` — Step 4 (one row per (MEV, bin) with anchored simple average; the row where `is_active_anchor=true` is the current simulation start)
- `exports/regime_methodology_validation.zip` — all three bundled

A reviewer can re-derive Step 4 from Steps 1-3 with:

```python
import pandas as pd
mev = pd.read_csv("mev_monthly_quintiles.csv")
expected = mev.groupby(["mev_code","mev_quintile"])["value"].mean().round(6)
# Should match step4.anchor_value exactly.
```

---

## Open Architectural Question — Anchor vs Macro→Macro Cascade

**The proposal:** apply the same news-severity anchoring logic directly to local SA MEVs (CPI, repo rate, unemployment, etc.). If that works, the global → SA macro elasticity cascade becomes redundant and we can simplify the architecture.

**Why it sounds appealing**

- One uniform mechanism for both global and local MEVs.
- Avoids cases where the global→local regression is poorly fitted. (`seed_phase5_history` currently reports `{'fitted': 0, 'skipped': 3}` for the Global→SA macro transmission — the cascade is running on **curated** elasticities only, not empirical ones. That's a real weakness.)
- More flexibility for local MEVs to move independently of global drivers.

**Why the cascade doesn't disappear**

The two mechanisms answer different questions:

| | Regime anchor | Macro→macro cascade |
|---|---|---|
| When it fires | Period 0 (sets starting point) | Periods 1..N (propagates user shocks) |
| Answers | "Given today's news, where should the simulation start?" | "If Brent drops 20% in month 2, what does CPI look like in month 5?" |
| Inputs | News severity quintile + MEV history | Driver MEV's delta + elasticity + lag |
| Output | Static initial values | Time-evolving propagation |
| Causality | Correlational (regime is a proxy) | Structural (explicit transmission channel) |

If we anchor local MEVs directly to the news regime and drop the cascade, a user shock like "USD/ZAR +30%" no longer translates into a downstream CPI effect. The "what-if" capability of the simulator disappears. So they are **complementary, not substitutes** — the regime anchor positions you in the right initial state; the cascade then propagates user-specified shocks on top.

**Two cleaner directions**

1. **Anchor + cascade (additive)** — keep both. Regime sets starting point, cascade propagates user shocks. This is what `apply_regime_anchor: true` already does. The cascade is the propagation engine; it isn't redundant.
2. **Selective replacement** — drop the cascade only for low-quality edges. Per `macro_link`, check `fit_r2`: if it's null or below a threshold (e.g., 0.3), fall back to regime anchoring for that edge instead of trusting the curated elasticity. Means the cascade DAG becomes selective rather than fully connected.

Option 2 is the one to pursue if we want to act on the intuition. It uses regime anchoring exactly where the cascade is least defensible, and keeps structural causality where the data supports it.

**Next step:** audit which `macro_links` rows have null or low `fit_r2` to size the "weak cascade" surface and decide whether option 2 is worth the work.

---

## Calibration Notes

- **Severity scale**: 1-10 integer, set by `agents/tools/severity_scorer.py`. Synthetic seeder (`seed_synthetic_risk_history.py`) emits 1-10 via a regime-shifted Gaussian (mean = 5 + 2.5·regime, σ = 1.8).
- **Severity quintile method**: rank-based (`pd.qcut(rank='first')`) to evenly split ties on the discrete integer scale.
- **MEV quintile method (CSV export)**: rank-based, same reason.
- **MEV quintile method (live API)**: value cut-points via `np.digitize`. Both are statistically valid; they can differ by 1-2 observations on bin boundaries. If single-source-of-truth matters, unify on one.
- **Current bin**: trailing-30-day mean severity is the default "now" signal. Alternatives considered (latest single signal; count of high-severity items) were rejected for being too noisy.
- **Quarterly MEVs** (`sa_unemployment`, `global_reins_index`): linearly interpolated to monthly. The `cadence_native` column in the CSV records the source cadence; values themselves are monthly. See the section below for the full handling.

---

## Quarterly MEVs — Why and How

Two MEVs (`sa_unemployment`, `global_reins_index`) are stored quarterly in the DB but appear monthly in the export and to the live API.

**What's happening**

- DB stores their raw observations as quarterly because that's how StatsSA / Guy Carpenter publish them.
- The export script does `s.resample("MS").mean().interpolate(method="linear")` — so between two quarterly anchor points (e.g. March = 32.1% unemployment, June = 32.4%), April and May get a straight-line interpolation (32.2%, 32.3%).
- The same logic runs inside `severity_regime.py::_load_mev_monthly`, so the live API treats them as monthly too.

**Why keep them at all instead of upgrading?**

They're quarterly because the publisher doesn't release them more often — StatsSA's QLFS (unemployment) and Guy Carpenter's RoL index are quarterly products. The only honest options are:

1. **Linear interpolation** (what we do) — defensible, common in MEV libraries.
2. **Higher-frequency proxy** — e.g. SARB monthly employment data instead of QLFS, or a monthly reinsurance pricing proxy. Requires sourcing + adapter work.
3. **Make the simulator step in quarters** — invasive and breaks the rest of the monthly pipeline.

If interpolation isn't acceptable for a specific use case, option 2 is the path to investigate (per-MEV, depending on which proxy is available). Otherwise the current approach is the standard one.

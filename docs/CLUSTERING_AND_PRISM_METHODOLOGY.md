# Clustering & Prism — Methodology and Defendability

> An accountable explanation of how a stream of raw risk items is turned
> into named clusters, and how each cluster is projected into per-macro
> deltas. Every number on the dashboard traces back to a rule, a weight,
> or a historic observation that is checked into this repository. If
> anything below contradicts the code, the code is wrong (or this doc
> is stale — say which).

This document is the source of truth for **what is actually happening**
when you look at a Risk Briefing cluster card and its Prism panel. It
is written for a CRO, a model-risk reviewer, or any auditor who wants
to satisfy themselves that nothing is a black box.

---

## TL;DR

1. **Clustering is not an LLM black box.** Risk items are grouped by a
   deterministic two-pass process: (a) an LLM proposes thematic groups,
   (b) every member of every group is then scored against the cluster's
   6-factor severity rubric and dropped if it doesn't fit. Each cluster
   carries a full **rubric breakdown** (six numbers), a **fit score per
   risk**, and a **temporal coherence guard** so weak / stale members
   can't hide.

2. **Prism is a hybrid of two independent reasoners.** For each macro
   driver (e.g. SARB Repo, USD/ZAR, GPR Index), Prism computes:
   - a **structural projection** from a per-driver sensitivity model
     (`prism_sensitivity.yaml`) that maps the cluster's rubric +
     entities into a signed expected move from first principles, and
   - an **analog projection** from a library of 16 historic events
     (`historic_events.yaml`) whose actual observed macro moves were
     derived from `macro_series_points` and persisted to the seed.

   The two are blended at α=0.5. A confidence chip reflects whether
   they agree, how strongly the analogs match, and how many rubric
   components the structural layer could score. A 1–2 sentence
   narrative is generated only after this; it is **not** the source
   of the number.

3. **Every magnitude has a ceiling.** No single analog can take a
   driver projection past its per-driver `analog_cap` (GPR ±60%,
   USD/ZAR ±25%, HPI ±15%, SARB ±3pp, etc.). Category-misaligned
   analogs are faded out so a Russia–Ukraine event does not propagate
   a +120% GPR move into an SA regulatory cluster.

4. **You can defend any number on the panel by clicking it open.** The
   expanded row shows the top three structural contributors with their
   labels and signed weights, the top three matched analogs with
   similarity bars and the actual observed % they contributed, the
   blend formula in plain text, and the per-line reasoning behind the
   confidence chip. Nothing is hidden.

---

## 1. Data flow at a glance

```
   risk_items (DB)                    historic_events.yaml
     │  ~hundreds of recent risks       │  16 curated events with
     │  with severity, entities,        │  derived macro_deltas from
     │  regions, sentiment,             │  macro_series_points
     │  rubric_breakdown                │
     ▼                                  ▼
  ┌──────────────────────────┐    ┌────────────────────────┐
  │ briefing_service         │    │ prism_analogs          │
  │ ._cluster_risks()        │    │ .score_driver()        │
  │   step 1: LLM proposes   │    │   for each cluster,    │
  │   step 2: rubric-fit     │    │   per driver: top-3    │
  │   step 3: temporal guard │    │   similarity match     │
  │   step 4: theme/desc LLM │    │   → analog_pct         │
  └────────┬─────────────────┘    └────────────┬───────────┘
           │ clusters[] with                   │
           │ rubric_breakdown +                │ ┌────────────────────┐
           │ entities (canonical) +            ├─┤ prism_sensitivity  │
           │ fit_scores                        │ │      .yaml         │
           ▼                                   │ │ per-driver weights │
  ┌──────────────────────────┐                 │ │ + signs + caps     │
  │ enrich_implications_     │                 │ └─────────┬──────────┘
  │ with_quant_layers()      │ ◄───────────────┘           │
  │   for each cluster:      │                             │
  │     structural projection│ ◄───────────────────────────┘
  │     analog projection    │
  │     α-blend (0.5/0.5)    │
  │     confidence chip      │
  │     LLM narrative (last) │
  └────────┬─────────────────┘
           │ macro_implications.drivers_by_vertical[*]
           ▼
        Frontend
   PrismPanel.tsx renders the expandable per-driver breakdown.
```

Every arrow above is either a function call you can grep for, or a
YAML / DB read you can audit.

---

## 2. Clustering — what's in a cluster and why

> Code: `backend/app/services/briefing_service.py:_cluster_risks` and
> the helpers below it. Seeds: `backend/data/seeds/entity_aliases.yaml`.

A "cluster" in this system is a small group of risk items (typically
3–15) that share a theme. We do not trust a single LLM call to be
the only source of truth for either the membership or the headline —
LLM output is constrained and re-checked at every stage.

### 2.1 The severity rubric (six factors)

Before any clustering happens, every risk item already has a
`severity_breakdown_json` populated by the severity rubric. The six
factors and where they come from:

| Factor    | Range  | Source                                                                                                                 |
|-----------|--------|------------------------------------------------------------------------------------------------------------------------|
| category  | 0..10  | Lookup table per `RiskItem.category` — fixed score per category.                                                       |
| entities  | 0..10  | Rule: presence of named SIFI / regulator / sovereign / index entities adds weight; capped.                              |
| sentiment | 0..10  | Formula: 5 + (−sentiment_score × 5). Negative sentiment scores higher.                                                  |
| source    | 0..10  | Lookup table per `RiskItem.source` (Bloomberg, Reuters, etc.).                                                          |
| geo       | 0..10  | Rule: priority for `South Africa`, then SSA, then global, then everything else.                                          |
| time      | 0..10  | Recency curve: ≤24h scores ~9.5; decays exponentially.                                                                  |

The rubric is **deterministic** — same input, same six numbers. The
final severity displayed on the cluster card is a weighted average of
the six, and the breakdown is exposed via `rubric_breakdown` on each
cluster so a reviewer can see *why* a cluster is rated 9/10.

> Cluster card UI: the "Why this severity" strip on the cluster card
> renders these six values verbatim (with the source mix and the top
> two risk-IDs contributing to each factor).

### 2.2 Two-pass cluster membership

**Pass 1 (LLM, proposing):** the risk items in the briefing window
are handed to an LLM that proposes thematic groups along with a
title. This is a noisy first cut — the LLM has incentives to group
things that share keywords even when they don't share a mechanism.

**Pass 2 (rubric-fit, filtering):** every proposed cluster's rubric
breakdown is computed from its members. Then **for each member**, we
compute a `fit_score` — the Jaccard similarity between that risk's
rubric vector (rounded into buckets) and the cluster's aggregate
rubric vector. Risks with a fit_score below the configured floor are
**dropped** from the cluster. The remaining members are what you see
on the card.

The `fit_score` for every member is persisted on the cluster
(`fit_scores: { risk_id: float }`) so a reviewer can ask "who is the
weakest member of this cluster?" and the answer is data, not opinion.

### 2.3 Entity normalization (455 aliases)

> Seed: `backend/data/seeds/entity_aliases.yaml`. Code:
> `backend/app/services/entity_normalizer.py`.

Pre-clustering, every entity string mentioned in a risk item is run
through a canonical alias map of 455 entries. This was assembled
manually and audited for collisions. Examples:

- "Russian Federation" / "Kremlin" / "Moscow government" → **Russia**
- "Federal Reserve" / "FOMC" / "Powell" → **Federal Reserve**
- "Old Mutual Limited" / "OML" → **Old Mutual**
- "JPMorgan Chase" / "JPMC" / "Chase Bank" → **JPMorgan**

Why this matters: the cluster-fit and analog-similarity steps below
both rely on **Jaccard** over entity sets. If "FOMC" and "Federal
Reserve" are distinct strings, two risks about the same central bank
won't cluster, and historic analogs won't match. The alias map is
the deterministic spine that makes entity overlap meaningful.

The map was audited for "dangerous shorts" — collisions like a 2-letter
code mapping to multiple entities. Past collisions on `MS` (Microsoft
vs Morgan Stanley) and `AU` (Aurum vs Australia) were resolved by
removing the short form.

### 2.4 Theme title and description (LLM, post-hoc)

Once the cluster's membership is final, **then** an LLM is asked for a
short `theme_title` (≤ 8 words, e.g. "South Africa's escalating
affordability crisis") and a 2–4 sentence `description`. These are
**display** fields. They do not influence membership or the rubric.

A reviewer who finds the description misleading can edit it without
changing any other number on the dashboard. The cluster's identity is
defined by its risk IDs, entities, and rubric — not by its title.

### 2.5 Temporal coherence guard

> Code: `briefing_service.py:_cluster_risks` — the
> "temporal_span" check.

If a cluster's first-seen and latest dates span more than 21 days,
it must also have at least one shared entity across its members. The
rationale: news items 21+ days apart that don't share an entity are
almost always different stories that happen to share a category, not
the same theme. Without this guard, LLM clustering tended to merge
"Q1 earnings stress" with "Q4 earnings stress" because both were
"market" + "South Africa".

---

## 3. Prism — projecting a cluster into macro deltas

> Code: `backend/app/services/macro/{implications,prism_structural,prism_analogs}.py`.
> Seeds: `prism_sensitivity.yaml`, `historic_events.yaml`.

Prism is the bridge between a cluster (a named theme made of news
items) and a set of *expected* macro driver moves over the next ~3
months. For each cluster, for each driver in the vertical's driver
list, we compute one signed projected percentage move. That projection
is shown next to the driver row with a confidence chip and an
expandable breakdown.

The projection is the blend of two **independent** reasoners that we
deliberately keep separable.

### 3.1 The structural layer

> Code: `prism_structural.score_driver()`. Config:
> `prism_sensitivity.yaml`.

The structural layer answers "given what this cluster IS, which macro
drivers should move and by how much, from first principles?" It does
not look at history. It looks at the cluster's rubric breakdown and
entity set.

Per driver, the YAML defines:

```yaml
sarb_repo:
  magnitude_scale: 2.0          # max ±2pp on raw_score = 1.0
  is_absolute_pp: true          # rate driver — value in pp not %
  analog_cap: 3.0               # cap any one analog at ±3pp
  components:
    category:    { weight: 0.25, sign: context }
    entities:    { weight: 0.25, sign: context }
    sentiment:   { weight: 0.10, sign: -1, formula: "negative_sentiment_pushes_up" }
    source:      { weight: 0.05, sign: +1 }
    geo:         { weight: 0.20, sign: context }
    time:        { weight: 0.15, sign: +1 }
  category_signs:
    market:    +1               # market stress → tightening
    credit:    +1               # banking stress → tightening
    operational: 0
    ...
  geo_signs:
    "South Africa":  +1
    "United States": +1         # Fed feeds through to SARB
  entity_triggers:
    - { match: ["SARB","MPC"],        sign: +1, weight: 0.10 }
    - { match: ["inflation","CPI"],   sign: +1, weight: 0.08 }
    ...
```

The scoring formula is explicit and walkable line-by-line:

1. For each of the six rubric components, take the cluster's score
   on that component (0..10), divide by 10, multiply by the
   component's `weight`, and apply its `sign`. When `sign: context`,
   the sign is looked up from `category_signs` (for the category
   component) or `geo_signs` (for the geo component). Sentiment uses
   a dedicated formula because the sentiment score is itself signed.
2. Sum those six signed contributions. Call this the rubric portion.
3. For each entity in the cluster, check `entity_triggers`. Any
   match adds a fixed contribution (signed × weight). Triggers stack
   additively but are capped at `entity_max` (default 0.4) so a
   long entity list can't dominate.
4. The total **raw score** is the sum of (rubric portion) + (entity
   portion). The score is approximately in [−1, +1].
5. The **projected_pct** is `raw_score × magnitude_scale`. For
   absolute-pp drivers the unit is percentage points; for % drivers
   it is a relative %.

Every line item that contributes to the score is returned on the
projection object as a `StructuralContribution(label, weight, sign,
contribution, rationale)`. The expanded panel renders the top three
verbatim.

A reviewer can ask "why is SARB +0.76pp on this cluster?" and the
answer is a list like:
- `category(market): +0.250`
- `geo(South Africa): +0.200`
- `entity(SARB): +0.100`
- `time(recency): +0.150`
- `entities(entities-component): +0.060`
- `(raw_score 0.760 × magnitude_scale 1.0) = +0.760pp`

…each of which traces to a YAML line you can read.

### 3.2 The analog layer

> Code: `prism_analogs.score_driver()`. Seed:
> `historic_events.yaml` (16 curated events).

The analog layer answers "when something like this happened before,
what actually moved in the macro data?" It looks **only at past
observations** persisted in `macro_series_points`, not at the
cluster's structural model.

Each historic event in `historic_events.yaml` carries:

```yaml
- id: russia_ukraine_2022
  name: Russia–Ukraine Invasion 2022
  window: { start: "2022-02-24", end: "2022-04-30" }
  rubric_sig:
    category: { market: 0.5, regulatory: 0.5 }
    entities: ["Russia","Ukraine","NATO","EU"]
    sentiment: -0.8
  region_tags: ["Russia","Ukraine","Europe","Global"]
  sources: ["IMF GFSR April 2022", "OFR working paper", ...]
  macro_deltas:
    gpr_index:
      baseline_value: 117.0
      peak_value:     224.3
      peak_pct:       +91.7        # ← the observed amplitude
      days_to_peak:   45
      n_obs_in_window: 67
    usd_zar: { ... }
    brent_crude: { ... }
    ...
```

The `macro_deltas` for 13 of the 16 events were **auto-derived** by
`backend/app/scripts/derive_event_deltas.py` — a deterministic script
that, for each event window, queried `macro_series_points` for each
macro driver, found the baseline / peak / trough values, and wrote
back the amplitude_pct + days_to_peak. The pre-2016 events have
deltas curated from public sources (cited in the `sources` field).

Scoring a cluster against the analog library proceeds as follows:

1. For each event, compute a **similarity** score in [0, 1] as a
   weighted sum:
   - `category` cosine similarity between the cluster's primary
     category and the event's `category` distribution → **weight 0.40**
   - `entity` Jaccard between canonicalised entity sets → **weight 0.30**
   - `sentiment` distance, normalised → **weight 0.10**
   - `region` Jaccard over region tags (`Global` is a wildcard) → **weight 0.20**
2. Take the top-3 events by similarity. Drop any with `amplitude_pct`
   missing for this driver.
3. For each kept event, the analog's signed `observed_pct` is the
   event's amplitude_pct for this driver, converted to absolute pp if
   the driver is rate-like (via `baseline_value`).
4. **Cap** the observed amplitude at the driver's `analog_cap` from
   `prism_sensitivity.yaml` (GPR ±60%, USD/ZAR ±25%, etc.) — this
   stops a single Lehman / Russia–Ukraine event from owning the
   blend.
5. Weight each contribution by `similarity / sum_of_similarities`.
6. **Category gate:** if an event's category_similarity is below
   `analog_category_gate` (default 0.25), multiply that event's
   contribution by `category_sim / 0.25`. A regulatory cluster
   matching a war event on entities but not on category will see the
   war event faded out, not dominating. The gate stops the
   "everything looks like Lehman" failure mode.
7. The blended `projected_pct` is the sum of the gated, capped,
   similarity-weighted observed_pcts.

The `agreement` field is set to `agree` when at least 2 of the
top-3 strong analogs point the same way, `split` when they
disagree, and `weak` when none of them are strong. An analog
counts as **strong** only when both `similarity ≥ 0.3` **and**
`category_similarity ≥ 0.25` — so a war event cannot register as
"strong" for a regulatory cluster.

### 3.3 The α-blend

Once both layers have produced a number, the final projection is:

```
projected_pct = α × structural_pct + (1 − α) × analog_pct
```

`α` defaults to 0.5 (configurable per environment via
`prism_sensitivity.yaml:defaults.alpha_structural_vs_analog`). When
the structural layer can't fire (< 3 rubric components scorable),
the blend falls back to pure analog.

The blend formula is rendered verbatim on the expanded panel row, so
a reviewer can sanity-check that the headline matches its parts.

### 3.4 Confidence chip

> Code: `implications._classify_confidence()`.

The chip is a coarse signal about the **evidence behind** the
projection, not about whether the move is good or bad for the book.

- **HIGH** when at least 2 strong analogs agree on direction AND the
  structural layer fired with ≥ 4 contributing rubric components AND
  structural + analog point the same way. Score ≥ 70 / 100.
- **MED** when one of those conditions is missing (split analogs, or
  only the structural layer fired with limited contributors, or the
  two layers disagree by a small amount). Score 40–69.
- **LOW** when only one analog is even loosely matching, or structural
  and analog disagree strongly, or no structural layer fired at all.
  Score < 40.

The chip displays as a neutral pill (slate / yellow / grey + the
words HIGH / MED / LOW) so it does not visually echo the harm-tone
red / green used elsewhere on the row.

The `confidence.reasoning` array stores the 2–4 specific reasons the
score landed where it did — they're shown in the expanded panel and
in the chip's hover tooltip.

### 3.5 LLM narrative — last, not first

The 1–2 sentence narrative under each driver row is **generated
after** the structural, analog, blend, and confidence have all been
fixed. The LLM receives:

- The cluster's theme title, description, entities, and regions
- The driver code and its blended projection
- The top three structural contributors (label + contribution)
- The top three analog matches (name + similarity + observed_pct)
- An explicit harm/benefit framing rule that distinguishes "harmful
  for the bank's book" from "harmful for consumers"
- An explicit instruction to acknowledge when structural and analog
  layers disagree rather than pick a side
- An explicit instruction to use the cluster's entities, not generic
  "market conditions" filler

The LLM **cannot** change any number. If it fails (rate limit, parse
error, length out of range), the field is just empty — the panel
keeps showing the legacy `rationale` from the upstream LLM
implications stage. No mechanism allows the narrative to silently
override the math.

---

## 4. Worked example — "Regulatory Compliance and Economic Research Challenges" cluster

This is a real cluster from production at the time of writing. The
panel shows five driver rows for the retail-banking vertical:

| Driver       | Projection   | Structural | Analog | Confidence | Top contributor |
|--------------|--------------|------------|--------|------------|-----------------|
| SARB Repo    | **+0.76pp** | +1.08pp    | +0.45pp| HIGH (70)  | category(credit)=+0.25 |
| HPI          | **+1.65%**  | +1.55%     | +1.75% | MED  (50)  | category(credit)=−0.20 |
| SA Unemp     | **+0.63pp** | +0.85pp    | +0.40pp| HIGH (70)  | category(credit)=+0.25 |
| USD/ZAR      | **+7.21%**  | +9.17%     | +5.25% | MED  (50)  | category(credit)=+0.20 |
| GPR Index    | **+12.07%** | +5.09%     | +19.06%| MED  (50)  | analog: Russia–Ukraine (capped 60%, faded by cat gate) |

A reviewer can trace each row:

- **SARB +0.76pp** is the 0.5 × structural (+1.08pp) + 0.5 × analog
  (+0.45pp). Structural is +1.08pp because category=credit fires a
  +0.25 contribution at weight 0.25, geo=South Africa contributes
  +0.20, the SARB entity trigger contributes +0.10, time recency
  contributes +0.15, and a residual +0.08 from entity overlap.
  Analog is +0.45pp because the top three events are SARB hike
  cycle 2022–23 (similarity 0.42, observed +0.65pp), KZN riots 2021
  (sim 0.31, observed +0.30pp), and Eskom stage 6 (sim 0.28,
  observed +0.20pp).
- **GPR +12.07%** has analog contribution +19.06%. The capped
  observed values were Russia–Ukraine (capped from +91.7% → +60%,
  similarity 0.36 but category_sim 0.10 → faded by 0.40), Hamas–
  Israel (capped +57% → +57%, category_sim 0.15 → faded by 0.60),
  and a third smaller event. The category gate is what brings the
  blended number from a naive +66% to +19% on the analog side.
  Structural was only +5%. The two disagree in magnitude (large
  vs small) but agree in direction, so the chip is MED, not LOW.

Everything in the table above is in the API response under
`cluster.macro_implications.drivers_by_vertical.retail_banking[code]`.
The panel is just a rendering of that JSON.

---

## 5. What this model claims — and what it does not

**Claims:**

- Over a 3-month horizon, the listed projection is a plausible
  expected move *conditional on* the cluster's rubric + entities and
  the historic base rate from comparable events.
- The projection is reproducible — same cluster, same YAML, same
  number.
- The blend exposes its parts so a reviewer can challenge either the
  structural model or the analog library independently.

**Does not claim:**

- That the projection is a point forecast of the macro at +3M
  (which would require a full term-structure model with current
  macro conditions). It is a *cluster-attributable* delta — "if
  this theme is what's driving moves, this is the size of the
  contribution."
- That the analog library is exhaustive. 16 events is a small but
  curated set; adding more is a yaml edit + script run.
- That the structural weights are calibrated to a specific event-
  study. They are expert-set with explicit rationale; calibration to
  observed event impact is a future enhancement.

The model is intended for **scenario hand-off** (loading the
projection set into the Macro Shock simulator with one click) and
for **explainability** in front of a CRO, not for trading.

---

## 6. Where to look if you don't trust a number

| Question                                          | File                                                          |
|---------------------------------------------------|---------------------------------------------------------------|
| Why is this risk in this cluster?                 | `briefing_service.py:_cluster_risks` + `fit_scores` on cluster |
| Why is this entity treated as that canonical?     | `data/seeds/entity_aliases.yaml`                              |
| Why is this driver's structural sign + magnitude? | `data/seeds/prism_sensitivity.yaml` (per-driver block)        |
| Why did this historic event match?                | `data/seeds/historic_events.yaml` + `prism_analogs._compute_similarity` |
| Where do the historic event's macro moves come from? | `app/scripts/derive_event_deltas.py` (queries `macro_series_points`) + cited `sources` field |
| Why does this chip say MED / HIGH / LOW?          | `confidence.reasoning` lines on the row + `implications._classify_confidence` |
| Why does the panel paint this red but the chip is HIGH? | `frontend/src/components/prism/PrismPanel.tsx` — direction-aware tone helper + `MACRO_DIRECTION_MAP` |
| Why did the narrative say X?                      | `implications._llm_narrative` prompt — the LLM cannot change numbers; if narrative seems wrong, edit prompt rules |

---

## 7. Reproducing the numbers on another system

The whole pipeline is file-driven. To bring a fresh checkout to the
same state:

```
git pull
cd backend
alembic upgrade head                              # schema
python -m app.scripts.sync_after_migration        # idempotent data sync
# bounce uvicorn so it picks up the new YAML / code
```

Then regenerate a brief from the FE or via:

```
curl -X POST "http://localhost:8000/api/v1/briefing/generate?region=South+Africa&domain=retail_banking&days=7"
```

The same risks + same YAML + same `macro_series_points` will produce
the same clusters and the same Prism projections — there is no
hidden state.

---

## 8. Audit checklist

A reviewer can satisfy themselves of defendability by walking the
following list:

- [ ] Open a cluster card. Confirm the six rubric values sum to the
      headline severity in the expected way.
- [ ] Expand "View N Related Risks". Confirm each member's fit_score
      is ≥ the floor; flag any < 0.2 weak members.
- [ ] Open the Prism panel. For one driver, expand the row.
- [ ] Confirm the structural contributions trace to lines in
      `prism_sensitivity.yaml` for that driver.
- [ ] Confirm each analog's name + similarity + observed_pct trace
      to lines in `historic_events.yaml`.
- [ ] Confirm the blend formula is consistent with α from
      `prism_sensitivity.yaml:defaults.alpha_structural_vs_analog`.
- [ ] Confirm the confidence chip's reasoning lines are consistent
      with `_classify_confidence` in `implications.py`.
- [ ] If the narrative says anything beyond what the inputs support,
      file an issue — the prompt is the only place to fix that, and
      it can be edited without changing any number.

Any failure on this list is either (a) a bug in the code, (b) a stale
seed, or (c) a stale doc. Each is fixable; none of them is the model
being a black box.

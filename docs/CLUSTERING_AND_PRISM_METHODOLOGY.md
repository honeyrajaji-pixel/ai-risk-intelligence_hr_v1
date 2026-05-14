# Clustering & Prism — Methodology and Defendability

> An accountable explanation of how a stream of raw risk items becomes
> named clusters, and how each cluster is projected into per-macro
> deltas. Every number on the dashboard traces back to a rule, a
> weight, a historic observation, or an analyst-recorded view that is
> checked into this repository. If anything below contradicts the
> code, the code is wrong (or this doc is stale — say which).

This document is the source of truth for **what is actually happening**
when you look at a Risk Briefing cluster card and its Prism panel. It
is written for a CRO, a model-risk reviewer, or any auditor who wants
to satisfy themselves that nothing is a black box.

---

## TL;DR

1. **Clustering is not an LLM black box.** Risk items are grouped by a
   deterministic two-pass process: (a) an LLM proposes thematic groups,
   (b) every member is then scored against the cluster's **seven-factor**
   severity rubric and dropped if it doesn't fit. Each cluster carries
   a full **rubric breakdown** (seven numbers), a **fit score per
   risk**, and a **temporal coherence guard** so weak / stale members
   can't hide.

2. **Prism is a hybrid of three independent reasoners.** For each
   macro driver (e.g. SARB Repo, USD/ZAR, GPR Index), Prism computes:
   - a **structural projection** from a per-driver sensitivity model
     (`prism_sensitivity.yaml`) that maps the cluster's rubric +
     entities into a signed expected move from first principles,
   - an **analog projection** from a library of 16 historic events
     (`historic_events.yaml`) whose actual observed macro moves were
     derived from `macro_series_points` and persisted to the seed, and
   - a **human-view projection** from an analyst-maintained YAML
     (`human_views.yaml`) carrying direction, magnitude, conviction,
     and rationale per driver.

3. **The three are blended by an agreement bucket (1–5).** The bucket
   reflects whether the layers agree on direction and magnitude. Each
   bucket carries its own `(w_S, w_A, w_H)` tuple. Bucket 1 (three
   different directions) **suppresses the auto-score** and shows a
   REVIEW badge — sending the row to a human reviewer is more honest
   than forcing a number nothing supports.

4. **Every magnitude has a ceiling.** No single analog can take a
   driver projection past its per-driver `analog_cap` (GPR ±60%,
   USD/ZAR ±25%, HPI ±15%, SARB ±3pp, etc.). Category-misaligned
   analogs are faded out so a Russia–Ukraine event does not propagate
   a +120% GPR move into an SA regulatory cluster.

5. **You can defend any number on the panel by clicking it open.** The
   expanded row shows the top three structural contributors with
   labels and signed weights, the top three matched analogs with
   similarity bars and observed %, the analyst's human view with the
   `effective_h` arithmetic written out, the **3-way blend formula** in
   plain text, the bucket reasoning, and the per-line reasoning behind
   the confidence chip. Nothing is hidden.

---

## 1. Data flow at a glance

```
   risk_items (DB)              historic_events.yaml         human_views.yaml
     │  hundreds of recent       │  16 curated events with    │  per-driver
     │  risks with severity,     │  derived macro_deltas      │  analyst views
     │  entities, regions,       │  from macro_series_points  │  (direction, mag,
     │  sentiment,               │                            │  conviction, as_of)
     │  rubric_breakdown (7 fac) │                            │
     ▼                           ▼                            ▼
  ┌────────────────────────┐  ┌────────────────────┐  ┌────────────────────┐
  │ briefing_service       │  │ prism_analogs      │  │ human_views.py     │
  │ ._cluster_risks()      │  │ .score_driver()    │  │ .load_human_view() │
  │   1: LLM proposes      │  │   top-3 similarity │  │   staleness rules: │
  │   2: rubric-fit filter │  │   match, caps,     │  │     ≤14d as-is     │
  │   3: temporal guard    │  │   category gate    │  │     15-60d notched │
  │   4: theme/desc LLM    │  │   → analog_pct (A) │  │     >60d absent    │
  └──────────┬─────────────┘  └─────────┬──────────┘  └──────────┬─────────┘
             │                          │                        │
             │  clusters[] with         │                        │
             │  7-factor rubric +       │ ┌─────────────────────┐│
             │  canonical entities +    │ │ prism_sensitivity   ││
             │  fit_scores              ├─┤      .yaml          ││
             ▼                          │ │ per-driver weights  ││
  ┌─────────────────────────┐           │ │ + signs + caps      ││
  │ prism_structural        │ ◄─────────┘ └──────────┬──────────┘│
  │ .score_driver()         │                        │           │
  │   rubric × YAML weights │ ◄──────────────────────┘           │
  │   → structural_pct (S)  │                                    │
  └────────┬────────────────┘                                    │
           │                                                     │
           ▼                                                     │
  ┌─────────────────────────────────────────────────────────────┐│
  │ prism_buckets.compute_bucket(S, A, H, is_absolute_pp)       ││ ◄─┘
  │   → bucket 1..5, weights (w_S, w_A, w_H), chip, flags       │
  └────────┬────────────────────────────────────────────────────┘
           │
           ▼
  ┌─────────────────────────────────────────────────────────────┐
  │ implications.enrich_implications_with_quant_layers()        │
  │   if bucket 1:  projected_pct = None, needs_review = True   │
  │   else:         Final = w_S·S + w_A·A + w_H·H_eff           │
  │                 chip = min(bucket_chip, evidence_chip)      │
  │                 LLM narrative generated (last)              │
  └────────┬────────────────────────────────────────────────────┘
           │
           ▼
        Frontend (PrismPanel.tsx)
   Bucket number + chip + analyst-says line + flag chips +
   expandable 4-pane breakdown (Structural / Analog / Human / Blend).
```

Every arrow above is either a function call you can grep for, or a
YAML / DB read you can audit.

---

## 2. Clustering — what's in a cluster and why

> Code: `backend/app/services/briefing_service.py:_cluster_risks` and
> the helpers below it. Seeds: `backend/data/seeds/entity_aliases.yaml`,
> `backend/data/seeds/severity_phrases.yaml`.

A "cluster" in this system is a small group of risk items (typically
3–15) that share a theme. We do not trust a single LLM call to be
the only source of truth for either the membership or the headline —
LLM output is constrained and re-checked at every stage.

### 2.1 The severity rubric (seven factors)

Before any clustering happens, every risk item already has a
`severity_breakdown_json` populated by the severity rubric. The seven
factors and where they come from:

| Factor              | Range  | Weight | Source                                                                                                            |
|---------------------|--------|-------:|-------------------------------------------------------------------------------------------------------------------|
| category            | 0..10  | 0.18   | Lookup table per `RiskItem.category`, vertical-aware (insurance vs retail_banking).                              |
| entities            | 0..10  | 0.13   | Rule: presence of named SIFI / regulator / sovereign / index entities adds weight; capped.                       |
| sentiment           | 0..10  | 0.17   | Formula: `(1 - sentiment) × 5` where sentiment ∈ [−1, +1]. Negative sentiment scores higher.                      |
| source              | 0..10  | 0.13   | Lookup table per source tier (Bloomberg, Reuters, etc.).                                                          |
| geo                 | 0..10  | 0.13   | Rule: priority for South Africa, then SSA, then global, then everything else.                                     |
| time                | 0..10  | 0.14   | Recency curve: ≤24h scores ~9.5; decays exponentially.                                                            |
| **language_intensity** | 0..10  | 0.12   | **Phrase-list scan of title + summary.** Counts emphatic ("crushing blow") and direct-impact ("will cripple") hits, deduped per risk, tempered curve. **See §2.2 for details.** |
| **sum**             |        | **1.00** |                                                                                                                  |

The rubric is **deterministic** — same input, same seven numbers. The
final severity displayed on the cluster card is a weighted average of
the seven, and the breakdown is exposed via `rubric_breakdown` on each
cluster so a reviewer can see *why* a cluster is rated 9/10.

Rubric version: **`rubric-v2`** (v1 was the six-factor pre-language-
intensity version; old `severity_breakdown_json` rows from v1 are
still readable but will gradually be rescored as risks are reprocessed).

### 2.2 The `language_intensity` factor

> Code: `app/services/severity_rubric.py:score_language_intensity`.
> Seed: `data/seeds/severity_phrases.yaml` (47 phrases + 12 regex
> patterns at the time of writing).

A standalone severity dimension that captures **how loudly the source
text talks about impact**, independent of sentiment polarity. A calm
but factually severe article ("Q3 NPL ratio rose 80 bps") scores low
here; an emphatic article ("will cripple Tier-1 capital and devastate
consumer demand") scores high regardless of whether sentiment is
strongly negative.

The scorer reads `title` + `summary` and looks for hits from two seed
groups:

- **severity_phrases** — exact case-insensitive substring matches
  ("crushing blow", "severely impact", "catastrophic losses", etc.).
- **direct_impact_claims** — regex patterns matching verbs of direct
  material impact ("will cripple", "going to hit", "threatens to
  collapse", etc.).

Hits are **deduplicated within a single risk** so "crushing X, crushing
Y" counts once. The count maps to a score via a deliberately tempered
curve:

| Distinct hits | Score (0–10) |
|---:|:---|
| 0 | 0 |
| 1 | 2 |
| 2 | 4 |
| 3 | 6 |
| 4 | 8 |
| ≥ 5 | 10 |

The whole phrase list is in `severity_phrases.yaml`. It is the entire
knowledge base for the factor — adding or removing a phrase is a
one-line edit.

### 2.3 Two-pass cluster membership

**Pass 1 (LLM, proposing):** the risk items in the briefing window
are handed to an LLM that proposes thematic groups along with a title.
This is a noisy first cut — the LLM has incentives to group things
that share keywords even when they don't share a mechanism.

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

### 2.4 Entity normalization (455 aliases)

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

The map was audited for "dangerous shorts" — collisions like a
2-letter code mapping to multiple entities. Past collisions on `MS`
(Microsoft vs Morgan Stanley) and `AU` (Aurum vs Australia) were
resolved by removing the short form.

### 2.5 Theme title and description (LLM, post-hoc)

Once the cluster's membership is final, **then** an LLM is asked for a
short `theme_title` (≤ 8 words, e.g. "South Africa's escalating
affordability crisis") and a 2–4 sentence `description`. These are
**display** fields. They do not influence membership or the rubric.

A reviewer who finds the description misleading can edit it without
changing any other number on the dashboard. The cluster's identity is
defined by its risk IDs, entities, and rubric — not by its title.

### 2.6 Temporal coherence guard

> Code: `briefing_service.py:_cluster_risks` — the `temporal_span` check.

If a cluster's first-seen and latest dates span more than 21 days,
it must also have at least one shared entity across its members. The
rationale: news items 21+ days apart that don't share an entity are
almost always different stories that happen to share a category, not
the same theme. Without this guard, LLM clustering tended to merge
"Q1 earnings stress" with "Q4 earnings stress" because both were
"market" + "South Africa".

---

## 3. Prism — projecting a cluster into macro deltas

> Code:
> `backend/app/services/macro/{implications,prism_structural,prism_analogs,human_views,prism_buckets}.py`.
> Seeds: `prism_sensitivity.yaml`, `historic_events.yaml`,
> `human_views.yaml`.

Prism is the bridge between a cluster (a named theme made of news
items) and a set of *expected* macro driver moves over the next ~3
months. For each cluster, for each driver in the vertical's driver
list, we compute one signed projected percentage move. That projection
is shown next to the driver row with a bucket-aware confidence chip
and an expandable breakdown.

The projection is the blend of **three independent reasoners** that we
deliberately keep separable. Each layer can be challenged and updated
on its own.

### 3.1 The structural layer (S)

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
    category:           { weight: 0.25, sign: context }
    entities:           { weight: 0.15, sign: context }
    sentiment:          { weight: 0.05, sign: -1, formula: "negative_sentiment_pushes_up" }
    source:             { weight: 0.05, sign: +1 }
    geo:                { weight: 0.20, sign: context }
    time:               { weight: 0.15, sign: +1 }
    language_intensity: { weight: 0.15, sign: context }   # NEW (v2)
  category_signs:
    market:    +1
    credit:    +1
    operational: 0
    ...
  geo_signs:
    "South Africa":  +1
    "United States": +1
  entity_triggers:
    - { match: ["SARB","MPC"],        sign: +1, weight: 0.10 }
    - { match: ["inflation","CPI"],   sign: +1, weight: 0.08 }
    ...
```

The scoring formula is explicit and walkable line-by-line:

1. For each of the seven rubric components, take the cluster's score
   on that component (0..10), divide by 10, multiply by the
   component's `weight`, and apply its `sign`. When `sign: context`,
   the sign is looked up from `category_signs` (for the category
   component) or `geo_signs` (for the geo component). **Sentiment**
   uses a dedicated formula because the sentiment score is itself
   signed. **language_intensity** also resolves `sign: context` from
   `category_signs` — loud language reinforces the category direction.
2. Sum those seven signed contributions. Call this the rubric portion.
3. For each entity in the cluster, check `entity_triggers`. Any
   match adds a fixed contribution (signed × weight). Triggers stack
   additively but are capped at `entity_max` (default 0.4).
4. The total **raw score** is the sum of (rubric portion) + (entity
   portion). The score is approximately in [−1, +1].
5. The **projected_pct** is `raw_score × magnitude_scale`. For
   absolute-pp drivers the unit is percentage points; for % drivers
   it is a relative %.

Every line item that contributes to the score is returned on the
projection object as a `StructuralContribution(label, weight, sign,
contribution, rationale)`. The expanded panel renders the top five
verbatim.

A reviewer can ask "why is SARB +0.76pp on this cluster?" and the
answer is a list like:
- `category(market): +0.250`
- `geo(South Africa): +0.200`
- `Language intensity: +0.090`
- `entity(SARB): +0.100`
- `time(recency): +0.150`
- `entities(entities-component): +0.060`
- `(raw_score 0.760 × magnitude_scale 1.0) = +0.760pp`

…each of which traces to a YAML line you can read.

### 3.2 The analog layer (A)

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
   - category cosine similarity → **weight 0.40**
   - entity Jaccard (canonicalised) → **weight 0.30**
   - sentiment distance → **weight 0.10**
   - region Jaccard (with `Global` wildcard) → **weight 0.20**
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
   war event faded out, not dominating.
7. The blended `analog_pct` is the sum of the gated, capped,
   similarity-weighted observed_pcts.

The `agreement` field is set to `agree` when at least 2 of the
top-3 strong analogs point the same way, `split` when they
disagree, and `weak` when none are strong. An analog counts as
**strong** only when both `similarity ≥ 0.3` **and**
`category_similarity ≥ 0.25` — so a war event cannot register as
"strong" for a regulatory cluster.

### 3.3 The human-view layer (H)

> Code: `app/services/macro/human_views.py`. Seed:
> `data/seeds/human_views.yaml`.

The human-view layer is the analyst's per-driver directional view. It
participates as a third input alongside structural and analog
reasoning, mediated by the agreement bucket (§3.4).

```yaml
sarb_repo:
  human_direction: -1            # -1 down, 0 flat, +1 up
  human_magnitude: 0.50          # always >= 0; sign comes from direction
  conviction: med                # high | med | low
  rationale: >
    Core CPI is decelerating below 5%; SARB signaled comfort. Expect
    another 50bps trim by September.
  submitted_by: sa_macro_desk
  as_of: "2026-05-01"
```

**Magnitude unit convention** matches `prism_sensitivity.yaml:analog_cap`:
- absolute-pp drivers (`sarb_repo`, `sa_unemployment`) → magnitude in **percentage points** (`0.50` = 50bps)
- % drivers (`usd_zar`, `gpr_index`, etc.) → magnitude in **plain relative %** (`5` = 5%)

The sign is always inherited from `human_direction`. `human_magnitude`
is treated as non-negative internally.

**Conviction multiplier** scales `H_d` (not the bucket weight):

| conviction | multiplier |
|---|---:|
| high | 1.0 |
| med  | 0.7 |
| low  | 0.4 |

`effective_h = direction × magnitude × conviction_mult`. The combine
in §3.5 consumes `effective_h`.

**Staleness rules** (operating on `as_of`):

| Age          | Effect                                                           |
|---|---|
| ≤ 14 days    | view returned as written                                         |
| 15–60 days   | conviction **notched down one step** (high → med → low). The notched flag is exposed on the FE so the chip can show "(notched)". |
| > 60 days    | view treated as **absent** — the Prism combine falls back to the α=0.5 structural × analog blend with no bucket chip. |

A 60-day-old analyst view at high conviction therefore decays to
"absent" rather than "low" — analyst beliefs are point-in-time and
the system refuses to keep weighting them indefinitely.

**v1 limitation — cluster-agnostic views.** An analyst's
`sarb_repo: down 50bps high conviction` view applies to every
cluster's `sarb_repo` projection — inflation clusters, fiscal
clusters, geopolitical clusters. Analyst views are often
theme-conditional ("cuts on benign inflation, holds on fiscal
stress"); v1 cannot express that. The work-around is to either pick
the most likely theme for the briefing window, or leave the driver
empty so the combine falls back to α=0.5. v2 will add an optional
`cluster_filter: { category, entity, region }` block.

### 3.4 The 1–5 agreement bucket

> Code: `app/services/macro/prism_buckets.py:compute_bucket`.

For each (cluster, driver) pair, after computing S, A, and H, we ask:
**do the three layers agree?** The answer determines both the final
projection formula and the confidence chip.

| Bucket | When | `(w_S, w_A, w_H)` | Chip   | Flag                              |
|:------:|------|------------------:|:------:|------------------------------------|
| **5**  | All three same direction AND `|S|, |A|` within ±50% of `|H|` | (0.40, 0.30, 0.30) | green  | —                                  |
| **4**  | All three same direction, magnitudes diverge                  | (0.35, 0.30, 0.35) | green  | "size dispute"                     |
| **3**  | Exactly one of S, A agrees with H (the agreer gets 0.30, the other 0.20) | (—, —, 0.50) | amber  | —                                  |
| **2**  | S and A agree, H disagrees                                    | (0.10, 0.10, 0.80) | red    | "analyst overrides models"         |
| **1**  | None of the three pairs aligned                               | — (no auto-score)  | red    | "send to review" / `needs_review`  |

**Why bucket 4's weights are (0.35, 0.30, 0.35) and not (0.30, 0.25, 0.45)
(the original proposal):** when three independent layers all agree on
direction, the *models* should hold the magnitude (they're the
quantitative side); the analyst's direction is confirmed but their
size estimate is one of three roughly equal inputs.

The ±50% magnitude check has an absolute floor — when `|H|` is small
(< 5 bps for rate drivers, < 1% for % drivers), the band falls back
to an absolute ±10 bps / ±1% so the test stays meaningful at small
magnitudes.

**Bucket 1 → `needs_review`, NOT auto-score.** When none of (S, A),
(S, H), (A, H) align, we *do not auto-score*. The cluster card shows a
**REVIEW** badge in place of the number, the chip is red, the LLM
narrative is not invoked, and the row carries `needs_review: true`.
Forcing a number when no two inputs agree would be the opposite of
defendable.

**A layer that didn't fire** (projection below the firing epsilon —
5 bps for rate drivers, 0.5% for % drivers) is treated as `sign = 0`
and its weight in the bucket is **redistributed proportionally** to
the surviving layers. So if S and H fire but A is silent, the row
still produces a final number with weights summing to 1.0.

**No human view = pure α=0.5 blend, no bucket.** When
`human_views.yaml` has no entry for the driver (or the entry is past
the 60-day staleness window), the bucket layer simply does not fire.
The combine reduces to `0.5 × S + 0.5 × A` and the confidence chip
is the evidence-based chip below. No bucket number on the chip.

### 3.5 The combine equation

```
                                                          ┌──── conviction
                                                          ▼      multiplier
Final_d  =  w_S · S_d  +  w_A · A_d  +  w_H · (direction × magnitude × conv)
                                                  └──────── analyst view ────┘
```

with `(w_S, w_A, w_H)` from the bucket table above. For bucket 1, no
final is computed — the row is `needs_review`.

The blend formula is rendered **verbatim** on the expanded panel row,
including the bucket number, so a reviewer can sanity-check that the
headline matches its parts.

### 3.6 Confidence chip — `min(bucket_chip, evidence_chip)`

> Code: `app/services/macro/prism_buckets.py:min_chip`,
> `app/services/macro/implications.py:_classify_confidence`.

Each row carries an **evidence-based chip** based on:
- the number of strong analogs (`n_analogs_strong`),
- the number of structural contributors that fired,
- whether structural and analog agree on direction.

It also carries a **bucket chip** from §3.4. The final chip displayed
on the card is the **minimum** of the two:

```
final_chip = min(bucket_chip, evidence_chip)
```

So a bucket-5 row with weak evidence (e.g. `n_strong_analogs = 0`)
resolves to MED, not HIGH. The `confidence.reasoning` array carries
both the bucket reasoning and the evidence reasoning, plus a
"chip downgraded due to weak evidence quality" line when this floor
kicks in.

**Chip palette is neutral**, not stoplight: HIGH (slate), MED
(muted yellow), LOW (grey). Earlier versions used green/amber/red
which collided visually with the harm-tone red/green elsewhere on
the row ("HIGH" chip next to a red projection looked contradictory
even though both were correct). The neutral palette reads as
evidence quality, not as good/bad.

### 3.7 LLM narrative — last, not first

The 1–2 sentence narrative under each driver row is **generated
after** the structural, analog, human-view, bucket, and chip have all
been fixed. The LLM receives:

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

For `needs_review` (bucket 1) rows, the LLM is not invoked at all.

---

## 4. What the cluster card shows per driver

The driver row in the FE renders five things in the compact header:

1. **Direction arrow** — neutral up/down/flat (orange/sky/grey).
2. **Label + hint** — driver name and unit hint.
3. **Projection number** — direction-aware tone (red when harmful
   for the book, green when favourable). When `needs_review = true`,
   shows a red **REVIEW** badge instead of a number.
4. **Chip** — `[bucket]/[label]` when the human view fired (e.g.
   `2/LOW`, `5/HIGH`); just `[label]` when no human view.
5. **Chevron** — expand/collapse.

Below the header, when present:

- A **flag-chip row** for bucket flags ("size dispute" / "analyst
  overrides models" / "send to review").
- The **narrative** sentence.
- The **analyst-says** line: conviction chip + arrow + magnitude +
  age. Hover for the analyst's rationale.

Expanded (when clicked), four panes:

1. **Structural reasoning** — top 5 contributions, signed, with rationale tooltips.
2. **Historic analogs** — top 3 matches with similarity score and observed %, with notes hover.
3. **Human view** — direction × magnitude × conviction_mult = effective_h, plus the analyst's rationale text and `submitted_by` / `as_of`.
4. **Blend** — the 3-way formula (or 2-way α=0.5 fallback), written out: `0.35 × S(+1.69pp) + 0.30 × A(+0.79pp) + 0.35 × H(-0.35pp) = +0.40pp`.

Plus a **Confidence** section listing every reasoning line that fed
into the chip (bucket logic + evidence logic + any floor downgrade).

---

## 5. Worked examples

Three real / synthetic configurations to anchor the layers. All
numbers below are reproducible — same inputs, same outputs.

### 5.1 Bucket 2 — analyst overrides models

**Cluster:** "Sticky core CPI delays SARB cut"
**Driver:** `sarb_repo` (rate, absolute pp)

| Layer | Value | Notes |
|---|---:|---|
| Structural (S) | +1.69 pp | rubric × YAML pushes hawkish |
| Analog (A)     | +0.79 pp | top analogs tightened on average |
| Human (H direction, magnitude, conviction) | -1, 0.50 pp, med | analyst expects cutting cycle |
| effective_H    | -0.35 pp | (mag × med_mult 0.7) |
| align_SH       | false |  |
| align_AH       | false |  |
| align_SA       | true (both positive) |  |
| **Bucket**     | **2** | models agree, human disagrees |

Combine:

```
Final = 0.10 · (+1.69) + 0.10 · (+0.79) + 0.80 · (−0.35)
      = +0.169 + 0.079 − 0.280
      = -0.03 pp
```

Card shows **−3 bps**, chip **2/LOW**, flag **"analyst overrides
models"**, with the expanded breakdown revealing S=+1.69pp,
A=+0.79pp, H=−0.35pp side by side.

### 5.2 Bucket 4 — size dispute (everyone agrees on direction)

**Driver:** `usd_zar` (% relative)

| Layer | Value |
|---|---:|
| S | +10.15% |
| A | +21.58% |
| H (dir=+1, mag=5%, conv=med) → effective_H | +3.50% |

All three positive → bucket 4 (sizes diverge beyond ±50% of `|H|`).

```
Final = 0.35 · (+10.15) + 0.30 · (+21.58) + 0.35 · (+3.50)
      = +3.55 + 6.47 + 1.23
      = +11.25 %
```

Card shows **+11.25%**, chip **4/HIGH**, flag **"size dispute"**.

### 5.3 Bucket 1 — needs_review (three different directions)

**Driver:** `sa_unemployment` (absolute pp)

| Layer | Value |
|---|---:|
| S | +0.85 pp |
| A | -1.09 pp |
| H (dir=0, mag=0, conv=low) → effective_H | 0 pp (flat) |

Signs: `S=+1, A=-1, H=0` — no two layers align in the same direction.

→ **Bucket 1**. `projected_pct = None`, `needs_review = true`. Card
shows a red **REVIEW** badge in place of the number. The LLM narrative
is not invoked. The reviewer is expected to either edit the analyst's
view to break the tie, or accept that this cluster cannot drive
unemployment in either direction without more evidence.

---

## 6. What this model claims — and what it does not

**Claims:**

- Over a 3-month horizon, the listed projection is a plausible
  expected move *conditional on* the cluster's rubric + entities,
  the historic base rate from comparable events, and the analyst's
  stated view.
- The projection is reproducible — same cluster, same YAMLs, same
  number.
- The blend exposes its parts (S, A, H, weights) so a reviewer can
  challenge any of three layers independently.
- Bucket 1 rows are explicitly *not* claiming a number — the REVIEW
  badge is the system saying "I refuse to score this without more
  signal."

**Does not claim:**

- That the projection is a point forecast of the macro at +3M
  (which would require a full term-structure model with current
  macro conditions). It is a *cluster-attributable* delta — "if
  this theme is what's driving moves, this is the size of the
  contribution."
- That the analog library is exhaustive. 16 events is a small but
  curated set; adding more is a yaml edit + script run.
- That the structural weights are calibrated to a specific event
  study. They are expert-set with explicit rationale; calibration to
  observed event impact is a future enhancement.
- That a single per-driver analyst view captures all theme-conditional
  nuance (the cluster-agnostic v1 limitation in §3.3).

The model is intended for **scenario hand-off** (loading the
projection set into the Macro Shock simulator with one click) and
for **explainability** in front of a CRO, not for trading.

---

## 7. Where to look if you don't trust a number

| Question                                          | File |
|---------------------------------------------------|------|
| Why is this risk in this cluster?                 | `briefing_service.py:_cluster_risks` + `fit_scores` on cluster |
| Why is this entity treated as that canonical?     | `data/seeds/entity_aliases.yaml` |
| Why is language_intensity X for this risk?        | `data/seeds/severity_phrases.yaml` + `severity_rubric.py:score_language_intensity` |
| Why is this driver's structural sign + magnitude? | `data/seeds/prism_sensitivity.yaml` (per-driver block) |
| Why did this historic event match?                | `data/seeds/historic_events.yaml` + `prism_analogs._compute_similarity` |
| Where do the historic event's macro moves come from? | `app/scripts/derive_event_deltas.py` + cited `sources` field |
| Why does the analyst's view say X?                | `data/seeds/human_views.yaml` — `rationale` field |
| Why was the human view notched / treated as absent? | `human_views.py:_resolve_staleness` (14d/60d windows) |
| Why is this bucket N, not N±1?                    | `prism_buckets.py:compute_bucket` + `bucket.reasoning` lines on the row |
| Why does the chip say MED / HIGH / LOW?           | `confidence.reasoning` lines on the row (combined bucket + evidence reasoning) |
| Why does the panel paint this red but the chip is HIGH? | `frontend/.../PrismPanel.tsx` — direction-aware tone helper + `MACRO_DIRECTION_MAP` |
| Why did the narrative say X?                      | `implications._llm_narrative` prompt — the LLM cannot change numbers; if narrative seems wrong, edit prompt rules |

---

## 8. Reproducing the numbers on another system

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

The same risks + the same five YAMLs:

- `entity_aliases.yaml`
- `severity_phrases.yaml`
- `prism_sensitivity.yaml`
- `historic_events.yaml`
- `human_views.yaml`

…plus the same `macro_series_points` produce the same clusters and
the same Prism projections. There is no hidden state.

---

## 9. Audit checklist

A reviewer can satisfy themselves of defendability by walking the
following list:

**Clustering:**
- [ ] Open a cluster card. Confirm the **seven** rubric values
      contribute to the headline severity in the expected way.
- [ ] Verify `language_intensity` traces back to phrases in
      `severity_phrases.yaml` (the rationale on the breakdown row
      lists the matched phrases verbatim).
- [ ] Expand "View N Related Risks". Confirm each member's
      `fit_score` is above the floor; flag any < 0.2 weak members.

**Prism — Structural / Analog / Human:**
- [ ] Open the Prism panel. For one driver, expand the row.
- [ ] Confirm the structural contributions trace to lines in
      `prism_sensitivity.yaml` for that driver — including the new
      `language_intensity` component.
- [ ] Confirm each analog's name + similarity + observed_pct trace
      to lines in `historic_events.yaml`.
- [ ] If a human view is present: confirm the rationale text and
      `as_of` date match `human_views.yaml` for that driver. Confirm
      `effective_h = direction × magnitude × conviction_mult`.

**Bucket + combine:**
- [ ] Confirm the bucket number on the chip is consistent with the
      bucket table in §3.4 given S, A, H directions and magnitudes.
- [ ] Confirm the blend formula's weights match the bucket-to-weights
      table for that bucket number.
- [ ] If a row shows a REVIEW badge: confirm the bucket reasoning
      explains why no two layers aligned with the analyst.

**Confidence chip:**
- [ ] For a chip that was downgraded by the `min()` floor: confirm
      `confidence.reasoning` lists both the bucket logic and the
      evidence reason for the downgrade.

**Narrative:**
- [ ] If the narrative says anything beyond what the inputs support,
      file an issue — the prompt is the only place to fix that, and
      it can be edited without changing any number.

Any failure on this list is either (a) a bug in the code, (b) a stale
seed, or (c) a stale doc. Each is fixable; none of them is the model
being a black box.

---

## Appendix: v1 → v2 changelog (for reference)

**v1** (commit `2513973`, the initial defendable rebuild):
- Two-pass clustering with rubric-fit filter
- Six-factor severity rubric
- Entity normalization (455 aliases)
- Structural × analog Prism with α=0.5 blend
- Confidence chip (green/amber/red)
- LLM narrative

**v2** (this document — adds the human-in-the-loop layer):
- Severity rubric grows to **seven factors** (adds `language_intensity`)
- New seed `severity_phrases.yaml`
- `prism_sensitivity.yaml` per-driver components rebalanced to include
  a `language_intensity` row (weight ≈ 0.15, `sign: context`)
- New human-view layer in `human_views.yaml` with staleness handling
- New `prism_buckets` service implementing the 1–5 agreement bucket
- `enrich_implications_with_quant_layers` now runs the bucket-aware
  combine; the legacy α=0.5 blend is the no-human-view fallback
- Bucket 1 → `needs_review` (no auto-score; FE shows REVIEW badge)
- Final chip = `min(bucket_chip, evidence_chip)` so weak-evidence rows
  can't display HIGH even with three-way agreement
- Direction-override threshold lowered to 0.05 (arrow always matches
  the projected value)
- FE `PrismPanel.tsx` renders bucket number on chip, flag chips,
  analyst-says line, Human View pane, and 3-way blend formula

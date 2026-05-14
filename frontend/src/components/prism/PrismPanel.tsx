"use client";

/**
 * Prism panel — splits a threat cluster into directional implications on
 * the external macro drivers (Brent, GPR, USD/ZAR, Reins. RoL). Rendered
 * inside Risk Briefing cluster cards when the active region context
 * includes "South Africa".
 *
 * The panel is the bridge between threat clustering and the Macro Shock
 * simulator: "Simulate in Macro Shock →" hands the cluster snapshot plus
 * a pre-filled shock set over to /scenarios/macro.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  ExternalLink,
  Info,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useContextStore } from "@/stores/useContextStore";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export type PrismDirection = "up" | "down" | "neutral";
export type PrismMagnitude = "strong" | "moderate" | "weak" | null;

/** Phase 2 — one line-item in the structural reasoning breakdown. */
export interface PrismStructuralContribution {
  component: string;
  label: string;
  value: number;
  weight: number;
  sign: number;
  contribution: number;
  rationale?: string;
}

/** Phase 2 — the structural reasoning layer's output per driver. */
export interface PrismStructural {
  driver_code: string;
  raw_score: number;
  projected_pct: number;
  is_absolute_pp: boolean;
  direction: PrismDirection;
  magnitude: PrismMagnitude;
  contributions: PrismStructuralContribution[];
  notes?: string[];
}

/** Phase 2 — one historic-event analog match. */
export interface PrismAnalogMatch {
  event_id: string;
  name: string;
  similarity: number;
  observed_pct: number;
  contribution: number;
  sources?: string[];
  notes?: string;
}

/** Phase 2 — the analog reasoning layer's output per driver. */
export interface PrismAnalog {
  driver_code: string;
  projected_pct: number;
  direction: PrismDirection;
  n_analogs_considered: number;
  n_analogs_strong: number;
  agreement: "agree" | "split" | "weak" | "no_data";
  analogs: PrismAnalogMatch[];
  notes?: string[];
}

/** Phase 2 — confidence chip + reasoning. */
export interface PrismConfidence {
  score: number;        // 0..100
  chip: "green" | "amber" | "red";
  reasoning: string[];
}

/** Phase 7 — analyst's human view on this driver, post-staleness. */
export interface PrismHumanView {
  driver_code: string;
  human_direction: -1 | 0 | 1;
  human_magnitude: number;       // always non-negative; sign from direction
  conviction: "high" | "med" | "low";
  rationale: string;
  submitted_by: string;
  as_of: string;                  // YYYY-MM-DD
  age_days: number;
  notched: boolean;
  original_conviction: "high" | "med" | "low";
  conviction_mult: number;
  signed_magnitude: number;
  effective_h: number;
}

/** Phase 7 — bucket-aware combine output. */
export interface PrismBucket {
  bucket: number | null;          // 1..5 when human view fired; null otherwise
  needs_review: boolean;
  w_s: number;
  w_a: number;
  w_h: number;
  chip: "green" | "amber" | "red";
  flags: string[];
  reasoning: string[];
  sign_s: number;
  sign_a: number;
  sign_h: number;
  fired_s: boolean;
  fired_a: boolean;
  fired_h: boolean;
}

export interface PrismDriverEntry {
  direction: PrismDirection;
  magnitude: PrismMagnitude;
  rationale: string;
  // Phase 2 — quantitative layers (optional for back-compat with old briefs)
  projected_pct?: number | null;
  is_absolute_pp?: boolean;
  blend?: {
    alpha_structural: number;
    structural_pct: number | null;
    analog_pct: number;
    human_pct?: number | null;
    blended_pct: number;
    weights?: {
      w_s: number;
      w_a: number;
      w_h: number;
    };
  };
  structural?: PrismStructural | null;
  analog?: PrismAnalog;
  confidence?: PrismConfidence;
  narrative?: string;
  // Phase 7 — human-in-the-loop additions
  human_view?: PrismHumanView | null;
  bucket?: PrismBucket | null;
  needs_review?: boolean;
}

export interface MacroImplications {
  region: string;                             // e.g. "south_africa"
  drivers: Record<string, PrismDriverEntry>;  // legacy field — category-natural vertical's block
  /** Per-vertical driver blocks. Backend populates one entry per known
   *  vertical (insurance, retail_banking) so the panel can switch which
   *  block to render based on the user's active top-bar vertical without
   *  losing context when the cluster's category-natural vertical differs. */
  drivers_by_vertical?: Record<string, Record<string, PrismDriverEntry>>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Display metadata — maps driver codes to human labels + order, per vertical.
// Keep in sync with backend `SA_DRIVER_CODES` in services/macro/implications.py.
//
// Sprint 5+ semantics: the Prism panel and the "Simulate" hand-off both follow
// the USER'S active vertical (top-bar VerticalSwitcher → useContextStore.
// selectedVertical), NOT the cluster's category-derived vertical. Reasoning:
// if a credit-risk analyst is sitting on Insurance vertical and clicks
// Simulate, they expect the Insurance simulator. CATEGORY_TO_VERTICAL is
// kept for the (now defunct) prefill-time fallback only.
// ─────────────────────────────────────────────────────────────────────────────

const CATEGORY_TO_VERTICAL: Record<string, string> = {
  credit: "retail_banking",
  fraud: "retail_banking",
  climate: "insurance",
  // others default to "insurance" for Sprint 1
};

const DRIVER_META_BY_VERTICAL: Record<string, { code: string; label: string; hint?: string }[]> = {
  insurance: [
    { code: "brent_crude",        label: "Brent Crude" },
    { code: "gpr_index",          label: "GPR Index", hint: "Geopolitical Risk" },
    { code: "usd_zar",            label: "USD/ZAR", hint: "up = ZAR weaker" },
    { code: "global_reins_index", label: "Global Reins. Pricing", hint: "Guy Carp RoL" },
  ],
  retail_banking: [
    { code: "sarb_repo",            label: "SARB Repo Rate",    hint: "additive pp (e.g. +1.5 = 150bp hike)" },
    { code: "sa_cpi_yoy",           label: "SA CPI (YoY)",      hint: "additive pp (e.g. +2.0 = +200bps YoY)" },
    { code: "sa_house_price_index", label: "SA House Prices",   hint: "% y/y" },
    { code: "sa_unemployment",      label: "SA Unemployment",   hint: "additive pp jump" },
    { code: "usd_zar",              label: "USD/ZAR",           hint: "up = ZAR weaker" },
    { code: "gpr_index",            label: "GPR Index",         hint: "Geopolitical Risk" },
  ],
};

// Qualitative magnitude → default pre-fill shock value for each driver.
// Signs are applied from direction: up → +, down → -, neutral → 0.
//
// IMPORTANT — UNITS: the simulator (`simulator.py:322-329`) treats `delta_pct`
// for percent-unit variables (sarb_repo, sa_unemployment, sa_cpi_yoy, etc.)
// as ADDITIVE percentage-POINTS, not as a relative percentage change. So the
// numbers below for those two codes are in percentage points (= bps / 100).
// For index / FX / commodity variables the same `delta_pct` field is treated
// multiplicatively (baseline × (1 + delta_pct/100)) — those entries stay
// expressed as relative %.
const MAGNITUDE_DEFAULT_PCT: Record<string, Record<Exclude<PrismMagnitude, null>, number>> = {
  brent_crude:            { weak: 5,    moderate: 15,  strong: 30  },  // % relative
  gpr_index:              { weak: 10,   moderate: 25,  strong: 50  },  // % relative
  usd_zar:                { weak: 3,    moderate: 8,   strong: 15  },  // % relative
  global_reins_index:     { weak: 5,    moderate: 12,  strong: 25  },  // % relative
  // Phase 5 — retail drivers
  // sarb_repo is in `percent` units → additive. 50bp = +0.5pp, 300bp = +3pp.
  sarb_repo:              { weak: 0.5,  moderate: 1.5, strong: 3.0 },
  sa_house_price_index:   { weak: 3,    moderate: 8,   strong: 15  },  // index → % relative
  // sa_unemployment is in `percent` units → additive percentage-point jump.
  sa_unemployment:        { weak: 0.5,  moderate: 1.5, strong: 3.0 },
  // Phase 8 — sa_cpi_yoy in `percent` units → additive percentage-point move.
  // Calibration: 100bps = weak (one SARB hike worth of inflation), 300bps =
  // moderate (Russia-Ukraine 2022-like), 500bps = strong (oil-shock severe).
  sa_cpi_yoy:             { weak: 1.0,  moderate: 3.0, strong: 5.0 },
};

function prefillMagnitudePct(code: string, entry: PrismDriverEntry): number {
  if (entry.direction === "neutral" || !entry.magnitude) return 0;
  const table = MAGNITUDE_DEFAULT_PCT[code];
  const base = table?.[entry.magnitude] ?? 0;
  return entry.direction === "down" ? -base : base;
}

// ─────────────────────────────────────────────────────────────────────────────
// Direction-aware tone helpers — kept in sync with the cascade visuals in
// scenarios/macro/page.tsx. A move is "harmful" if the metric drifted in
// its bad direction, where each macro has a convention encoded below.
// "+0.5pp sa_unemployment" is harmful (red), "+0.5pp sa_house_price_index"
// is favourable (green). Unknown macros fall back to higher_is_worse — the
// dominant convention for risk metrics.
// ─────────────────────────────────────────────────────────────────────────────

const MACRO_DIRECTION: Record<string, "higher_is_better" | "higher_is_worse"> = {
  // Risk / cost macros — higher = worse
  gpr_index: "higher_is_worse",
  brent_crude: "higher_is_worse",
  usd_zar: "higher_is_worse",
  global_reins_index: "higher_is_worse",
  sarb_repo: "higher_is_worse",
  sa_unemployment: "higher_is_worse",
  sa_cpi_yoy: "higher_is_worse",            // rising inflation = harmful for the book
  // Asset / wealth macros — higher = better
  sa_house_price_index: "higher_is_better",
};

function isHarmfulMove(delta: number, code: string): boolean {
  if (Math.abs(delta) < 1e-9) return false;
  const dir = MACRO_DIRECTION[code] ?? "higher_is_worse";
  return dir === "higher_is_better" ? delta < 0 : delta > 0;
}

function deltaToneFor(delta: number | null | undefined, code: string, eps = 0.05): string {
  if (delta == null || Math.abs(delta) < eps) return "text-muted-foreground";
  return isHarmfulMove(delta, code)
    ? "text-red-600 dark:text-red-400"
    : "text-emerald-600 dark:text-emerald-400";
}

// ─────────────────────────────────────────────────────────────────────────────
// Row component
// ─────────────────────────────────────────────────────────────────────────────

function DirectionArrow({ d }: { d: PrismDirection }) {
  if (d === "up") return <ArrowUpRight className="h-3.5 w-3.5 text-orange-500" strokeWidth={2.5} />;
  if (d === "down") return <ArrowDownRight className="h-3.5 w-3.5 text-sky-500" strokeWidth={2.5} />;
  return <Minus className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={2.5} />;
}

const MAGNITUDE_STYLES: Record<Exclude<PrismMagnitude, null>, string> = {
  strong:   "bg-orange-500/15 text-orange-600 border-orange-500/30",
  moderate: "bg-amber-500/15 text-amber-600 border-amber-500/30",
  weak:     "bg-muted text-muted-foreground border-border",
};

// Confidence chip — Phase B repaint. The chip used to share the
// green/amber/red language with the harm-tone colors elsewhere on the
// row, which read as a visual contradiction (a green "high-confidence"
// chip next to a red "harmful projection" looked like the chip was
// disagreeing). We now use a neutral palette so the chip clearly
// reads as a meta-signal about evidence quality, not about
// "good/bad for the book".
//   HIGH (was "green")  → slate/indigo  (calm, neutral, "we're sure")
//   MED  (was "amber")  → muted yellow  (cautionary but not alarming)
//   LOW  (was "red")    → grey          ("we don't know" — not "this is bad")
const CONFIDENCE_STYLES: Record<"green" | "amber" | "red", string> = {
  green: "bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/30",
  amber: "bg-yellow-500/10 text-yellow-800 dark:text-yellow-300 border-yellow-500/30",
  red:   "bg-muted text-muted-foreground border-border",
};

// Display label — moves away from the colour words so the chip can't
// be misread as a stoplight on the projection itself.
const CONFIDENCE_LABEL: Record<"green" | "amber" | "red", string> = {
  green: "HIGH",
  amber: "MED",
  red:   "LOW",
};

function formatProjection(pct: number | null | undefined, isPp: boolean | undefined): string {
  if (pct == null) return "—";
  const sign = pct > 0 ? "+" : "";
  const unit = isPp ? "pp" : "%";
  return `${sign}${pct.toFixed(2)}${unit}`;
}

// Phase 7 — translate a bucket flag into a human-readable phrase.
const BUCKET_FLAG_LABEL: Record<string, string> = {
  size_dispute: "size dispute",
  analyst_overrides_models: "analyst overrides models",
  send_to_review: "send to review",
  no_human_view: "no analyst view",
};

// Phase 7 — translate conviction into a tiny chip styling.
const CONVICTION_STYLES: Record<"high" | "med" | "low", string> = {
  high: "bg-slate-700/15 text-slate-700 dark:text-slate-300",
  med:  "bg-slate-500/10 text-slate-600 dark:text-slate-400",
  low:  "bg-muted text-muted-foreground",
};

function formatHumanSays(hv: PrismHumanView, isPp: boolean | undefined): string {
  const unit = isPp ? "pp" : "%";
  const arrow = hv.human_direction > 0 ? "↑" : hv.human_direction < 0 ? "↓" : "→";
  const mag = hv.human_magnitude.toFixed(2);
  return `Analyst: ${arrow} ${mag}${unit} · ${hv.conviction} conviction · ${hv.age_days}d old${hv.notched ? " (notched)" : ""}`;
}

function DriverRow({
  code,
  label,
  hint,
  entry,
}: {
  code: string;
  label: string;
  hint?: string;
  entry: PrismDriverEntry;
}) {
  const [expanded, setExpanded] = useState(false);
  const mag = entry.magnitude;
  const needsReview = entry.needs_review === true;
  const hasQuant = !needsReview && entry.projected_pct != null && (entry.structural || entry.analog);
  const conf = entry.confidence;
  const blend = entry.blend;
  const hv = entry.human_view ?? null;
  const bucket = entry.bucket ?? null;
  // Anyone with a non-null bucket OR a needs_review row has Phase-7 data
  // worth expanding into the 3-pane breakdown.
  const hasPhase7 = bucket?.bucket != null || needsReview || hv != null;
  const isExpandable = hasQuant || needsReview || hasPhase7;

  return (
    <div className="rounded-md border border-border/40 bg-background/40">
      {/* Compact header row — direction + label + projected number + confidence */}
      <button
        type="button"
        onClick={() => isExpandable && setExpanded((v) => !v)}
        className={cn(
          "grid w-full items-center gap-2 px-2 py-1.5 text-left text-xs",
          "grid-cols-[auto_minmax(0,1fr)_auto_auto_auto]",
          isExpandable ? "cursor-pointer hover:bg-muted/30" : "cursor-default",
        )}
      >
        <DirectionArrow d={entry.direction} />
        <div className="min-w-0 flex flex-col leading-tight">
          <span className="truncate font-medium text-foreground">{label}</span>
          {hint && <span className="text-[10px] text-muted-foreground">{hint}</span>}
        </div>
        {/* The number — Phase 2 quantitative projection or, in Phase-7
            bucket-1 case, a REVIEW badge instead of an auto-score. */}
        <span
          className={cn(
            "min-w-[60px] text-right text-xs font-semibold tabular-nums",
            hasQuant && entry.projected_pct != null
              ? deltaToneFor(entry.projected_pct, code, 0.01)
              : entry.direction === "up"
                ? deltaToneFor(1, code, 0)
                : entry.direction === "down"
                  ? deltaToneFor(-1, code, 0)
                  : "text-muted-foreground",
          )}
        >
          {needsReview ? (
            <span
              className="inline-flex justify-center rounded border border-red-500/40 bg-red-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-red-700 dark:text-red-400"
              title="No two layers agree with the analyst. Auto-score suppressed; send to review."
            >
              REVIEW
            </span>
          ) : hasQuant ? (
            formatProjection(entry.projected_pct, entry.is_absolute_pp)
          ) : mag ? (
            <span className={cn("inline-flex justify-center rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide", MAGNITUDE_STYLES[mag])}>
              {mag}
            </span>
          ) : "—"}
        </span>
        {/* Confidence chip — Phase 7: shows bucket number + label when
            the human view fired (e.g. "5 / HIGH"); falls back to just
            the evidence chip text when no bucket is present. */}
        {conf ? (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider",
              CONFIDENCE_STYLES[conf.chip],
            )}
            title={(conf.reasoning ?? []).join(" · ") || `Confidence ${conf.score}/100`}
          >
            {bucket?.bucket != null && (
              <span className="font-bold">{bucket.bucket}/</span>
            )}
            {CONFIDENCE_LABEL[conf.chip]}
          </span>
        ) : (
          <span className="text-[9px] text-muted-foreground">—</span>
        )}
        {isExpandable ? (
          expanded ? (
            <ChevronUp className="h-3 w-3 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-3 w-3 text-muted-foreground" />
          )
        ) : (
          <span className="w-3" />
        )}
      </button>

      {/* Narrative + flag chips + analyst-says — rendered just below the
          header when present, even when collapsed. */}
      {(entry.narrative || (!hasQuant && entry.rationale) || hv || (bucket?.flags && bucket.flags.length > 0)) && (
        <div className="px-2 pb-1.5 -mt-0.5 space-y-1">
          {/* Flag chips for the bucket — "analyst overrides models", etc. */}
          {bucket?.flags && bucket.flags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {bucket.flags.map((f) => (
                <span
                  key={f}
                  className="inline-flex items-center rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-amber-700 dark:text-amber-300"
                >
                  {BUCKET_FLAG_LABEL[f] ?? f.replace(/_/g, " ")}
                </span>
              ))}
            </div>
          )}
          {/* The model's own 1-2 line narrative. */}
          {(entry.narrative || (!hasQuant && entry.rationale)) && (
            <p className="text-[11px] leading-snug text-muted-foreground">
              {entry.narrative || entry.rationale}
            </p>
          )}
          {/* Analyst-says line — single source of truth for the human
              view in the collapsed row. Hover for the analyst's
              rationale; click to expand the row for the full breakdown. */}
          {hv && (
            <p
              className="text-[10.5px] leading-snug text-foreground/80"
              title={hv.rationale || undefined}
            >
              <span className={cn(
                "mr-1 inline-flex items-center rounded px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wider",
                CONVICTION_STYLES[hv.conviction],
              )}>
                {hv.conviction}
              </span>
              <span className="text-foreground/90">
                {formatHumanSays(hv, entry.is_absolute_pp)}
              </span>
            </p>
          )}
        </div>
      )}

      {/* Expanded — structural + analog + human view + blend breakdown.
          Phase 7: also renders the needs_review state when bucket-1
          fired (no auto-score; we show why). */}
      {expanded && isExpandable && (
        <div className="space-y-2 border-t border-border/40 bg-muted/20 px-2.5 py-2 text-[11px]">
          {/* Bucket 1 — needs_review banner (no auto-score) */}
          {needsReview && (
            <div className="rounded border border-red-500/30 bg-red-500/5 px-2 py-1.5 text-[10.5px] text-red-700 dark:text-red-300">
              <p className="font-semibold uppercase tracking-wider text-[9px] mb-0.5">
                Bucket 1 · No auto-score
              </p>
              {(bucket?.reasoning ?? []).map((r, i) => (
                <p key={i} className="leading-snug">{r}</p>
              ))}
            </div>
          )}
          {/* Structural reasoning */}
          {entry.structural && entry.structural.contributions.length > 0 && (
            <div>
              <p className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <span>Structural reasoning</span>
                <span className="font-normal normal-case tracking-normal tabular-nums">
                  {formatProjection(entry.structural.projected_pct, entry.is_absolute_pp)}
                </span>
              </p>
              <ul className="space-y-0.5">
                {entry.structural.contributions
                  .filter((c) => Math.abs(c.contribution) > 0.001)
                  .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
                  .slice(0, 5)
                  .map((c, i) => (
                    <li key={i} className="grid grid-cols-[1fr_auto] gap-2 text-[10.5px]">
                      <span className="truncate text-foreground/80" title={c.rationale}>
                        {c.label}
                      </span>
                      <span
                        className={cn(
                          "tabular-nums",
                          deltaToneFor(c.contribution, code, 0.001),
                        )}
                      >
                        {c.contribution > 0 ? "+" : ""}
                        {c.contribution.toFixed(3)}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          )}

          {/* Analog reasoning */}
          {entry.analog && entry.analog.analogs.length > 0 && (
            <div>
              <p className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <span>
                  Historic analogs
                  <span className="ml-1 font-normal normal-case tracking-normal text-[9px]">
                    ({entry.analog.agreement})
                  </span>
                </span>
                <span className="font-normal normal-case tracking-normal tabular-nums">
                  {formatProjection(entry.analog.projected_pct, entry.is_absolute_pp)}
                </span>
              </p>
              <ul className="space-y-0.5">
                {entry.analog.analogs.slice(0, 3).map((a, i) => (
                  <li key={i} className="grid grid-cols-[auto_1fr_auto] gap-2 text-[10.5px]" title={a.notes ?? ""}>
                    <span
                      className="rounded bg-muted px-1 py-0.5 text-[9px] tabular-nums text-muted-foreground"
                      title={`Similarity ${a.similarity.toFixed(2)}`}
                    >
                      {a.similarity.toFixed(2)}
                    </span>
                    <span className="truncate text-foreground/80">{a.name}</span>
                    <span
                      className={cn(
                        "tabular-nums text-[10px]",
                        deltaToneFor(a.observed_pct, code, 0.05),
                      )}
                    >
                      {a.observed_pct > 0 ? "+" : ""}
                      {a.observed_pct.toFixed(1)}{entry.is_absolute_pp ? "pp" : "%"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Human view pane — Phase 7. Lives between analog and blend
              so the reader sees Structural / Analog / Human in order. */}
          {hv && (
            <div>
              <p className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <span>
                  Human view
                  <span className="ml-1 font-normal normal-case tracking-normal text-[9px]">
                    ({hv.conviction} · as of {hv.as_of}{hv.notched ? " · notched" : ""})
                  </span>
                </span>
                <span
                  className={cn(
                    "font-normal normal-case tracking-normal tabular-nums",
                    deltaToneFor(hv.signed_magnitude, code, 0.001),
                  )}
                >
                  {hv.signed_magnitude > 0 ? "+" : ""}{hv.signed_magnitude.toFixed(2)}{entry.is_absolute_pp ? "pp" : "%"}
                </span>
              </p>
              {hv.rationale && (
                <p className="text-[10.5px] leading-snug text-foreground/80">
                  {hv.rationale}
                </p>
              )}
              <p className="mt-0.5 text-[9.5px] text-muted-foreground">
                {hv.submitted_by && <span>{hv.submitted_by} · </span>}
                effective H = signed mag × {hv.conviction_mult.toFixed(2)} ({hv.conviction} conviction)
                = <span className="tabular-nums">{hv.effective_h > 0 ? "+" : ""}{hv.effective_h.toFixed(2)}{entry.is_absolute_pp ? "pp" : "%"}</span>
              </p>
            </div>
          )}

          {/* Blend formula */}
          {blend && !needsReview && (
            <div className="rounded border border-border/40 bg-background/40 px-2 py-1 text-[10.5px] text-muted-foreground">
              {blend.weights ? (
                <>
                  <span className="font-medium">Blend (bucket {bucket?.bucket ?? "?"}):</span>{" "}
                  {blend.weights.w_s.toFixed(2)} × structural{" "}
                  ({blend.structural_pct != null ? formatProjection(blend.structural_pct, entry.is_absolute_pp) : "n/a"}){" "}
                  + {blend.weights.w_a.toFixed(2)} × analog{" "}
                  ({formatProjection(blend.analog_pct, entry.is_absolute_pp)}){" "}
                  + {blend.weights.w_h.toFixed(2)} × human{" "}
                  ({blend.human_pct != null ? formatProjection(blend.human_pct, entry.is_absolute_pp) : "n/a"}){" "}
                  = <strong className="text-foreground">
                    {formatProjection(blend.blended_pct, entry.is_absolute_pp)}
                  </strong>
                </>
              ) : (
                <>
                  <span className="font-medium">Blend:</span>{" "}
                  {blend.alpha_structural.toFixed(1)} × structural{" "}
                  ({blend.structural_pct != null ? formatProjection(blend.structural_pct, entry.is_absolute_pp) : "n/a"}){" "}
                  + {(1 - blend.alpha_structural).toFixed(1)} × analog{" "}
                  ({formatProjection(blend.analog_pct, entry.is_absolute_pp)}){" "}
                  = <strong className="text-foreground">
                    {formatProjection(blend.blended_pct, entry.is_absolute_pp)}
                  </strong>
                </>
              )}
            </div>
          )}

          {/* Confidence reasoning lines */}
          {conf && conf.reasoning && conf.reasoning.length > 0 && (
            <div className="border-t border-border/30 pt-1.5">
              <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Confidence: {CONFIDENCE_LABEL[conf.chip]} ({conf.score}/100)
              </p>
              <ul className="space-y-0.5">
                {conf.reasoning.map((r, i) => (
                  <li key={i} className="text-[10.5px] text-muted-foreground/90">
                    • {r}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Panel
// ─────────────────────────────────────────────────────────────────────────────

export interface PrismPanelProps {
  clusterTitle: string;
  implications: MacroImplications;
  /** Full cluster snapshot — stored verbatim on the ShockRun for provenance. */
  clusterSnapshot: Record<string, unknown>;
}

export function PrismPanel({
  clusterTitle,
  implications,
  clusterSnapshot,
}: PrismPanelProps) {
  const router = useRouter();

  // Follow the USER'S active vertical (top-bar VerticalSwitcher), not the
  // cluster category. A "credit" cluster Simulate-clicked while sitting on
  // Insurance should simulate under Insurance — and vice versa. The driver
  // grid and the prefill shock codes both follow this selection.
  const selectedVertical = useContextStore((s) => s.selectedVertical);
  const verticalSlug = selectedVertical || "insurance";
  const DRIVER_META = DRIVER_META_BY_VERTICAL[verticalSlug] ?? DRIVER_META_BY_VERTICAL.insurance;

  // Prefer the per-vertical block when the backend computed both (new path);
  // fall back to the legacy `drivers` field for briefs cached before the
  // dual-vertical enrichment shipped. After the next brief regen, every
  // cluster carries `drivers_by_vertical` and this fallback is moot.
  const driversForVertical: Record<string, PrismDriverEntry> =
    implications.drivers_by_vertical?.[verticalSlug] ?? implications.drivers;

  const handleSimulate = () => {
    // Build the pre-fill payload. Only shock the drivers with a non-neutral
    // direction — neutral implies "no hypothesis", so we don't move the slider.
    const shocks: Record<string, number> = {};
    for (const { code } of DRIVER_META) {
      const entry = driversForVertical[code];
      if (!entry) continue;
      const pct = prefillMagnitudePct(code, entry);
      if (pct !== 0) shocks[code] = pct;
    }

    const payload = {
      shocks,
      horizon_months: 12,
      vertical_id: verticalSlug,
      source: {
        type: "threat_cluster" as const,
        title: clusterTitle,
        snapshot: clusterSnapshot,
      },
    };

    // Use sessionStorage to hand off the payload — URL-encoding the whole
    // snapshot blows the query-string budget on long clusters and looks ugly.
    try {
      sessionStorage.setItem("prism-prefill", JSON.stringify(payload));
    } catch {
      // sessionStorage unavailable — fall back to a compact URL marker so the
      // shock page at least shows "(prefill failed)".
    }
    router.push("/scenarios/macro?prefill=prism");
  };

  // Gate the button: if every driver is neutral there's nothing to simulate.
  const hasActionable = DRIVER_META.some(({ code }) => {
    const e = driversForVertical[code];
    return e && e.direction !== "neutral";
  });

  return (
    <div className="rounded-md border border-primary/20 bg-primary/[0.03] p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
            Prism
          </span>
          <span className="text-[10px] text-muted-foreground">
            · Macro implications · South Africa
          </span>
        </div>
        <span
          className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground"
          title="Each driver is a blend of structural reasoning (cluster rubric → driver sensitivity) and analogical reasoning (similar historic events' observed macro moves). Expand any row to see the breakdown."
        >
          <Info className="h-3 w-3" /> structural × analog
        </span>
      </div>

      <div className="space-y-1.5">
        {DRIVER_META.map(({ code, label, hint }) => {
          // Fall back to a neutral row when the cluster's implications were
          // computed for a different vertical (only happens on legacy briefs
          // generated before the dual-vertical enrichment shipped).
          const entry =
            driversForVertical[code] ?? {
              direction: "neutral" as const,
              magnitude: null,
              rationale: "Not material for this cluster category",
            };
          return <DriverRow key={code} code={code} label={label} hint={hint} entry={entry} />;
        })}
      </div>

      <button
        onClick={handleSimulate}
        disabled={!hasActionable}
        className={cn(
          "flex w-full items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
          hasActionable
            ? "bg-primary text-primary-foreground hover:bg-primary/90"
            : "cursor-not-allowed bg-muted text-muted-foreground"
        )}
      >
        <ExternalLink className="h-3 w-3" />
        Simulate in Macro Shock
      </button>
    </div>
  );
}

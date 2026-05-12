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

import { useRouter } from "next/navigation";
import { ArrowUpRight, ArrowDownRight, Minus, ExternalLink, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { useContextStore } from "@/stores/useContextStore";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export type PrismDirection = "up" | "down" | "neutral";
export type PrismMagnitude = "strong" | "moderate" | "weak" | null;

export interface PrismDriverEntry {
  direction: PrismDirection;
  magnitude: PrismMagnitude;
  rationale: string;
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
};

function prefillMagnitudePct(code: string, entry: PrismDriverEntry): number {
  if (entry.direction === "neutral" || !entry.magnitude) return 0;
  const table = MAGNITUDE_DEFAULT_PCT[code];
  const base = table?.[entry.magnitude] ?? 0;
  return entry.direction === "down" ? -base : base;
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

function DriverRow({
  label,
  hint,
  entry,
}: {
  label: string;
  hint?: string;
  entry: PrismDriverEntry;
}) {
  const mag = entry.magnitude;
  return (
    <div className="grid grid-cols-[auto_120px_90px_1fr] items-center gap-2 text-xs">
      <DirectionArrow d={entry.direction} />
      <div className="flex flex-col leading-tight">
        <span className="font-medium text-foreground">{label}</span>
        {hint && <span className="text-[10px] text-muted-foreground">{hint}</span>}
      </div>
      {mag ? (
        <span
          className={cn(
            "inline-flex justify-center rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
            MAGNITUDE_STYLES[mag]
          )}
        >
          {mag}
        </span>
      ) : (
        <span className="text-[10px] text-muted-foreground text-center">—</span>
      )}
      <span className="text-muted-foreground leading-snug">{entry.rationale}</span>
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
          title="Qualitative directional outlook — not a forecast."
        >
          <Info className="h-3 w-3" /> directional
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
          return <DriverRow key={code} label={label} hint={hint} entry={entry} />;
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

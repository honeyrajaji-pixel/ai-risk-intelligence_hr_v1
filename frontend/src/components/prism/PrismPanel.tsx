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
  drivers: Record<string, PrismDriverEntry>;  // keyed by macro variable code
}

// ─────────────────────────────────────────────────────────────────────────────
// Display metadata — maps driver codes to human labels + order, per vertical.
// Keep in sync with backend `SA_DRIVER_CODES` in services/macro/implications.py.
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
    { code: "sarb_repo",            label: "SARB Repo Rate",    hint: "bps change" },
    { code: "sa_house_price_index", label: "SA House Prices",   hint: "% y/y" },
    { code: "sa_unemployment",      label: "SA Unemployment",   hint: "bps change" },
    { code: "usd_zar",              label: "USD/ZAR",           hint: "up = ZAR weaker" },
  ],
};

// Qualitative magnitude → default pre-fill shock percentage for each driver.
// Signs are applied from direction: up → +, down → -, neutral → 0.
// These are intentionally modest — users can dial them up on the shock page.
const MAGNITUDE_DEFAULT_PCT: Record<string, Record<Exclude<PrismMagnitude, null>, number>> = {
  brent_crude:            { weak: 5,   moderate: 15,  strong: 30  },
  gpr_index:              { weak: 10,  moderate: 25,  strong: 50  },
  usd_zar:                { weak: 3,   moderate: 8,   strong: 15  },
  global_reins_index:     { weak: 5,   moderate: 12,  strong: 25  },
  // Phase 5 — retail drivers
  sarb_repo:              { weak: 50,  moderate: 150, strong: 300 },  // basis points
  sa_house_price_index:   { weak: 3,   moderate: 8,   strong: 15  },  // % change
  sa_unemployment:        { weak: 50,  moderate: 150, strong: 300 },  // basis points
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

  // Resolve the vertical from the cluster snapshot category field
  const category = (clusterSnapshot as any)?.category?.toLowerCase?.() ?? "";
  const verticalSlug = CATEGORY_TO_VERTICAL[category] ?? "insurance";
  const DRIVER_META = DRIVER_META_BY_VERTICAL[verticalSlug] ?? DRIVER_META_BY_VERTICAL.insurance;

  const handleSimulate = () => {
    // Build the pre-fill payload. Only shock the drivers with a non-neutral
    // direction — neutral implies "no hypothesis", so we don't move the slider.
    const shocks: Record<string, number> = {};
    for (const { code } of DRIVER_META) {
      const entry = implications.drivers[code];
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
    const e = implications.drivers[code];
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
          const entry = implications.drivers[code];
          if (!entry) return null;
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

"use client";

/**
 * Compact card for one retail KPI. Shows:
 *   - KPI name + tiny unit hint
 *   - Latest value + band-coloured chip (green/amber/red)
 *   - Band range bar showing where the value sits in min/max
 *   - "no observations" state when the segment has no data
 *
 * Clickable — fires onOpen so the parent can mount the drill-down.
 */

import { useMemo } from "react";
import { TrendingDown, TrendingUp, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import type { KPILatest, RetailKPI, Band } from "@/stores/useRetailKPIStore";

const BAND_STYLES: Record<Band, { chip: string; bar: string; ring: string }> = {
  green: {
    chip: "bg-emerald-500/15 text-emerald-700 ring-emerald-500/30 dark:text-emerald-400",
    bar: "bg-emerald-500",
    ring: "ring-emerald-500/30",
  },
  amber: {
    chip: "bg-amber-500/15 text-amber-700 ring-amber-500/30 dark:text-amber-400",
    bar: "bg-amber-500",
    ring: "ring-amber-500/30",
  },
  red: {
    chip: "bg-red-500/15 text-red-600 ring-red-500/30 dark:text-red-400",
    bar: "bg-red-500",
    ring: "ring-red-500/30",
  },
};

function fmtValue(v: number, unit: string): string {
  if (unit === "count") {
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
    if (v >= 1_000) return `${(v / 1_000).toFixed(1)}k`;
    return v.toFixed(0);
  }
  if (Math.abs(v) >= 100) return v.toFixed(0);
  if (Math.abs(v) >= 10) return v.toFixed(1);
  return v.toFixed(2);
}

function unitSuffix(unit: string): string {
  if (unit === "percent") return "%";
  if (unit === "count") return "";
  return "";
}

interface Props {
  kpi: RetailKPI;
  latest: KPILatest | null;
  onOpen: (slug: string) => void;
}

export function KPICard({ kpi, latest, onOpen }: Props) {
  // Position of latest value within the min/max band (clamped 0..1)
  const positionPct = useMemo(() => {
    if (!latest) return 0;
    const span = kpi.max_acceptable - kpi.min_acceptable;
    if (span === 0) return 0.5;
    const raw = (latest.value - kpi.min_acceptable) / span;
    return Math.max(0, Math.min(1, raw));
  }, [kpi.max_acceptable, kpi.min_acceptable, latest]);

  const style = latest ? BAND_STYLES[latest.band] : null;
  const DirectionIcon = kpi.direction === "higher_is_better" ? TrendingUp : TrendingDown;

  return (
    <button
      onClick={() => onOpen(kpi.slug)}
      className={cn(
        "group flex w-full flex-col gap-2 rounded-xl border border-border bg-card p-4 text-left",
        "transition-all hover:-translate-y-[1px] hover:border-primary/40 hover:shadow-sm",
        style?.ring && `ring-1 ring-inset ${style.ring}`,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <DirectionIcon className="h-3 w-3 shrink-0 text-muted-foreground" />
            <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {kpi.name}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {kpi.composition_kind === "aggregate_of_micros" && (kpi.constituent_kris?.length ?? 0) > 0 && (
            <span
              className="rounded-full bg-violet-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-violet-700 dark:text-violet-400 ring-1 ring-inset ring-violet-500/30 tabular-nums"
              title={`Composed of ${kpi.constituent_kris!.length} product KRIs: ${kpi.constituent_kris!.map((c) => c.slug).join(", ")}`}
            >
              {kpi.constituent_kris!.length} KRIs
            </span>
          )}
          {style && latest && (
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ring-1 ring-inset",
                style.chip,
              )}
            >
              {latest.band}
            </span>
          )}
        </div>
      </div>

      {latest ? (
        <>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-bold leading-none tabular-nums text-foreground">
              {fmtValue(latest.value, kpi.unit)}
            </span>
            <span className="text-xs text-muted-foreground">{unitSuffix(kpi.unit)}</span>
          </div>

          {/* Band range bar */}
          <div className="space-y-1">
            <div className="relative h-1.5 w-full rounded-full bg-muted">
              <div
                className={cn("absolute top-0 h-1.5 w-2 rounded-full ring-2 ring-card", style?.bar)}
                style={{ left: `calc(${positionPct * 100}% - 4px)` }}
              />
            </div>
            <div className="flex justify-between text-[9px] tabular-nums text-muted-foreground">
              <span>{fmtValue(kpi.min_acceptable, kpi.unit)}{unitSuffix(kpi.unit)}</span>
              <span>{fmtValue(kpi.max_acceptable, kpi.unit)}{unitSuffix(kpi.unit)}</span>
            </div>
          </div>
        </>
      ) : (
        <div className="flex items-center gap-1.5 rounded-md border border-dashed border-border bg-muted/30 px-2 py-2 text-[10px] text-muted-foreground">
          <Info className="h-3 w-3" />
          No observations for this segment
        </div>
      )}
    </button>
  );
}

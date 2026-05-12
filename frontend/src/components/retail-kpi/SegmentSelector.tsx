"use client";

/**
 * 6-dimensional segment selector. Each dimension is a small dropdown.
 * Returning to "All" on a dimension drops the key from the filter — the
 * backend uses JSONB containment, so missing key = aggregate across that
 * dimension.
 */

import { ChevronDown, RotateCcw } from "lucide-react";
import type { SegmentFilter } from "@/stores/useRetailKPIStore";

const OPTIONS = {
  product: [
    { value: "all", label: "All products" },
    { value: "vehicle", label: "Vehicle" },
    { value: "home_loan", label: "Home Loan" },
    { value: "credit_card", label: "Credit Card" },
    { value: "personal_loan", label: "Personal Loan" },
    { value: "od", label: "OD" },
  ],
  portfolio: [
    { value: "all", label: "All portfolios" },
    { value: "AVAF", label: "AVAF" },
    { value: "Ford", label: "Ford" },
  ],
  portfolio2: [
    { value: "all", label: "Taxi / Non-Taxi" },
    { value: "taxi", label: "Taxi" },
    { value: "non_taxi", label: "Non-Taxi" },
  ],
  customer_type: [
    { value: "all", label: "ETB / NTB" },
    { value: "ETB", label: "ETB (Existing)" },
    { value: "NTB", label: "NTB (New)" },
  ],
  mob_bucket: [
    { value: "all", label: "All vintages" },
    { value: "le_12", label: "≤ 12 MOB" },
    { value: "gt_12", label: "> 12 MOB" },
  ],
  rc_bucket: [
    { value: "all", label: "All risk grades" },
    { value: "low_1_4", label: "RC 1-4 (Low)" },
    { value: "high_5_9", label: "RC 5-9 (High)" },
  ],
} as const;

const DIMENSION_LABELS: Record<keyof SegmentFilter, string> = {
  product: "Product",
  portfolio: "Portfolio",
  portfolio2: "Sub-Portfolio",
  customer_type: "Customer Type",
  mob_bucket: "Month on Books",
  rc_bucket: "Risk Category",
};

interface Props {
  segment: SegmentFilter;
  onChange: (s: SegmentFilter) => void;
}

export function SegmentSelector({ segment, onChange }: Props) {
  const update = (dim: keyof SegmentFilter, value: string) => {
    const next: SegmentFilter = { ...segment };
    if (value === "all") delete next[dim];
    else next[dim] = value;
    onChange(next);
  };

  const activeCount = Object.values(segment).filter(Boolean).length;

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Segment filter</h3>
          <p className="text-[11px] text-muted-foreground">
            {activeCount === 0
              ? "Showing aggregate (book-level) KPIs"
              : `Active: ${activeCount} dimension${activeCount === 1 ? "" : "s"}`}
          </p>
        </div>
        {activeCount > 0 && (
          <button
            onClick={() => onChange({})}
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {(Object.keys(OPTIONS) as Array<keyof SegmentFilter>).map((dim) => {
          const opts = OPTIONS[dim];
          const value = segment[dim] ?? "all";
          return (
            <div key={dim}>
              <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                {DIMENSION_LABELS[dim]}
              </label>
              <div className="relative">
                <select
                  value={value}
                  onChange={(e) => update(dim, e.target.value)}
                  className="w-full appearance-none rounded-md border border-border bg-background px-2 py-1.5 pr-7 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  {opts.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

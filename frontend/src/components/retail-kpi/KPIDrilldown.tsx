"use client";

/**
 * Right-side drill-down panel for one KPI. Shows:
 *   - Time-series chart against the min/max band
 *   - Macro elasticities table ("what drives this KPI")
 *   - Description / definition
 */

import { useEffect } from "react";
import { X, ExternalLink, BookOpen } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  ReferenceLine,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { useRetailKPIStore, type RetailKPI } from "@/stores/useRetailKPIStore";

interface Props {
  kpi: RetailKPI;
  onClose: () => void;
}

export function KPIDrilldown({ kpi, onClose }: Props) {
  const segment = useRetailKPIStore((s) => s.segment);
  const series = useRetailKPIStore((s) => s.observations[kpi.slug]);
  const elasticities = useRetailKPIStore((s) => s.elasticities[kpi.slug]);
  const fetchSeries = useRetailKPIStore((s) => s.fetchSeries);
  const fetchElasticities = useRetailKPIStore((s) => s.fetchElasticities);

  useEffect(() => {
    fetchSeries(kpi.slug);
    fetchElasticities(kpi.slug);
  }, [kpi.slug, segment, fetchSeries, fetchElasticities]);

  const data = (series ?? []).map((p) => ({
    date: p.date,
    value: p.value,
  }));

  const isHigherBetter = kpi.direction === "higher_is_better";
  // For both directions, paint the acceptable band (between min and max) in
  // a subtle green; outside-the-band region in amber/red is implicit.
  const bandLo = Math.min(kpi.min_acceptable, kpi.max_acceptable);
  const bandHi = Math.max(kpi.min_acceptable, kpi.max_acceptable);

  return (
    <div className="fixed inset-y-0 right-0 z-40 flex w-full max-w-2xl flex-col overflow-y-auto border-l border-border bg-card shadow-2xl">
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-border bg-card/95 p-5 backdrop-blur">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {kpi.category_group}
            </span>
            <span className="text-[10px] text-muted-foreground">
              {kpi.direction.replace("_", " ")}
            </span>
          </div>
          <h2 className="mt-1 text-lg font-semibold text-foreground">{kpi.name}</h2>
          {kpi.description && (
            <p className="mt-1 text-xs text-muted-foreground">{kpi.description}</p>
          )}
        </div>
        <button
          onClick={onClose}
          className="rounded-md border border-border p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Active segment + band */}
      <div className="border-b border-border bg-muted/30 px-5 py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
          <span>
            Acceptable band:{" "}
            <strong className="text-foreground/80 tabular-nums">
              {bandLo} – {bandHi} {kpi.unit === "percent" ? "%" : ""}
            </strong>
          </span>
          <span className="h-3 w-px bg-border" />
          <span>
            Segment:{" "}
            {Object.keys(segment).length === 0 ? (
              <strong className="text-foreground/80">aggregate (book-level)</strong>
            ) : (
              <strong className="text-foreground/80">
                {Object.entries(segment)
                  .map(([k, v]) => `${k}=${v}`)
                  .join(" · ")}
              </strong>
            )}
          </span>
        </div>
      </div>

      {/* Time-series chart */}
      <div className="p-5">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          History
        </h3>
        {data.length === 0 ? (
          <div className="rounded-md border border-dashed border-border bg-muted/30 px-4 py-12 text-center text-xs text-muted-foreground">
            No observations available for this segment.
          </div>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer>
              <LineChart data={data} margin={{ top: 8, right: 12, bottom: 8, left: 0 }}>
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10 }}
                  tickFormatter={(d) => d.slice(0, 7)}
                  minTickGap={40}
                />
                <YAxis tick={{ fontSize: 10 }} domain={["auto", "auto"]} />
                <Tooltip
                  contentStyle={{ fontSize: 12 }}
                  formatter={(v: any) => [
                    `${Number(v).toFixed(2)}${kpi.unit === "percent" ? "%" : ""}`,
                    kpi.name,
                  ]}
                />
                {/* Acceptable band */}
                <ReferenceArea y1={bandLo} y2={bandHi} fill="rgb(16, 185, 129)" fillOpacity={0.06} />
                <ReferenceLine
                  y={kpi.min_acceptable}
                  stroke="rgb(16, 185, 129)"
                  strokeDasharray="3 3"
                  label={{ value: "min", position: "left", fontSize: 10, fill: "rgb(16, 185, 129)" }}
                />
                <ReferenceLine
                  y={kpi.max_acceptable}
                  stroke="rgb(239, 68, 68)"
                  strokeDasharray="3 3"
                  label={{ value: "max", position: "left", fontSize: 10, fill: "rgb(239, 68, 68)" }}
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        {data.length > 0 && (
          <p className="mt-1 text-[10px] text-muted-foreground">
            {data.length} observations · synthetic-anchored on dominant macro driver
            {data[data.length - 1] && (
              <>
                {" "}· latest {data[data.length - 1].date} = {data[data.length - 1].value.toFixed(2)}
                {kpi.unit === "percent" ? "%" : ""}
              </>
            )}
          </p>
        )}
      </div>

      {/* Constituent KRIs (parent → child mapping) */}
      {kpi.composition_kind === "aggregate_of_micros" && (kpi.constituent_kris?.length ?? 0) > 0 && (
        <div className="border-t border-border p-5">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Composed of {kpi.constituent_kris!.length} per-product KRIs
          </h3>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {kpi.constituent_kris!.map((kri) => (
              <li
                key={kri.slug}
                className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-foreground">{kri.name}</span>
                  {kri.category && (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                      {kri.category}
                    </span>
                  )}
                </div>
                <code className="mt-0.5 block text-[10px] text-muted-foreground">{kri.slug}</code>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[10px] text-muted-foreground">
            This KPI rolls up these per-product KRIs. Use the segment filter to slice by product.
          </p>
        </div>
      )}

      {/* Elasticities */}
      <div className="border-t border-border p-5">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          What drives this KPI
        </h3>
        {(elasticities?.length ?? 0) === 0 ? (
          <p className="text-xs text-muted-foreground">No macro elasticities seeded.</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {elasticities!.map((e) => {
              const sign = e.elasticity_curated >= 0 ? "+" : "";
              return (
                <li key={e.macro_code} className="px-3 py-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-foreground text-sm">{e.macro_name}</span>
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                          {e.macro_code}
                        </span>
                        {e.lag_months > 0 && (
                          <span className="text-[10px] text-muted-foreground">lag {e.lag_months}m</span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                        {e.rationale}
                      </p>
                      {e.literature_ref && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[10px] text-muted-foreground/80">
                          <BookOpen className="h-2.5 w-2.5" />
                          {e.literature_ref}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <div
                        className={
                          e.elasticity_curated >= 0
                            ? "text-base font-bold tabular-nums text-red-600 dark:text-red-400"
                            : "text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400"
                        }
                      >
                        {sign}
                        {e.elasticity_curated}
                      </div>
                      <div className="text-[9px] text-muted-foreground">elasticity</div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

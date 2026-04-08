"use client";

import { useEffect } from "react";
import { useKRIStore } from "@/stores/useKRIStore";
import { useContextStore } from "@/stores/useContextStore";
import { Activity, AlertTriangle, CheckCircle2, XCircle } from "lucide-react";

function titleCase(slug: string): string {
  return slug
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function statusLabel(status: string): { text: string; className: string } {
  switch (status) {
    case "green":
      return { text: "Within Appetite", className: "text-green-600 dark:text-green-400" };
    case "amber":
      return { text: "Approaching Limit", className: "text-amber-600 dark:text-amber-400" };
    case "red":
      return { text: "Breach \u2014 Action Required", className: "text-red-600 dark:text-red-400" };
    default:
      return { text: "No Data", className: "text-muted-foreground" };
  }
}

function statusIcon(status: string) {
  switch (status) {
    case "green":
      return <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400" />;
    case "amber":
      return <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />;
    case "red":
      return <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />;
    default:
      return <Activity className="h-4 w-4 text-muted-foreground" />;
  }
}

const trafficLightColor: Record<string, string> = {
  green: "bg-green-500",
  amber: "bg-amber-500",
  red: "bg-red-500",
  unknown: "bg-gray-400",
};

interface KRIItem {
  id: string;
  domain_slug: string;
  domain_name: string;
  variable_slug: string;
  green_max: number;
  amber_max: number;
  current_value: number | null;
  unit: string;
  status: "green" | "amber" | "red" | "unknown";
  signal_count: number;
  last_updated: string | null;
}

function KRICard({ item }: { item: KRIItem }) {
  const { text, className } = statusLabel(item.status);
  const scaleMax = item.amber_max * 1.3;

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
      {/* Header row */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-foreground">
            {titleCase(item.variable_slug)}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{item.domain_name}</p>
        </div>
        {/* Traffic light */}
        <div
          className={`h-5 w-5 shrink-0 rounded-full shadow-inner ${trafficLightColor[item.status] || trafficLightColor.unknown}`}
        />
      </div>

      {/* Current value */}
      <div className="mt-4 flex items-baseline gap-1.5">
        <span className="text-2xl font-bold tabular-nums text-foreground">
          {item.current_value != null ? item.current_value : "\u2014"}
        </span>
        <span className="text-sm text-muted-foreground">{item.unit}</span>
      </div>

      {/* Threshold bar */}
      <div className="mt-3">
        <div className="mb-1 flex justify-between text-[10px] text-muted-foreground">
          <span>0</span>
          <span>Green &le; {item.green_max}</span>
          <span>Amber &le; {item.amber_max}</span>
        </div>
        <div className="relative h-3 w-full overflow-hidden rounded-full bg-red-500/20">
          <div
            className="absolute h-full bg-amber-500/30"
            style={{ width: `${(item.amber_max / scaleMax) * 100}%` }}
          />
          <div
            className="absolute h-full bg-green-500/40"
            style={{ width: `${(item.green_max / scaleMax) * 100}%` }}
          />
          {item.current_value != null && (
            <div
              className="absolute top-0 h-full w-0.5 bg-foreground"
              style={{ left: `${Math.min((item.current_value / scaleMax) * 100, 100)}%` }}
            />
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="mt-4 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          {statusIcon(item.status)}
          <span className={`text-xs font-medium ${className}`}>{text}</span>
        </div>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          {item.signal_count} signal{item.signal_count !== 1 ? "s" : ""} this week
        </span>
      </div>
    </div>
  );
}

export default function RiskAppetitePage() {
  const { items, loading, error, fetchStatus } = useKRIStore();
  const { selectedDomain } = useContextStore();

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus, selectedDomain]);

  // Group items by domain when no domain is selected
  const grouped = items.reduce<Record<string, KRIItem[]>>((acc, item) => {
    const key = item.domain_name || item.domain_slug;
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Risk Appetite Monitor</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Track key risk indicators against defined thresholds across all domains.
        </p>
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && items.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-20 text-center">
          <Activity className="mb-3 h-10 w-10 text-muted-foreground/50" />
          <p className="text-sm font-medium text-muted-foreground">No KRI data available</p>
          <p className="mt-1 text-xs text-muted-foreground/70">
            Configure risk indicators to start monitoring.
          </p>
        </div>
      )}

      {/* KRI cards grouped by domain */}
      {!loading && !error && items.length > 0 && (
        <>
          {selectedDomain ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <KRICard key={item.id} item={item} />
              ))}
            </div>
          ) : (
            Object.entries(grouped).map(([domain, domainItems]) => (
              <div key={domain}>
                <h2 className="mb-3 text-lg font-semibold text-foreground">{domain}</h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {domainItems.map((item) => (
                    <KRICard key={item.id} item={item} />
                  ))}
                </div>
              </div>
            ))
          )}
        </>
      )}
    </div>
  );
}

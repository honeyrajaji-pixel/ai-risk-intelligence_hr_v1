"use client";

import { useEffect, useState } from "react";
import { useKRIStore, KRIItem } from "@/stores/useKRIStore";
import { useContextStore } from "@/stores/useContextStore";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Pencil,
  Check,
  X,
} from "lucide-react";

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
      return { text: "Breach — Action Required", className: "text-red-600 dark:text-red-400" };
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

/* ------------------------------------------------------------------ */
/*  Editable number input                                              */
/* ------------------------------------------------------------------ */
function EditableValue({
  value,
  unit,
  onSave,
  label,
}: {
  value: number | null;
  unit: string;
  onSave: (v: number) => void;
  label: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const startEdit = () => {
    setDraft(value != null ? String(value) : "");
    setEditing(true);
  };

  const save = () => {
    const parsed = parseFloat(draft);
    if (!isNaN(parsed)) {
      onSave(parsed);
    }
    setEditing(false);
  };

  const cancel = () => setEditing(false);

  if (editing) {
    return (
      <div className="flex items-center gap-1">
        <input
          type="number"
          step="any"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") cancel();
          }}
          className="w-20 rounded border border-border bg-background px-2 py-0.5 text-sm tabular-nums text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          autoFocus
        />
        <button onClick={save} className="rounded p-0.5 hover:bg-accent" title="Save">
          <Check className="h-3.5 w-3.5 text-green-600" />
        </button>
        <button onClick={cancel} className="rounded p-0.5 hover:bg-accent" title="Cancel">
          <X className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
      </div>
    );
  }

  return (
    <button
      onClick={startEdit}
      className="group inline-flex items-center gap-1 rounded px-1 py-0.5 transition-colors hover:bg-accent"
      title={`Edit ${label}`}
    >
      <span className="text-sm tabular-nums text-foreground">
        {value != null ? value : "—"}
      </span>
      <span className="text-xs text-muted-foreground">{unit}</span>
      <Pencil className="h-3 w-3 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  KRI Card                                                           */
/* ------------------------------------------------------------------ */
function KRICard({ item }: { item: KRIItem }) {
  const { updateValue, updateThreshold } = useKRIStore();
  const { text, className } = statusLabel(item.status);
  const higherIsBetter = item.direction === "higher_is_better";

  // Operator that describes each threshold:
  //   higher_is_worse  → "Green ≤ X" (stay below to be green)
  //   higher_is_better → "Green ≥ X" (stay above to be green)
  const operator = higherIsBetter ? "\u2265" : "\u2264";

  // Scale always extends to 1.3x the larger of the two thresholds so the
  // bar has headroom regardless of which direction the KRI runs.
  const scaleMax = Math.max(item.green_max, item.amber_max) * 1.3;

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

      {/* Current value - editable */}
      <div className="mt-4">
        <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          Current Value
        </p>
        <EditableValue
          value={item.current_value}
          unit={item.unit}
          label="current value"
          onSave={(v) => updateValue(item.variable_slug, item.domain_slug, v)}
        />
      </div>

      {/* Threshold bands - editable */}
      <div className="mt-3 flex gap-4">
        <div>
          <p className="text-[10px] text-muted-foreground">Green {operator}</p>
          <EditableValue
            value={item.green_max}
            unit=""
            label="green threshold"
            onSave={(v) => updateThreshold(item.id, { green_max: v })}
          />
        </div>
        <div>
          <p className="text-[10px] text-muted-foreground">Amber {operator}</p>
          <EditableValue
            value={item.amber_max}
            unit=""
            label="amber threshold"
            onSave={(v) => updateThreshold(item.id, { amber_max: v })}
          />
        </div>
      </div>

      {/* Threshold bar.
          higher_is_worse  (green→amber→red left→right): amber < green_max and amber_max,
                                                         red above amber_max.
          higher_is_better (red→amber→green left→right): red below amber_max,
                                                         amber between amber_max..green_max,
                                                         green above green_max. */}
      <div className="mt-3">
        {higherIsBetter ? (
          <div className="relative h-3 w-full overflow-hidden rounded-full bg-red-500/20">
            {/* Amber zone: from amber_max to green_max (left-to-right fill, then green layered on top) */}
            <div
              className="absolute h-full bg-amber-500/30"
              style={{
                left: `${(item.amber_max / scaleMax) * 100}%`,
                width: `${((item.green_max - item.amber_max) / scaleMax) * 100}%`,
              }}
            />
            {/* Green zone: everything at or above green_max */}
            <div
              className="absolute h-full bg-green-500/40"
              style={{
                left: `${(item.green_max / scaleMax) * 100}%`,
                right: 0,
              }}
            />
            {item.current_value != null && (
              <div
                className="absolute top-0 h-full w-0.5 bg-foreground"
                style={{ left: `${Math.min((item.current_value / scaleMax) * 100, 100)}%` }}
              />
            )}
          </div>
        ) : (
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
        )}
      </div>

      {/* Footer */}
      <div className="mt-4 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          {statusIcon(item.status)}
          <span className={`text-xs font-medium ${className}`}>{text}</span>
        </div>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          {item.signal_count} risk{item.signal_count !== 1 ? "s" : ""} this week
        </span>
      </div>

      {/* Last updated */}
      {item.last_updated && (
        <p className="mt-2 text-[10px] text-muted-foreground/60">
          Updated: {new Date(item.last_updated).toLocaleDateString()}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */
export default function RiskAppetitePage() {
  const { items, loading, recalculating, error, lastRecalculate, fetchStatus, recalculate } =
    useKRIStore();
  const { selectedDomain } = useContextStore();
  const [showRecalcResult, setShowRecalcResult] = useState(false);
  const [lookbackDays, setLookbackDays] = useState(30);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus, selectedDomain]);

  useEffect(() => {
    if (lastRecalculate) {
      setShowRecalcResult(true);
      const timer = setTimeout(() => setShowRecalcResult(false), 5000);
      return () => clearTimeout(timer);
    }
  }, [lastRecalculate]);

  // Group items by domain when no domain is selected
  const grouped = items.reduce<Record<string, KRIItem[]>>((acc, item) => {
    const key = item.domain_name || item.domain_slug;
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});

  // Summary stats
  const totalRed = items.filter((i) => i.status === "red").length;
  const totalAmber = items.filter((i) => i.status === "amber").length;
  const totalGreen = items.filter((i) => i.status === "green").length;
  const totalNoData = items.filter((i) => i.status === "unknown").length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Risk Appetite Monitor</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track key risk indicators against defined thresholds. Values are computed from
            processed risks or manually set.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <select
            value={lookbackDays}
            onChange={(e) => setLookbackDays(Number(e.target.value))}
            className="rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground shadow-sm"
          >
            <option value={7}>7 days</option>
            <option value={14}>14 days</option>
            <option value={30}>30 days</option>
            <option value={60}>60 days</option>
            <option value={90}>90 days</option>
            <option value={180}>180 days</option>
            <option value={365}>All time</option>
          </select>
          <button
            onClick={() => recalculate(lookbackDays)}
            disabled={recalculating}
            className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-accent disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${recalculating ? "animate-spin" : ""}`} />
            {recalculating ? "Recalculating..." : "Recalculate from Risks"}
          </button>
        </div>
      </div>

      {/* Recalculate result toast */}
      {showRecalcResult && lastRecalculate && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 dark:border-green-800 dark:bg-green-950/30 dark:text-green-300">
          Recalculated {lastRecalculate.updated} KRIs from{" "}
          {lastRecalculate.total_risks_analyzed} risks ({lastRecalculate.lookback_days}
          -day lookback). {lastRecalculate.unchanged} unchanged.
        </div>
      )}

      {/* Summary bar */}
      {!loading && items.length > 0 && (
        <div className="grid grid-cols-4 gap-3">
          <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
            <div className="h-3 w-3 rounded-full bg-red-500" />
            <div>
              <p className="text-lg font-bold text-foreground">{totalRed}</p>
              <p className="text-[10px] text-muted-foreground">Breached</p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
            <div className="h-3 w-3 rounded-full bg-amber-500" />
            <div>
              <p className="text-lg font-bold text-foreground">{totalAmber}</p>
              <p className="text-[10px] text-muted-foreground">Approaching</p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
            <div className="h-3 w-3 rounded-full bg-green-500" />
            <div>
              <p className="text-lg font-bold text-foreground">{totalGreen}</p>
              <p className="text-[10px] text-muted-foreground">Within Appetite</p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
            <div className="h-3 w-3 rounded-full bg-gray-400" />
            <div>
              <p className="text-lg font-bold text-foreground">{totalNoData}</p>
              <p className="text-[10px] text-muted-foreground">No Data</p>
            </div>
          </div>
        </div>
      )}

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

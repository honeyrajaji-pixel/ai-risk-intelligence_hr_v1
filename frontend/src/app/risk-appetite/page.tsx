"use client";

/**
 * Unified Risk Appetite Monitor.
 *
 * Phase F+: portfolio KPIs and per-product KRIs were already wired as
 * parent → child via `domain_micro_variables.composes_kpi_slug` and
 * `retail_kpis.composition_kind = aggregate_of_micros`. This page reflects
 * that hierarchy in the UI so analysts don't have to flip between two
 * dashboards for the same book.
 *
 * Layout:
 *   ── Header (title + KPI/KRI tallies + lookback + Recalculate-from-Risks)
 *   ── For retail vertical:
 *      ── Segment selector (collapsible — only filters KPI values)
 *      ── KPI groups (Acquisition / Performance / Arrears / NPL / Recovery
 *         / Profitability). Each KPI card expands inline to show its
 *         constituent KRIs (editable) and a "Full detail" button that opens
 *         the existing side-panel drill-down (chart + macro elasticities).
 *      ── Behavioural / Leading KRIs — the KRIs that have no parent KPI
 *         (mortgage_pti, mortgage_ltv_migration, unsecured_dsti,
 *         card_revolver_rate, card_spend_velocity).
 *   ── For other verticals (e.g. insurance):
 *      ── Plain KRI grid grouped by domain (preserves the pre-merge layout).
 */

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Pencil,
  Check,
  X,
  ChevronDown,
  ChevronUp,
  Gauge,
  Layers,
  TrendingUp,
  TrendingDown,
  Sparkles,
  Eye,
} from "lucide-react";
import { useKRIStore, type KRIItem } from "@/stores/useKRIStore";
import { useContextStore } from "@/stores/useContextStore";
import {
  useRetailKPIStore,
  type RetailKPI,
  type KPILatest,
  type Band,
} from "@/stores/useRetailKPIStore";
import { SegmentSelector } from "@/components/retail-kpi/SegmentSelector";
import { KPIDrilldown } from "@/components/retail-kpi/KPIDrilldown";
import { cn } from "@/lib/utils";

// ─── shared helpers ──────────────────────────────────────────────────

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

const KPI_BAND_STYLES: Record<Band, { chip: string; bar: string; ring: string }> = {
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

function fmtKPIValue(v: number, unit: string): string {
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
  return "";
}

// Phase 9 — five-bucket category model. Order follows the credit-book
// journey: acquire → early stress → default → recover → capitalise.
const KPI_CATEGORY_ORDER = [
  "Customer Acquisition",
  "Early Risk Indicators",
  "Default Risk",
  "Collections and Recovery",
  "Capital and Provisioning",
];

const KPI_CATEGORY_DESCRIPTIONS: Record<string, string> = {
  "Customer Acquisition":     "Applications, approvals, take-up, portfolio volume growth.",
  "Early Risk Indicators":    "First-payment defaults, 30/60 DPD — early-stage delinquency signals.",
  "Default Risk":             "90+ DPD, NPL ratio, loan-loss ratio — confirmed default outcomes.",
  "Collections and Recovery": "Cures back to performing, debt-counselling inflows.",
  "Capital and Provisioning": "ECL coverage, cost-to-income, return on risk capital.",
};

// ─── EditableValue (preserved from prior page) ───────────────────────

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
    if (!isNaN(parsed)) onSave(parsed);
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

// ─── KRICard (preserved — full-fat editable card) ────────────────────

function KRICard({ item }: { item: KRIItem }) {
  const { updateValue, updateThreshold } = useKRIStore();
  const { text, className } = statusLabel(item.status);
  const higherIsBetter = item.direction === "higher_is_better";

  const operator = higherIsBetter ? "≥" : "≤";
  const scaleMax = Math.max(item.green_max, item.amber_max) * 1.3;

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-foreground">
            {titleCase(item.variable_slug)}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{item.domain_name}</p>
        </div>
        <div
          className={`h-5 w-5 shrink-0 rounded-full shadow-inner ${trafficLightColor[item.status] || trafficLightColor.unknown}`}
        />
      </div>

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

      <div className="mt-3">
        {higherIsBetter ? (
          <div className="relative h-3 w-full overflow-hidden rounded-full bg-red-500/20">
            <div
              className="absolute h-full bg-amber-500/30"
              style={{
                left: `${(item.amber_max / scaleMax) * 100}%`,
                width: `${((item.green_max - item.amber_max) / scaleMax) * 100}%`,
              }}
            />
            <div
              className="absolute h-full bg-green-500/40"
              style={{ left: `${(item.green_max / scaleMax) * 100}%`, right: 0 }}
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

      <div className="mt-4 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          {statusIcon(item.status)}
          <span className={`text-xs font-medium ${className}`}>{text}</span>
        </div>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          {item.signal_count} risk{item.signal_count !== 1 ? "s" : ""} this week
        </span>
      </div>

      {item.last_updated && (
        <p className="mt-2 text-[10px] text-muted-foreground/60">
          Updated: {new Date(item.last_updated).toLocaleDateString()}
        </p>
      )}
    </div>
  );
}

// ─── KRICompactRow — slim variant for inline use inside KPI expansions ─

function KRICompactRow({ item }: { item: KRIItem }) {
  const { updateValue, updateThreshold } = useKRIStore();
  const higherIsBetter = item.direction === "higher_is_better";
  const operator = higherIsBetter ? "≥" : "≤";
  const scaleMax = Math.max(item.green_max, item.amber_max) * 1.3;

  return (
    <div className="rounded-md border border-border bg-card/60 p-3">
      <div className="flex items-start justify-between gap-2">
        <h4 className="truncate text-xs font-semibold text-foreground" title={titleCase(item.variable_slug)}>
          {titleCase(item.variable_slug)}
        </h4>
        <div
          className={`h-3 w-3 shrink-0 rounded-full ${trafficLightColor[item.status] || trafficLightColor.unknown}`}
        />
      </div>

      <div className="mt-2 flex items-baseline justify-between gap-2 text-[11px]">
        <div className="flex items-baseline gap-1">
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">now</span>
          <EditableValue
            value={item.current_value}
            unit={item.unit}
            label="current value"
            onSave={(v) => updateValue(item.variable_slug, item.domain_slug, v)}
          />
        </div>
        <div className="flex gap-2 text-[10px] text-muted-foreground">
          <span title="Green threshold">G{operator}
            <EditableValue
              value={item.green_max}
              unit=""
              label="green threshold"
              onSave={(v) => updateThreshold(item.id, { green_max: v })}
            />
          </span>
          <span title="Amber threshold">A{operator}
            <EditableValue
              value={item.amber_max}
              unit=""
              label="amber threshold"
              onSave={(v) => updateThreshold(item.id, { amber_max: v })}
            />
          </span>
        </div>
      </div>

      {/* Threshold bar — same logic as KRICard, compressed */}
      <div className="mt-2">
        {higherIsBetter ? (
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-red-500/20">
            <div
              className="absolute h-full bg-amber-500/30"
              style={{
                left: `${(item.amber_max / scaleMax) * 100}%`,
                width: `${((item.green_max - item.amber_max) / scaleMax) * 100}%`,
              }}
            />
            <div
              className="absolute h-full bg-green-500/40"
              style={{ left: `${(item.green_max / scaleMax) * 100}%`, right: 0 }}
            />
            {item.current_value != null && (
              <div
                className="absolute top-0 h-full w-0.5 bg-foreground"
                style={{ left: `${Math.min((item.current_value / scaleMax) * 100, 100)}%` }}
              />
            )}
          </div>
        ) : (
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-red-500/20">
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
    </div>
  );
}

// ─── KPIPanel — KPI card + expansion with constituent KRIs ──────────

function KPIPanel({
  kpi,
  latest,
  constituentItems,
  onOpenDetail,
}: {
  kpi: RetailKPI;
  latest: KPILatest | null;
  constituentItems: KRIItem[];
  onOpenDetail: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const DirectionIcon = kpi.direction === "higher_is_better" ? TrendingUp : TrendingDown;
  const style = latest ? KPI_BAND_STYLES[latest.band] : null;

  const positionPct = useMemo(() => {
    if (!latest) return 0;
    const span = kpi.max_acceptable - kpi.min_acceptable;
    if (span === 0) return 0.5;
    return Math.max(0, Math.min(1, (latest.value - kpi.min_acceptable) / span));
  }, [kpi.max_acceptable, kpi.min_acceptable, latest]);

  const hasConstituents =
    kpi.composition_kind === "aggregate_of_micros" && (kpi.constituent_kris?.length ?? 0) > 0;

  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card transition-shadow hover:shadow-sm",
        style?.ring && `ring-1 ring-inset ${style.ring}`,
      )}
    >
      {/* Card head — click to expand */}
      <button
        onClick={() => setExpanded((e) => !e)}
        className="flex w-full flex-col gap-2 p-4 text-left"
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
            {hasConstituents && (
              <span
                className="rounded-full bg-violet-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-violet-700 dark:text-violet-400 ring-1 ring-inset ring-violet-500/30 tabular-nums"
                title={`Composed of ${kpi.constituent_kris!.length} per-product KRIs`}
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
            {expanded ? (
              <ChevronUp className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            )}
          </div>
        </div>

        {latest ? (
          <>
            <div className="flex items-baseline gap-1">
              <span className="text-2xl font-bold leading-none tabular-nums text-foreground">
                {fmtKPIValue(latest.value, kpi.unit)}
              </span>
              <span className="text-xs text-muted-foreground">{unitSuffix(kpi.unit)}</span>
            </div>
            <div className="space-y-1">
              <div className="relative h-1.5 w-full rounded-full bg-muted">
                <div
                  className={cn("absolute top-0 h-1.5 w-2 rounded-full ring-2 ring-card", style?.bar)}
                  style={{ left: `calc(${positionPct * 100}% - 4px)` }}
                />
              </div>
              <div className="flex justify-between text-[9px] tabular-nums text-muted-foreground">
                <span>
                  {fmtKPIValue(kpi.min_acceptable, kpi.unit)}
                  {unitSuffix(kpi.unit)}
                </span>
                <span>
                  {fmtKPIValue(kpi.max_acceptable, kpi.unit)}
                  {unitSuffix(kpi.unit)}
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-1.5 rounded-md border border-dashed border-border bg-muted/30 px-2 py-2 text-[10px] text-muted-foreground">
            <Eye className="h-3 w-3" />
            No observations for this segment
          </div>
        )}
      </button>

      {/* Expansion: constituent KRIs + Open detail link */}
      {expanded && (
        <div className="border-t border-border bg-muted/20 p-4">
          {hasConstituents ? (
            constituentItems.length > 0 ? (
              <>
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Constituent KRIs ({constituentItems.length})
                  </h4>
                  <span className="text-[10px] text-muted-foreground/80">
                    Editable — values + thresholds save instantly
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {constituentItems.map((item) => (
                    <KRICompactRow key={item.id} item={item} />
                  ))}
                </div>
              </>
            ) : (
              <div className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-3 text-[11px] text-muted-foreground">
                This KPI is composed of {kpi.constituent_kris!.length} KRIs, but their values
                haven&apos;t been recorded for the active domain yet. Use{" "}
                <strong>Recalculate from Risks</strong> above or seed them via the data import.
              </div>
            )
          ) : (
            <div className="text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Sparkles className="h-3 w-3" />
                Direct-signal KPI (no constituent KRIs).
              </span>{" "}
              Use the chart for time-series and macro driver details.
            </div>
          )}
          <div className="mt-3 flex justify-end">
            <button
              onClick={onOpenDetail}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
            >
              <Eye className="h-3 w-3" />
              View full detail (history + macro drivers)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Tally pill ──────────────────────────────────────────────────────

function TallyPill({
  tone,
  count,
  label,
}: {
  tone: "emerald" | "amber" | "red" | "muted";
  count: number;
  label: string;
}) {
  const styles = {
    emerald: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/30 dark:text-emerald-400",
    amber: "bg-amber-500/10 text-amber-700 ring-amber-500/30 dark:text-amber-400",
    red: "bg-red-500/10 text-red-600 ring-red-500/30 dark:text-red-400",
    muted: "bg-muted text-muted-foreground ring-border",
  }[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset tabular-nums",
        styles,
      )}
    >
      <span className="font-bold">{count}</span>
      <span className="opacity-80">{label}</span>
    </span>
  );
}

// ─── Page ────────────────────────────────────────────────────────────

export default function RiskAppetitePage() {
  const {
    items,
    loading: kriLoading,
    recalculating,
    error,
    lastRecalculate,
    fetchStatus,
    recalculate,
  } = useKRIStore();
  const { selectedDomain, selectedVertical } = useContextStore();

  // KPI store — only used for retail vertical, but loading is idempotent.
  const catalogue = useRetailKPIStore((s) => s.catalogue);
  const latestBySlug = useRetailKPIStore((s) => s.latestBySlug);
  const segment = useRetailKPIStore((s) => s.segment);
  const refreshKey = useRetailKPIStore((s) => s.refreshKey);
  const fetchCatalogue = useRetailKPIStore((s) => s.fetchCatalogue);
  const setSegment = useRetailKPIStore((s) => s.setSegment);
  const fetchLatestAll = useRetailKPIStore((s) => s.fetchLatestAll);

  const [showRecalcResult, setShowRecalcResult] = useState(false);
  const [lookbackDays, setLookbackDays] = useState(30);
  const [segmentOpen, setSegmentOpen] = useState(false);
  const [openKPISlug, setOpenKPISlug] = useState<string | null>(null);

  const isRetail = selectedVertical === "retail_banking";

  // Fetch KRI status (all verticals)
  useEffect(() => {
    fetchStatus();
  }, [fetchStatus, selectedDomain]);

  // Fetch KPI catalogue once for retail
  useEffect(() => {
    if (isRetail) fetchCatalogue();
  }, [isRetail, fetchCatalogue]);

  // Refresh KPI latest values whenever the catalogue or segment changes
  useEffect(() => {
    if (isRetail && catalogue) fetchLatestAll();
  }, [isRetail, catalogue, refreshKey, fetchLatestAll]);

  // Toast on recalculate
  useEffect(() => {
    if (lastRecalculate) {
      setShowRecalcResult(true);
      const timer = setTimeout(() => setShowRecalcResult(false), 5000);
      return () => clearTimeout(timer);
    }
  }, [lastRecalculate]);

  // KRI groupings + slug → item index
  const kriBySlug = useMemo(() => {
    const m: Record<string, KRIItem> = {};
    items.forEach((it) => (m[it.variable_slug] = it));
    return m;
  }, [items]);

  const groupedKRIs = useMemo(() => {
    return items.reduce<Record<string, KRIItem[]>>((acc, item) => {
      const key = item.domain_name || item.domain_slug;
      if (!acc[key]) acc[key] = [];
      acc[key].push(item);
      return acc;
    }, {});
  }, [items]);

  // KPI groupings (retail only)
  const groupedKPIs = useMemo(() => {
    const out: Record<string, RetailKPI[]> = {};
    if (!catalogue) return out;
    for (const kpi of catalogue.kpis) {
      (out[kpi.category_group] = out[kpi.category_group] || []).push(kpi);
    }
    return out;
  }, [catalogue]);

  // Set of KRI slugs that are constituents of some KPI — used to identify
  // the "behavioural / leading" KRIs that don't roll up anywhere.
  const constituentKRISlugs = useMemo(() => {
    const s = new Set<string>();
    if (!catalogue) return s;
    catalogue.kpis.forEach((kpi) => {
      kpi.constituent_kris?.forEach((c) => s.add(c.slug));
    });
    return s;
  }, [catalogue]);

  const behaviouralKRIs = useMemo(() => {
    if (!isRetail) return [];
    return items.filter((it) => !constituentKRISlugs.has(it.variable_slug));
  }, [isRetail, items, constituentKRISlugs]);

  // KRI tally
  const kriTally = {
    red: items.filter((i) => i.status === "red").length,
    amber: items.filter((i) => i.status === "amber").length,
    green: items.filter((i) => i.status === "green").length,
    noData: items.filter((i) => i.status === "unknown").length,
  };

  // KPI tally
  const kpiTally = useMemo(() => {
    const t = { green: 0, amber: 0, red: 0, missing: 0 };
    Object.values(latestBySlug).forEach((v) => {
      if (!v) t.missing += 1;
      else t[v.band] += 1;
    });
    return t;
  }, [latestBySlug]);

  const openKPI = openKPISlug ? catalogue?.kpis.find((k) => k.slug === openKPISlug) ?? null : null;
  const activeSegmentCount = Object.values(segment).filter(Boolean).length;
  const loading = kriLoading && items.length === 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <Gauge className="h-6 w-6" />
            Risk Appetite Monitor
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isRetail
              ? "Portfolio KPIs with their constituent KRIs — one view of where the book is and what's driving each band."
              : "Track key risk indicators against defined thresholds. Values are computed from processed risks or manually set."}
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
          Recalculated {lastRecalculate.updated} KRIs from {lastRecalculate.total_risks_analyzed} risks
          ({lastRecalculate.lookback_days}-day lookback). {lastRecalculate.unchanged} unchanged.
        </div>
      )}

      {/* Tallies — KPI tally surfaced for retail, KRI tally always */}
      {!loading && (isRetail || items.length > 0) && (
        <div
          className={cn(
            "grid gap-3",
            isRetail ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1",
          )}
        >
          {isRetail && (
            <div className="rounded-lg border border-border bg-card p-4">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Portfolio KPIs
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {catalogue?.kpis.length ?? 0} tracked
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <TallyPill tone="emerald" count={kpiTally.green} label="green" />
                <TallyPill tone="amber" count={kpiTally.amber} label="amber" />
                <TallyPill tone="red" count={kpiTally.red} label="red" />
                {kpiTally.missing > 0 && (
                  <TallyPill tone="muted" count={kpiTally.missing} label="no data" />
                )}
              </div>
            </div>
          )}
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Per-product KRIs
              </span>
              <span className="text-[10px] text-muted-foreground">{items.length} tracked</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <TallyPill tone="red" count={kriTally.red} label="breached" />
              <TallyPill tone="amber" count={kriTally.amber} label="approaching" />
              <TallyPill tone="emerald" count={kriTally.green} label="within" />
              {kriTally.noData > 0 && (
                <TallyPill tone="muted" count={kriTally.noData} label="no data" />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Segment selector (retail only, collapsible) */}
      {isRetail && catalogue && (
        <div>
          <button
            onClick={() => setSegmentOpen((o) => !o)}
            className="flex w-full items-center justify-between rounded-lg border border-border bg-card px-4 py-3 text-left hover:bg-accent/30"
          >
            <div>
              <div className="text-sm font-semibold text-foreground">Segment filter</div>
              <div className="text-[11px] text-muted-foreground">
                {activeSegmentCount === 0
                  ? "Showing aggregate (book-level) KPIs"
                  : `Active: ${activeSegmentCount} dimension${activeSegmentCount === 1 ? "" : "s"} — values reflect this slice`}
              </div>
            </div>
            {segmentOpen ? (
              <ChevronUp className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            )}
          </button>
          {segmentOpen && (
            <div className="mt-2">
              <SegmentSelector segment={segment} onChange={setSegment} />
            </div>
          )}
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

      {/* Empty state — only when no KRIs AND (not retail OR no KPIs) */}
      {!loading && !error && items.length === 0 && !(isRetail && (catalogue?.kpis.length ?? 0) > 0) && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-20 text-center">
          <Activity className="mb-3 h-10 w-10 text-muted-foreground/50" />
          <p className="text-sm font-medium text-muted-foreground">No KRI data available</p>
          <p className="mt-1 text-xs text-muted-foreground/70">
            Configure risk indicators to start monitoring.
          </p>
        </div>
      )}

      {/* Retail layout: KPIs grouped by category, then Behavioural KRIs */}
      {!loading && !error && isRetail && catalogue && (
        <>
          {KPI_CATEGORY_ORDER.map((category) => {
            const kpis = groupedKPIs[category];
            if (!kpis || kpis.length === 0) return null;
            return (
              <section key={category} className="space-y-2">
                <div className="flex items-center gap-2">
                  <Layers className="h-3.5 w-3.5 text-muted-foreground" />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {category}
                  </h2>
                  <span className="text-[11px] text-muted-foreground/80">
                    · {KPI_CATEGORY_DESCRIPTIONS[category]}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {kpis
                    .slice()
                    .sort((a, b) => a.display_order - b.display_order)
                    .map((kpi) => {
                      const constituents = (kpi.constituent_kris ?? [])
                        .map((c) => kriBySlug[c.slug])
                        .filter((it): it is KRIItem => !!it);
                      return (
                        <KPIPanel
                          key={kpi.slug}
                          kpi={kpi}
                          latest={latestBySlug[kpi.slug] ?? null}
                          constituentItems={constituents}
                          onOpenDetail={() => setOpenKPISlug(kpi.slug)}
                        />
                      );
                    })}
                </div>
              </section>
            );
          })}

          {behaviouralKRIs.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Behavioural / Leading KRIs
                </h2>
                <span className="text-[11px] text-muted-foreground/80">
                  · Per-product signals that don&apos;t roll up into a single KPI — track on their own.
                </span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {behaviouralKRIs.map((item) => (
                  <KRICard key={item.id} item={item} />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {/* Non-retail layout: KRI grid grouped by domain (preserved) */}
      {!loading && !error && !isRetail && items.length > 0 && (
        <>
          {selectedDomain ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <KRICard key={item.id} item={item} />
              ))}
            </div>
          ) : (
            Object.entries(groupedKRIs).map(([domain, domainItems]) => (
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

      {/* KPI detail side panel (chart + macro elasticities) */}
      {openKPI && <KPIDrilldown kpi={openKPI} onClose={() => setOpenKPISlug(null)} />}
    </div>
  );
}

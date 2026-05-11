"use client";

/**
 * Shared bits for the Risk Briefing route group.
 *
 * Both /risk-briefing/recent-trends and /risk-briefing/clustering pull from
 * the same useBriefingStore() and need the same card components / formatters,
 * so they live here rather than being duplicated across the two pages.
 *
 * This file is private to the route group — Next.js App Router ignores files
 * prefixed with `_` when building the route tree.
 */

import Link from "next/link";
import { useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Minus,
  RefreshCw,
  Target,
  TrendingDown,
  TrendingUp,
  Zap,
} from "lucide-react";
import { useContextStore } from "@/stores/useContextStore";
import Badge from "@/components/shared/Badge";
import { PrismPanel, type MacroImplications } from "@/components/prism/PrismPanel";
import { cn } from "@/lib/utils";

// ─── Helpers ──────────────────────────────────────────────────────────

export function renderNarrative(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

export function formatBriefDate(dateStr: string | null): string {
  if (!dateStr) return "";
  try {
    return new Date(dateStr).toLocaleDateString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return dateStr;
  }
}

export function severityColor(sev: number): string {
  if (sev >= 8) return "bg-red-500";
  if (sev >= 6) return "bg-orange-500";
  if (sev >= 4) return "bg-yellow-500";
  return "bg-green-500";
}

export function severityTextColor(sev: number): string {
  if (sev >= 8) return "text-red-500";
  if (sev >= 6) return "text-orange-500";
  if (sev >= 4) return "text-yellow-500";
  return "text-green-500";
}

function trendIcon(trend: string) {
  if (trend === "escalating")
    return <ArrowUpRight className="h-3.5 w-3.5 text-red-500" />;
  if (trend === "de-escalating")
    return <TrendingDown className="h-3.5 w-3.5 text-green-500" />;
  return <Minus className="h-3 w-3 text-muted-foreground" />;
}

function trendLabel(trend: string) {
  if (trend === "escalating") return "Escalating";
  if (trend === "de-escalating") return "De-escalating";
  return "Stable";
}

// ─── Shared timeframe selector ───────────────────────────────────────

const TIMEFRAME_OPTIONS = [
  { label: "24h", value: 1 },
  { label: "7 Days", value: 7 },
  { label: "14 Days", value: 14 },
  { label: "30 Days", value: 30 },
  { label: "90 Days", value: 90 },
];

export function TimeframeSelector({
  days,
  onChange,
}: {
  days: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted-foreground">Timeframe:</span>
      <div className="flex rounded-lg border border-border overflow-hidden">
        {TIMEFRAME_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            className={`px-3 py-1 text-xs font-medium transition-colors ${
              days === opt.value
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <span className="text-[10px] text-muted-foreground ml-1">
        (click Regenerate to apply)
      </span>
    </div>
  );
}

// ─── Shared Regenerate action button (used in PageHeader.actions) ────

export function RegenerateButton({
  onClick,
  loading,
  label = "Regenerate",
}: {
  onClick: () => void;
  loading: boolean;
  label?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-50"
    >
      <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
      {loading ? "Generating…" : label}
    </button>
  );
}

// ─── Cluster Card ───────────────────────────────────────────────────

const CATEGORY_TO_DOMAIN: Record<string, "retail_banking" | "insurance" | "both"> = {
  credit: "retail_banking",
  fraud: "retail_banking",
  market: "both",
  operational: "both",
  model: "both",
  regulatory: "both",
  climate: "insurance",
  cyber: "both",
};

function domainBadgeForCategory(category: string): { label: string; tone: string } {
  const d = CATEGORY_TO_DOMAIN[category.toLowerCase()];
  if (d === "retail_banking") return { label: "RETAIL", tone: "bg-blue-500/15 text-blue-600 border-blue-500/30" };
  if (d === "insurance") return { label: "INSURANCE", tone: "bg-violet-500/15 text-violet-600 border-violet-500/30" };
  return { label: "BOTH", tone: "bg-muted text-muted-foreground border-border" };
}

export interface Cluster {
  title: string;
  category: string;
  risk_count: number;
  max_severity: number;
  avg_severity?: number;
  severity_trend?: string;
  risk_ids: string[];
  entities: string[];
  regions: string[];
  impact?: string;
  first_seen?: string;
  latest?: string;
  macro_implications?: MacroImplications;
}

export function ClusterCard({
  cluster,
  rank,
}: {
  cluster: Cluster;
  rank: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const selectedRegions = useContextStore((s) => s.selectedRegions);

  const viewRisksUrl = `/risks?ids=${cluster.risk_ids.join(",")}`;
  const showPrism =
    selectedRegions.includes("South Africa") && !!cluster.macro_implications;

  const severityAccent =
    cluster.max_severity >= 8
      ? "before:bg-red-500"
      : cluster.max_severity >= 6
        ? "before:bg-orange-500"
        : cluster.max_severity >= 4
          ? "before:bg-amber-500"
          : "before:bg-emerald-500";

  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_0_rgb(0_0_0/0.03)] transition-[box-shadow,border-color] duration-200",
        "hover:border-border/70 hover:shadow-[0_4px_14px_-6px_rgb(0_0_0/0.08)]",
        "before:absolute before:inset-y-0 before:left-0 before:w-[3px]",
        severityAccent
      )}
    >
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-start gap-3 p-4 pl-5 text-left"
      >
        <div
          className={cn(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
            rank <= 3
              ? `${severityColor(cluster.max_severity)} text-white shadow-sm`
              : "bg-muted text-muted-foreground"
          )}
        >
          {rank}
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <h4 className="text-sm font-semibold text-foreground leading-snug tracking-tight">
            {cluster.title}
          </h4>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Badge variant="default" weight="soft" size="xs">
              {cluster.category}
            </Badge>
            {(() => {
              const d = domainBadgeForCategory(cluster.category);
              return (
                <span
                  className={cn(
                    "rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide",
                    d.tone
                  )}
                >
                  {d.label}
                </span>
              );
            })()}
            <span className="text-[11px] text-muted-foreground">
              <span className="tabular-nums font-medium text-foreground/70">
                {cluster.risk_count}
              </span>{" "}
              signal{cluster.risk_count !== 1 ? "s" : ""}
            </span>
            <span className="text-muted-foreground/40">·</span>
            <span
              className={cn(
                "text-[11px] font-semibold tabular-nums",
                severityTextColor(cluster.max_severity)
              )}
            >
              Severity {cluster.max_severity}/10
            </span>
            {cluster.severity_trend && cluster.severity_trend !== "stable" && (
              <span className="inline-flex items-center gap-0.5">
                {trendIcon(cluster.severity_trend)}
                <span
                  className={cn(
                    "text-[10px] font-medium",
                    cluster.severity_trend === "escalating"
                      ? "text-red-500"
                      : "text-emerald-600"
                  )}
                >
                  {trendLabel(cluster.severity_trend)}
                </span>
              </span>
            )}
          </div>

          {cluster.impact && (
            <p className="text-xs text-muted-foreground">{cluster.impact}</p>
          )}

          <div className="h-1 w-full rounded-full bg-muted">
            <div
              className={`h-1 rounded-full ${severityColor(cluster.max_severity)}`}
              style={{ width: `${Math.min(cluster.max_severity * 10, 100)}%` }}
            />
          </div>
        </div>

        {expanded ? (
          <ChevronUp className="mt-1 h-4 w-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="mt-1 h-4 w-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-border px-4 pb-4 pt-3 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            {cluster.entities.length > 0 && (
              <div>
                <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider mb-1">
                  Affected Entities
                </p>
                <div className="flex flex-wrap gap-1">
                  {cluster.entities.slice(0, 6).map((entity) => (
                    <span
                      key={entity}
                      className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-foreground"
                    >
                      {entity}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {cluster.regions.length > 0 && (
              <div>
                <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider mb-1">
                  Regions
                </p>
                <div className="flex flex-wrap gap-1">
                  {cluster.regions.map((region) => (
                    <span
                      key={region}
                      className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-foreground"
                    >
                      {region}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {cluster.first_seen && (
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <Clock className="h-3 w-3" />
              First seen{" "}
              {new Date(cluster.first_seen).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              })}
              {cluster.latest && cluster.latest !== cluster.first_seen && (
                <>
                  {" "}
                  &mdash; Latest{" "}
                  {new Date(cluster.latest).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  })}
                </>
              )}
            </div>
          )}

          <Link
            href={viewRisksUrl}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/20 transition-colors"
          >
            <Eye className="h-3 w-3" />
            View {cluster.risk_count} Related Risk{cluster.risk_count !== 1 ? "s" : ""}
          </Link>

          {showPrism && cluster.macro_implications && (
            <PrismPanel
              clusterTitle={cluster.title}
              implications={cluster.macro_implications}
              clusterSnapshot={cluster as unknown as Record<string, unknown>}
            />
          )}
        </div>
      )}
    </div>
  );
}

// ─── Trend Card (WoW) ────────────────────────────────────────────────

export function TrendCard({
  category,
  data,
}: {
  category: string;
  data: {
    this_week: number;
    last_week: number;
    change_pct: number;
    direction: string;
  };
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <p className="text-xs font-medium text-muted-foreground mb-2 capitalize">
        {category}
      </p>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xl font-bold text-foreground">{data.this_week}</p>
          <p className="text-[10px] text-muted-foreground">
            vs {data.last_week} last week
          </p>
        </div>
        <div className="flex flex-col items-center gap-0.5">
          {data.direction === "up" ? (
            <TrendingUp className="h-5 w-5 text-red-500" />
          ) : data.direction === "down" ? (
            <TrendingDown className="h-5 w-5 text-green-500" />
          ) : (
            <Minus className="h-4 w-4 text-muted-foreground" />
          )}
          <span
            className={`text-xs font-semibold ${
              data.direction === "up"
                ? "text-red-500"
                : data.direction === "down"
                  ? "text-green-500"
                  : "text-muted-foreground"
            }`}
          >
            {data.change_pct > 0 ? "+" : ""}
            {data.change_pct}%
          </span>
        </div>
      </div>
    </div>
  );
}

// ─── Action Card ─────────────────────────────────────────────────────

export function ActionCard({
  action,
  index: _index,
}: {
  action: {
    urgency: string;
    text: string;
    category?: string;
    severity?: number;
    risk_count?: number;
    risk_ids?: string[];
    cluster_title?: string;
  };
  index: number;
}) {
  const urgencyConfig: Record<
    string,
    { bg: string; border: string; icon: typeof Zap }
  > = {
    URGENT: { bg: "bg-red-500/10", border: "border-red-500/30", icon: Zap },
    REVIEW: { bg: "bg-amber-500/10", border: "border-amber-500/30", icon: Target },
    MONITOR: { bg: "bg-green-500/10", border: "border-green-500/30", icon: Eye },
  };
  const config = urgencyConfig[action.urgency] || urgencyConfig.MONITOR;
  const Icon = config.icon;

  const hasRiskIds = action.risk_ids && action.risk_ids.length > 0;
  const risksUrl = hasRiskIds ? `/risks?ids=${action.risk_ids!.join(",")}` : null;

  return (
    <div className={`rounded-lg border ${config.border} ${config.bg} p-4`}>
      <div className="flex items-start gap-3">
        <div className="mt-0.5">
          <Icon
            className={`h-4 w-4 ${
              action.urgency === "URGENT"
                ? "text-red-500"
                : action.urgency === "REVIEW"
                  ? "text-amber-500"
                  : "text-green-500"
            }`}
          />
        </div>
        <div className="flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <Badge
              variant={
                action.urgency === "URGENT"
                  ? "critical"
                  : action.urgency === "REVIEW"
                    ? "warning"
                    : "resolved"
              }
            >
              {action.urgency}
            </Badge>
            {action.category && (
              <span className="text-[10px] text-muted-foreground uppercase">
                {action.category}
              </span>
            )}
            {action.cluster_title && (
              <span
                className="text-[10px] text-muted-foreground truncate max-w-[280px]"
                title={action.cluster_title}
              >
                · {action.cluster_title}
              </span>
            )}
          </div>
          <p className="text-sm text-foreground leading-relaxed">{action.text}</p>
          {risksUrl && (
            <Link
              href={risksUrl}
              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              <Eye className="h-3 w-3" />
              View related risks
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Shared empty state (no brief yet) ───────────────────────────────

export function EmptyBriefingState({
  onGenerate,
  generating,
  title = "Intelligence Briefing Room",
  description = "Generate an AI-powered intelligence brief that clusters threats, identifies trends, and recommends actions.",
}: {
  onGenerate: () => void;
  generating: boolean;
  title?: string;
  description?: string;
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center space-y-4">
      <div className="rounded-full bg-primary/10 p-4">
        <RefreshCw className="h-10 w-10 text-primary" />
      </div>
      <h2 className="text-xl font-semibold text-foreground">{title}</h2>
      <p className="max-w-md text-center text-sm text-muted-foreground">
        {description}
      </p>
      <button
        onClick={onGenerate}
        disabled={generating}
        className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
      >
        <RefreshCw className={`h-4 w-4 ${generating ? "animate-spin" : ""}`} />
        Generate Brief
      </button>
    </div>
  );
}

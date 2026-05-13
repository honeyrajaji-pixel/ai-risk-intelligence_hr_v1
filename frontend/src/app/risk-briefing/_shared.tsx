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

/** One factor of the 6-component severity rubric, aggregated across a
 *  cluster's member risks. `top_contributors` are the risk_ids that
 *  drove the score highest for this factor. */
export interface ClusterRubricFactor {
  avg: number;
  n: number;
  top_contributors: string[];
  source_mix?: Record<string, number>;
}

export interface ClusterRubricBreakdown {
  category?: ClusterRubricFactor;
  entities?: ClusterRubricFactor;
  sentiment?: ClusterRubricFactor;
  source?: ClusterRubricFactor;
  geo?: ClusterRubricFactor;
  time?: ClusterRubricFactor;
  _summary?: {
    freshness_adj_avg: number;
    final_score_avg: number;
    n_with_breakdown: number;
    n_total: number;
  };
}

export interface Cluster {
  title: string;
  // Phase 1.1 — LLM-generated theme + description. Older briefs may not
  // have these; UI prefers theme_title over title when present.
  theme_title?: string;
  description?: string;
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
  // Phase 1.2 — per-factor severity rubric aggregated across cluster.
  rubric_breakdown?: ClusterRubricBreakdown;
  // Phase 1.4 — per-member fit score (Jaccard with cluster centroid).
  // Keyed by risk_id (string). 1.0 = entities are entirely a subset
  // of the cluster; lower = peripheral.
  fit_scores?: Record<string, number>;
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
          {/* Phase 1.1 — Prefer the LLM-generated theme_title over the
              truncated top-risk-title hack. Falls back gracefully when
              the brief was generated before this feature shipped. */}
          <h4 className="text-sm font-semibold text-foreground leading-snug tracking-tight">
            {cluster.theme_title || cluster.title}
          </h4>
          {cluster.description && (
            <p className="text-[11.5px] leading-relaxed text-muted-foreground">
              {cluster.description}
            </p>
          )}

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
          {/* Phase 1.2 — Severity rubric breakdown. Surfaces WHY the
              cluster scored what it did, by factor, with the top
              contributing risks per factor. Skipped when no member
              risk has a rubric breakdown persisted. */}
          {cluster.rubric_breakdown && (
            <ClusterRubricSection
              breakdown={cluster.rubric_breakdown}
              fitScores={cluster.fit_scores}
            />
          )}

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

// ─── Cluster rubric breakdown (Phase 1.2) ────────────────────────────

const _RUBRIC_FACTOR_LABELS: Record<string, string> = {
  category: "Category",
  entities: "Entities",
  sentiment: "Sentiment",
  source: "Source",
  geo: "Geography",
  time: "Recency",
};

const _RUBRIC_FACTOR_ORDER: Array<keyof ClusterRubricBreakdown> = [
  "category",
  "entities",
  "sentiment",
  "source",
  "geo",
  "time",
];

function _scoreColor(score: number): string {
  if (score >= 8) return "text-red-600 dark:text-red-400";
  if (score >= 6) return "text-orange-600 dark:text-orange-400";
  if (score >= 4) return "text-amber-600 dark:text-amber-400";
  return "text-emerald-600 dark:text-emerald-400";
}

function _scoreBarColor(score: number): string {
  if (score >= 8) return "bg-red-500";
  if (score >= 6) return "bg-orange-500";
  if (score >= 4) return "bg-amber-500";
  return "bg-emerald-500";
}

function _fitLabel(fit: number): { label: string; tone: string } {
  if (fit >= 0.5) return { label: "strong fit", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 ring-emerald-500/30" };
  if (fit >= 0.25) return { label: "moderate fit", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-400 ring-amber-500/30" };
  return { label: "weak fit", tone: "bg-muted text-muted-foreground ring-border" };
}

function ClusterRubricSection({
  breakdown,
  fitScores,
}: {
  breakdown: ClusterRubricBreakdown;
  fitScores?: Record<string, number>;
}) {
  const factors = _RUBRIC_FACTOR_ORDER
    .map((k) => ({ key: k, factor: breakdown[k] }))
    .filter((x): x is { key: keyof ClusterRubricBreakdown; factor: ClusterRubricFactor } => !!x.factor);

  if (factors.length === 0) return null;

  const summary = breakdown._summary;
  const fitValues = fitScores ? Object.values(fitScores) : [];
  const strongFitCount = fitValues.filter((f) => f >= 0.5).length;
  const moderateFitCount = fitValues.filter((f) => f >= 0.25 && f < 0.5).length;
  const weakFitCount = fitValues.filter((f) => f < 0.25).length;

  return (
    <div className="rounded-md border border-border/60 bg-muted/30 px-3 py-2.5">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Why this severity
        </p>
        {summary && (
          <span className="text-[10px] text-muted-foreground tabular-nums">
            {summary.n_with_breakdown}/{summary.n_total} risks scored
          </span>
        )}
      </div>

      {/* Per-factor mini-bars */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-3">
        {factors.map(({ key, factor }) => (
          <div key={String(key)} className="flex items-center gap-1.5">
            <span className="w-14 shrink-0 text-[10px] text-muted-foreground">
              {_RUBRIC_FACTOR_LABELS[String(key)] ?? String(key)}
            </span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div
                className={cn("h-1.5 rounded-full", _scoreBarColor(factor.avg))}
                style={{ width: `${Math.min(factor.avg * 10, 100)}%` }}
              />
            </div>
            <span className={cn("w-6 text-right text-[10px] font-semibold tabular-nums", _scoreColor(factor.avg))}>
              {factor.avg.toFixed(1)}
            </span>
          </div>
        ))}
      </div>

      {/* Phase 1.4 fit-score summary — shown only when fit_scores are
          populated. Gives a quick read of how cohesive the cluster is:
          mostly strong-fit members = tight cluster; lots of weak-fit =
          loose cluster pulling in peripheral signals. */}
      {fitValues.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
          <span className="font-medium text-foreground/70">Member fit:</span>
          {strongFitCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {strongFitCount} strong
            </span>
          )}
          {moderateFitCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              {moderateFitCount} moderate
            </span>
          )}
          {weakFitCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40" />
              {weakFitCount} weak
            </span>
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

"use client";

import { useEffect, useState } from "react";
import { useBriefingStore } from "@/stores/useBriefingStore";
import { useContextStore } from "@/stores/useContextStore";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import Badge from "@/components/shared/Badge";
import Link from "next/link";
import { cn } from "@/lib/utils";
import PageHeader from "@/components/shared/PageHeader";
import {
  PrismPanel,
  type MacroImplications,
} from "@/components/prism/PrismPanel";
import {
  FileText,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Minus,
  AlertTriangle,
  Eye,
  Shield,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
  Target,
  Clock,
  Zap,
  CheckCircle2,
  Building2,
} from "lucide-react";

/* ── Helpers ──────────────────────────────────────────────────── */

function renderNarrative(text: string) {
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

function formatBriefDate(dateStr: string | null): string {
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

function severityColor(sev: number): string {
  if (sev >= 8) return "bg-red-500";
  if (sev >= 6) return "bg-orange-500";
  if (sev >= 4) return "bg-yellow-500";
  return "bg-green-500";
}

function severityTextColor(sev: number): string {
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

/* ── Cluster Card ────────────────────────────────────────────── */

interface Cluster {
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

function ClusterCard({ cluster, rank }: { cluster: Cluster; rank: number }) {
  const [expanded, setExpanded] = useState(false);
  const selectedRegions = useContextStore((s) => s.selectedRegions);

  // Build the risks page URL with cluster risk IDs
  const viewRisksUrl = `/risks?ids=${cluster.risk_ids.join(",")}`;

  // Prism panel: only show when the active region context includes South
  // Africa AND the backend produced implications for this cluster.
  const showPrism =
    selectedRegions.includes("South Africa") && !!cluster.macro_implications;

  // Severity accent — colored left-edge bar makes severity scannable at a glance.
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
        // Left severity accent bar
        "before:absolute before:inset-y-0 before:left-0 before:w-[3px]",
        severityAccent
      )}
    >
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-start gap-3 p-4 pl-5 text-left"
      >
        {/* Rank circle */}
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
            <span className="text-[11px] text-muted-foreground">
              <span className="tabular-nums font-medium text-foreground/70">
                {cluster.risk_count}
              </span>{" "}
              signal{cluster.risk_count !== 1 ? "s" : ""}
            </span>
            <span className="text-muted-foreground/40">·</span>
            <span className={cn("text-[11px] font-semibold tabular-nums", severityTextColor(cluster.max_severity))}>
              Severity {cluster.max_severity}/10
            </span>
            {cluster.severity_trend && cluster.severity_trend !== "stable" && (
              <span className="inline-flex items-center gap-0.5">
                {trendIcon(cluster.severity_trend)}
                <span
                  className={cn(
                    "text-[10px] font-medium",
                    cluster.severity_trend === "escalating" ? "text-red-500" : "text-emerald-600"
                  )}
                >
                  {trendLabel(cluster.severity_trend)}
                </span>
              </span>
            )}
          </div>

          {/* Impact one-liner */}
          {cluster.impact && (
            <p className="text-xs text-muted-foreground">{cluster.impact}</p>
          )}

          {/* Severity bar */}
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

          {/* Time range */}
          {cluster.first_seen && (
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <Clock className="h-3 w-3" />
              First seen {new Date(cluster.first_seen).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
              {cluster.latest && cluster.latest !== cluster.first_seen && (
                <> &mdash; Latest {new Date(cluster.latest).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</>
              )}
            </div>
          )}

          {/* View risks button */}
          <Link
            href={viewRisksUrl}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/20 transition-colors"
          >
            <Eye className="h-3 w-3" />
            View {cluster.risk_count} Related Risk{cluster.risk_count !== 1 ? "s" : ""}
          </Link>

          {/* Prism — macro driver implications + shock bridge */}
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

/* ── Trend Card ──────────────────────────────────────────────── */

function TrendCard({
  category,
  data,
}: {
  category: string;
  data: { this_week: number; last_week: number; change_pct: number; direction: string };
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

/* ── Action Card ─────────────────────────────────────────────── */

function ActionCard({
  action,
  index,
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
  const urgencyConfig: Record<string, { bg: string; border: string; icon: typeof Zap }> = {
    URGENT: { bg: "bg-red-500/10", border: "border-red-500/30", icon: Zap },
    REVIEW: { bg: "bg-amber-500/10", border: "border-amber-500/30", icon: Target },
    MONITOR: { bg: "bg-green-500/10", border: "border-green-500/30", icon: Eye },
  };
  const config = urgencyConfig[action.urgency] || urgencyConfig.MONITOR;
  const Icon = config.icon;

  // Build link to related risks if risk_ids exist
  const hasRiskIds = action.risk_ids && action.risk_ids.length > 0;
  const risksUrl = hasRiskIds ? `/risks?ids=${action.risk_ids!.join(",")}` : null;

  return (
    <div className={`rounded-lg border ${config.border} ${config.bg} p-4`}>
      <div className="flex items-start gap-3">
        <div className="mt-0.5">
          <Icon className={`h-4 w-4 ${
            action.urgency === "URGENT" ? "text-red-500" :
            action.urgency === "REVIEW" ? "text-amber-500" : "text-green-500"
          }`} />
        </div>
        <div className="flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <Badge
              variant={
                action.urgency === "URGENT" ? "critical" :
                action.urgency === "REVIEW" ? "warning" : "resolved"
              }
            >
              {action.urgency}
            </Badge>
            {action.category && (
              <span className="text-[10px] text-muted-foreground uppercase">{action.category}</span>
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

/* ── Main Page ───────────────────────────────────────────────── */

export default function BriefingPage() {
  const {
    narrative,
    clusters,
    trends,
    actions,
    domainVariableSummary,
    briefDate,
    totalRisks,
    criticalRisks,
    days,
    setDays,
    loading,
    generating,
    error,
    fetchLatest,
    generate,
  } = useBriefingStore();

  const { selectedRegions, selectedDomain } = useContextStore();

  useEffect(() => {
    fetchLatest();
  }, [fetchLatest]);

  const hasBrief = narrative !== null;
  const sortedClusters = [...clusters].sort(
    (a, b) => b.max_severity - a.max_severity,
  );

  // Stats for the header
  const criticalClusters = sortedClusters.filter((c) => c.max_severity >= 8).length;
  const escalatingClusters = sortedClusters.filter(
    (c) => c.severity_trend === "escalating",
  ).length;

  // Empty state
  if (!loading && !generating && !hasBrief && !error) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center space-y-4">
        <div className="rounded-full bg-primary/10 p-4">
          <FileText className="h-10 w-10 text-primary" />
        </div>
        <h2 className="text-xl font-semibold text-foreground">
          Intelligence Briefing Room
        </h2>
        <p className="max-w-md text-center text-sm text-muted-foreground">
          Generate an AI-powered intelligence brief that clusters threats,
          identifies trends, and recommends actions.
        </p>
        <button
          onClick={generate}
          disabled={generating}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${generating ? "animate-spin" : ""}`} />
          Generate Brief
        </button>
      </div>
    );
  }

  if (loading && !hasBrief) return <LoadingSpinner size="lg" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Risk Briefing"
        subtitle="AI-generated intelligence brief — clustered threats, trends, and recommended actions."
        icon={FileText}
        meta={
          <>
            {briefDate && <span>{formatBriefDate(briefDate)}</span>}
            {selectedRegions.length > 0 && (
              <Badge variant="info" weight="soft">{selectedRegions[0]}</Badge>
            )}
          </>
        }
        actions={
          <button
            onClick={generate}
            disabled={generating}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${generating ? "animate-spin" : ""}`} />
            {generating ? "Generating…" : "Regenerate"}
          </button>
        }
      />

      {/* ── Timeframe Selector ──────────────────────────── */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">Timeframe:</span>
        <div className="flex rounded-lg border border-border overflow-hidden">
          {[
            { label: "24h", value: 1 },
            { label: "7 Days", value: 7 },
            { label: "14 Days", value: 14 },
            { label: "30 Days", value: 30 },
            { label: "90 Days", value: 90 },
          ].map((opt) => (
            <button
              key={opt.value}
              onClick={() => { setDays(opt.value); }}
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

      {/* ── Quick Stats ─────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Risks Analyzed</p>
          <p className="text-2xl font-bold text-foreground">{totalRisks}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Threat Clusters</p>
          <p className="text-2xl font-bold text-foreground">{sortedClusters.length}</p>
        </div>
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-3">
          <p className="text-[10px] text-red-400 uppercase tracking-wider">Critical Clusters</p>
          <p className="text-2xl font-bold text-red-500">{criticalClusters}</p>
        </div>
        <div className="rounded-lg border border-orange-500/20 bg-orange-500/5 p-3">
          <p className="text-[10px] text-orange-400 uppercase tracking-wider">Escalating</p>
          <p className="text-2xl font-bold text-orange-500">{escalatingClusters}</p>
        </div>
      </div>

      {/* ── Error ───────────────────────────────────────── */}
      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-400">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            {error}
          </div>
        </div>
      )}

      {/* ── Generating overlay ──────────────────────────── */}
      {generating && (
        <div className="rounded-lg border border-border bg-card p-6">
          <div className="flex items-center justify-center gap-3">
            <RefreshCw className="h-5 w-5 animate-spin text-primary" />
            <span className="text-sm text-muted-foreground">
              Analyzing risks, clustering threats, computing trends...
            </span>
          </div>
        </div>
      )}

      {/* ── Executive Summary ───────────────────────────── */}
      {narrative && (
        <div className="rounded-lg border border-border bg-card p-6">
          <h2 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary" />
            Executive Summary
          </h2>
          <div className="space-y-3 text-sm text-muted-foreground leading-relaxed">
            {narrative.split("\n\n").map((paragraph, i) => (
              <p key={i}>{renderNarrative(paragraph)}</p>
            ))}
          </div>
        </div>
      )}

      {/* ── Domain Variable Impact ────────────────────────── */}
      {selectedDomain && domainVariableSummary.length > 0 && (
        <div className="rounded-lg border border-border bg-card p-6">
          <h2 className="text-base font-semibold text-foreground mb-4 flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" />
            {selectedDomain.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())} — Variable Impact
          </h2>
          <div className="space-y-3">
            {domainVariableSummary.map((v) => (
              <div
                key={v.variable}
                className={`rounded-lg border-l-2 ${
                  v.dominant_magnitude === "high"
                    ? "border-l-red-500"
                    : v.dominant_magnitude === "medium"
                      ? "border-l-amber-500"
                      : "border-l-green-500"
                } bg-muted/20 p-3`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm font-medium">
                    {v.dominant_direction === "increase"
                      ? "\u2191"
                      : v.dominant_direction === "decrease"
                        ? "\u2193"
                        : "\u2195"}
                  </span>
                  <span className="text-sm font-semibold text-foreground">
                    {v.name}
                  </span>
                  <Badge
                    variant={
                      v.dominant_magnitude === "high"
                        ? "critical"
                        : v.dominant_magnitude === "medium"
                          ? "warning"
                          : "resolved"
                    }
                  >
                    {v.dominant_magnitude.toUpperCase()}
                  </Badge>
                  <span className="text-xs text-muted-foreground ml-auto">
                    {v.signal_count} signal{v.signal_count !== 1 ? "s" : ""}
                  </span>
                </div>
                {v.summary && (
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {v.summary}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Week-over-Week Trends ───────────────────────── */}
      {trends && Object.keys(trends).length > 0 && (
        <div>
          <h2 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-primary" />
            Week-over-Week Trends
          </h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {Object.entries(trends)
              .sort(([, a], [, b]) => Math.abs(b.change_pct) - Math.abs(a.change_pct))
              .map(([category, data]) => (
                <TrendCard key={category} category={category} data={data} />
              ))}
          </div>
        </div>
      )}

      {/* ── Recommended Actions ─────────────────────────── */}
      {actions.length > 0 && (
        <div>
          <h2 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <Target className="h-4 w-4 text-primary" />
            Recommended Actions
          </h2>
          <div className="space-y-3">
            {actions.map((action, i) => (
              <ActionCard key={i} action={action} index={i} />
            ))}
          </div>
        </div>
      )}

      {/* ── Threat Clusters ─────────────────────────────── */}
      {sortedClusters.length > 0 && (
        <div>
          <h2 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <Shield className="h-4 w-4 text-primary" />
            Threat Clusters
            <span className="text-xs text-muted-foreground font-normal ml-1">
              ({sortedClusters.length} identified)
            </span>
          </h2>
          <div className="space-y-3">
            {sortedClusters.map((cluster, i) => (
              <ClusterCard key={i} cluster={cluster} rank={i + 1} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

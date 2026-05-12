"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useRiskStore } from "@/stores/useRiskStore";
import Badge from "@/components/shared/Badge";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import { SeverityBreakdownPanel } from "@/components/severity/SeverityBreakdownPanel";
import type { DomainImpact, SeverityBreakdown } from "@/lib/types";
import { RISK_CATEGORY_LABELS, SUBCATEGORY_LABELS } from "@/lib/constants";
import { formatDateTime, formatDate } from "@/lib/utils";
import Link from "next/link";
import { GovernanceDrawerTrigger } from "@/components/governance/GovernanceDrawer";
import {
  ArrowLeft,
  ExternalLink,
  Clock,
  Shield,
  AlertTriangle,
  Newspaper,
  Brain,
  Target,
  Link2,
  Users,
  Globe,
  Bell,
  ListChecks,
  Building2,
  ChevronDown,
  ChevronRight,
} from "lucide-react";

function severityBadgeVariant(severity: number): string {
  if (severity >= 8) return "critical";
  if (severity >= 5) return "warning";
  return "low";
}

const TIMELINE_DOT_COLORS: Record<string, string> = {
  signal: "bg-green-500",
  risk: "bg-blue-500",
  alert: "bg-orange-500",
  status: "bg-gray-400",
};

function toTitleCase(slug: string): string {
  return slug
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function domainSeverityColor(score: number): string {
  if (score >= 8) return "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400";
  if (score >= 6) return "bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-400";
  if (score >= 4) return "bg-yellow-100 text-yellow-700 dark:bg-yellow-500/20 dark:text-yellow-400";
  return "bg-green-100 text-green-700 dark:bg-green-500/20 dark:text-green-400";
}

function magnitudeColor(magnitude: string): string {
  const m = magnitude.toLowerCase();
  if (m === "high") return "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400";
  if (m === "medium") return "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400";
  return "bg-green-100 text-green-700 dark:bg-green-500/20 dark:text-green-400";
}

function directionArrow(direction: string): string {
  if (direction === "increase") return "\u2191";
  if (direction === "decrease") return "\u2193";
  return "\u2195";
}

function DomainImpactSection({
  domainScores,
  domainImpacts,
}: {
  domainScores?: Record<string, number> | null;
  domainImpacts?: Record<string, DomainImpact[]> | null;
}) {
  const [expandedDomains, setExpandedDomains] = useState<Set<string>>(new Set());

  // Build sorted list of domains by severity descending
  const domains = Object.entries(domainScores || {})
    .map(([slug, score]) => ({
      slug,
      score,
      impacts: domainImpacts?.[slug] || [],
    }))
    .sort((a, b) => b.score - a.score);

  if (domains.length === 0) return null;

  const toggleDomain = (slug: string) => {
    setExpandedDomains((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) {
        next.delete(slug);
      } else {
        next.add(slug);
      }
      return next;
    });
  };

  return (
    <div className="rounded-lg border border-border bg-card p-6">
      <div className="mb-4 flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <Building2 className="h-4 w-4" />
        Domain Impact Analysis
      </div>
      <div className="space-y-3">
        {domains.map((domain) => {
          const isExpanded = expandedDomains.has(domain.slug);
          const hasImpacts = domain.impacts.length > 0;

          return (
            <div
              key={domain.slug}
              className="rounded-lg border border-border bg-muted/20"
            >
              {/* Domain header */}
              <button
                onClick={() => hasImpacts && toggleDomain(domain.slug)}
                className={`flex w-full items-center justify-between p-3 text-left ${
                  hasImpacts ? "cursor-pointer hover:bg-muted/40" : "cursor-default"
                } transition-colors rounded-lg`}
              >
                <div className="flex items-center gap-3">
                  {hasImpacts ? (
                    isExpanded ? (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    )
                  ) : (
                    <div className="h-4 w-4" />
                  )}
                  <span className="text-sm font-medium text-foreground">
                    {toTitleCase(domain.slug)}
                  </span>
                  {!hasImpacts && (
                    <span className="text-xs italic text-muted-foreground">
                      Low relevance
                    </span>
                  )}
                </div>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${domainSeverityColor(
                    domain.score
                  )}`}
                >
                  {domain.score.toFixed(1)}/10
                </span>
              </button>

              {/* Expanded impacts */}
              {isExpanded && hasImpacts && (
                <div className="border-t border-border px-4 py-3 space-y-2">
                  {domain.impacts.map((impact, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-3 rounded-md bg-muted/30 p-2.5"
                    >
                      <span className="mt-0.5 text-base font-semibold leading-none text-muted-foreground">
                        {directionArrow(impact.direction)}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium text-foreground">
                            {toTitleCase(impact.variable)}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${magnitudeColor(
                              impact.magnitude
                            )}`}
                          >
                            {impact.magnitude}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          {impact.reasoning}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function RiskDetailPage() {
  const params = useParams();
  const { selectedRisk: risk, loading, error, fetchRiskById } = useRiskStore();

  useEffect(() => {
    if (params.id) fetchRiskById(params.id as string);
  }, [params.id, fetchRiskById]);

  if (loading || !risk) {
    return (
      <div className="flex items-center justify-center py-20">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <Link
          href="/risks"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Risks
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
          <p className="font-medium">Failed to load risk details</p>
          <p className="mt-1 text-sm">{error}</p>
        </div>
      </div>
    );
  }

  const sourceSignal = risk.source_signal;
  const impactAssessment = risk.processing_metadata?.impact_assessment;
  const recommendedActions = risk.processing_metadata?.recommended_actions;

  return (
    <div className="space-y-6">
      {/* 1. Back link */}
      <Link
        href="/risks"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Risks
      </Link>

      {/* 2. Header */}
      <div className="rounded-lg border border-border bg-card p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-foreground">{risk.title}</h1>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>{RISK_CATEGORY_LABELS[risk.category]}</span>
              {risk.subcategory && (
                <>
                  <span className="text-muted-foreground/50">&gt;</span>
                  <span>{SUBCATEGORY_LABELS[risk.subcategory] || risk.subcategory}</span>
                </>
              )}
              <span className="text-muted-foreground/50">|</span>
              <Clock className="h-3.5 w-3.5" />
              <span>{formatDateTime(risk.published_at || risk.created_at)}</span>
              {risk.published_at && risk.published_at !== risk.created_at && (
                <span className="text-[10px] text-muted-foreground/50">(ingested {formatDateTime(risk.created_at)})</span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={severityBadgeVariant(risk.severity)} className="text-sm">
              Severity: {risk.severity}/10
            </Badge>
            <Badge variant="info" className="text-sm">
              Confidence: {(risk.confidence * 100).toFixed(0)}%
            </Badge>
            <GovernanceDrawerTrigger kind="risk" id={risk.id} />
          </div>
        </div>
      </div>

      {/* 2.5 Severity breakdown panel — Phase 1 transparent rubric */}
      <SeverityBreakdownPanel
        riskId={risk.id}
        severity={risk.severity}
        severityStatus={(risk as any).severity_status}
        breakdown={((risk as any).severity_breakdown as SeverityBreakdown | null) ?? null}
      />

      {/* 3. Source Signal card */}
      {sourceSignal && (
        <div className="rounded-lg border border-border bg-card p-6">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Newspaper className="h-4 w-4" />
            Source Signal
          </div>
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {sourceSignal.source}
              </p>
              <p className="font-medium text-foreground">{sourceSignal.title}</p>
              {sourceSignal.published_at && (
                <p className="text-xs text-muted-foreground">
                  Published {formatDate(sourceSignal.published_at)}
                </p>
              )}
            </div>
            {sourceSignal.source_url && (
              <a
                href={sourceSignal.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                View Original <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* 4. AI Analysis */}
      <div className="rounded-lg border border-border bg-card p-6">
        <div className="mb-3 flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Brain className="h-4 w-4" />
          AI Analysis
        </div>
        <p className="text-sm leading-relaxed text-card-foreground">{risk.summary}</p>
      </div>

      {/* 5. Impact Assessment */}
      <div className="rounded-lg border border-border bg-card p-6">
        <div className="mb-3 flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Target className="h-4 w-4" />
          Impact Assessment
        </div>
        {impactAssessment ? (
          <p className="text-sm leading-relaxed text-card-foreground">{impactAssessment}</p>
        ) : (
          <p className="text-sm italic text-muted-foreground">
            Impact assessment not yet generated
          </p>
        )}
      </div>

      {/* 5b. Domain Impact Analysis */}
      {(risk.domain_scores || risk.domain_impacts) && (
        <DomainImpactSection
          domainScores={risk.domain_scores}
          domainImpacts={risk.domain_impacts}
        />
      )}

      {/* 6. Connected Risks */}
      {risk.correlated_risks && risk.correlated_risks.length > 0 && (
        <div className="rounded-lg border border-border bg-card p-6">
          <div className="mb-4 flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Link2 className="h-4 w-4" />
            Connected Risks
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {risk.correlated_risks.map((cr) => (
              <Link
                key={cr.id}
                href={`/risks/${cr.id}`}
                className="group rounded-lg border border-border bg-muted/30 p-4 transition-colors hover:bg-muted/60"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium text-foreground group-hover:text-primary transition-colors line-clamp-2">
                    {cr.title}
                  </p>
                  <Badge variant={severityBadgeVariant(cr.severity)} className="shrink-0">
                    {cr.severity}/10
                  </Badge>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {RISK_CATEGORY_LABELS[cr.category as keyof typeof RISK_CATEGORY_LABELS] || cr.category}
                </p>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* 7. Affected Entities */}
      {risk.entities_json && risk.entities_json.length > 0 && (
        <div className="rounded-lg border border-border bg-card p-6">
          <div className="mb-4 flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Users className="h-4 w-4" />
            Affected Entities
          </div>
          <div className="flex flex-wrap gap-2">
            {risk.entities_json.map((e, i) => (
              <span
                key={i}
                className="inline-flex flex-col items-center rounded-full bg-muted px-3 py-1 text-sm"
              >
                <span className="font-medium text-foreground">{e.name}</span>
                <span className="text-[10px] text-muted-foreground">{e.type}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 8. Affected Regions */}
      {risk.regions_json && risk.regions_json.length > 0 && (
        <div className="rounded-lg border border-border bg-card p-6">
          <div className="mb-4 flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Globe className="h-4 w-4" />
            Affected Regions
          </div>
          <div className="flex flex-wrap gap-2">
            {risk.regions_json.map((r) => (
              <span
                key={r}
                className="rounded-full bg-muted px-3 py-1 text-sm font-medium text-foreground"
              >
                {r}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 9. Timeline */}
      {risk.timeline && risk.timeline.length > 0 && (
        <div className="rounded-lg border border-border bg-card p-6">
          <div className="mb-4 flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Clock className="h-4 w-4" />
            Timeline
          </div>
          <div className="relative ml-3">
            {/* Vertical line */}
            <div className="absolute left-[5px] top-2 bottom-2 w-px bg-border" />
            <div className="space-y-5">
              {risk.timeline.map((entry, i) => (
                <div key={i} className="relative flex gap-4 pl-6">
                  {/* Dot */}
                  <div
                    className={`absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-card ${
                      TIMELINE_DOT_COLORS[entry.type] || "bg-gray-400"
                    }`}
                  />
                  <div className="flex-1">
                    <div className="flex items-baseline gap-2">
                      <p className="text-sm font-medium text-foreground">{entry.event}</p>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(entry.date)}
                      </span>
                    </div>
                    {entry.detail && (
                      <p className="mt-0.5 text-xs text-muted-foreground">{entry.detail}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 10. Alert Status */}
      {risk.alerts && risk.alerts.length > 0 && (
        <div className="rounded-lg border border-border bg-card p-6">
          <div className="mb-4 flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Bell className="h-4 w-4" />
            Alert Status
          </div>
          <div className="space-y-3">
            {risk.alerts.map((alert) => (
              <div
                key={alert.id}
                className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-3"
              >
                <div className="flex items-center gap-3">
                  <AlertTriangle
                    className={`h-4 w-4 ${
                      alert.level === "critical"
                        ? "text-red-500"
                        : alert.level === "warning"
                        ? "text-yellow-500"
                        : "text-blue-500"
                    }`}
                  />
                  <span className="text-sm font-medium text-foreground">{alert.title}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={alert.status}>{alert.status}</Badge>
                  {alert.acknowledged_by && (
                    <span className="text-xs text-muted-foreground">
                      by {alert.acknowledged_by}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 11. Recommended Actions */}
      {recommendedActions && recommendedActions.length > 0 && (
        <div className="rounded-lg border border-border bg-card p-6">
          <div className="mb-4 flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <ListChecks className="h-4 w-4" />
            Recommended Actions
          </div>
          <ol className="list-inside space-y-2">
            {recommendedActions.map((action, i) => (
              <li key={i} className="flex gap-3 text-sm text-card-foreground">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                  {i + 1}
                </span>
                <span className="pt-0.5">{action}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

"use client";

/**
 * Recent Trends — the "what's happening now" view.
 *
 * Executive-friendly framing: Executive Summary at the top, then the list of
 * recommended actions analysts can take in response to the current signal mix.
 * Pairs with /risk-briefing/clustering for the analytical deep-dive.
 */

import { useEffect } from "react";
import { AlertTriangle, FileText, RefreshCw, Target } from "lucide-react";
import { useBriefingStore } from "@/stores/useBriefingStore";
import { useContextStore } from "@/stores/useContextStore";
import PageHeader from "@/components/shared/PageHeader";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import Badge from "@/components/shared/Badge";
import SectionMarker from "@/components/shared/SectionMarker";
import {
  ActionCard,
  EmptyBriefingState,
  RegenerateButton,
  TimeframeSelector,
  formatBriefDate,
  renderNarrative,
} from "../_shared";

export default function RecentTrendsPage() {
  const {
    narrative,
    actions,
    clusters,
    totalRisks,
    briefDate,
    days,
    setDays,
    loading,
    generating,
    error,
    fetchLatest,
    generate,
  } = useBriefingStore();
  const { selectedRegions } = useContextStore();

  // Skip the fetch when the store already has a brief loaded — switching
  // between Recent Trends ↔ Clustering shouldn't refire the API.
  useEffect(() => {
    if (briefDate === null && !loading) {
      fetchLatest();
    }
  }, [briefDate, loading, fetchLatest]);

  // Single canonical signal — keeps both pages aligned so one never shows
  // the empty-state CTA while the other shows content.
  const hasBrief = briefDate !== null;

  // KPI roll-ups for the stat tiles at the top of the page.
  const criticalClusters = clusters.filter((c) => c.max_severity >= 8).length;
  const escalatingClusters = clusters.filter(
    (c) => c.severity_trend === "escalating"
  ).length;

  // Empty state — no brief yet
  if (!loading && !generating && !hasBrief && !error) {
    return (
      <EmptyBriefingState
        onGenerate={generate}
        generating={generating}
        title="Recent Trends"
        description="Generate an AI-powered briefing to see the executive summary and the actions your analysts should take right now."
      />
    );
  }

  if (loading && !hasBrief) return <LoadingSpinner size="lg" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Recent Trends"
        subtitle="What's happening now — and what we recommend doing about it."
        icon={FileText}
        meta={
          <>
            {briefDate && <span>{formatBriefDate(briefDate)}</span>}
            {selectedRegions.length > 0 && (
              <Badge variant="info" weight="soft">
                {selectedRegions[0]}
              </Badge>
            )}
          </>
        }
        actions={<RegenerateButton onClick={generate} loading={generating} />}
      />

      <TimeframeSelector days={days} onChange={setDays} />

      {/* Quick Stats — at-a-glance landscape over the selected timeframe */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wider">
            Risks Analyzed
          </p>
          <p className="text-2xl font-bold text-foreground">{totalRisks}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wider">
            Threat Clusters
          </p>
          <p className="text-2xl font-bold text-foreground">{clusters.length}</p>
        </div>
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-3">
          <p className="text-[10px] text-red-400 uppercase tracking-wider">
            Critical Clusters
          </p>
          <p className="text-2xl font-bold text-red-500">{criticalClusters}</p>
        </div>
        <div className="rounded-lg border border-orange-500/20 bg-orange-500/5 p-3">
          <p className="text-[10px] text-orange-400 uppercase tracking-wider">
            Escalating
          </p>
          <p className="text-2xl font-bold text-orange-500">{escalatingClusters}</p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-400">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            {error}
          </div>
        </div>
      )}

      {generating && (
        <div className="rounded-lg border border-border bg-card p-6">
          <div className="flex items-center justify-center gap-3">
            <RefreshCw className="h-5 w-5 animate-spin text-primary" />
            <span className="text-sm text-muted-foreground">
              Analyzing risks, clustering threats, computing trends…
            </span>
          </div>
        </div>
      )}

      {/* R1 · Executive Summary */}
      {narrative && (
        <div>
          <div className="mb-3">
            <SectionMarker
              number="R1"
              title="Executive Summary"
              icon={<FileText className="h-4 w-4" />}
            />
          </div>
          <div className="rounded-lg border border-border bg-card p-6">
            <div className="space-y-3 text-sm text-muted-foreground leading-relaxed">
              {narrative.split("\n\n").map((paragraph, i) => (
                <p key={i}>{renderNarrative(paragraph)}</p>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* R2 · Recommended Actions */}
      {actions.length > 0 && (
        <div>
          <div className="mb-3">
            <SectionMarker
              number="R2"
              title={
                <>
                  Recommended Actions
                  <span className="text-xs text-muted-foreground font-normal ml-2">
                    ({actions.length})
                  </span>
                </>
              }
              icon={<Target className="h-4 w-4" />}
            />
          </div>
          <div className="space-y-3">
            {actions.map((action, i) => (
              <ActionCard key={i} action={action} index={i} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

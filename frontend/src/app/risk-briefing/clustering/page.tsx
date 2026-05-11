"use client";

/**
 * Clustering for Risk — analytical deep-dive on the latest briefing.
 *
 *   C1 · Key Trends     — week-over-week movement by risk category
 *   C2 · Threat Cluster — entity-shared groupings with severity + Prism
 *
 * Stat tiles at the top give the at-a-glance load. Pairs with
 * /risk-briefing/recent-trends for the executive read.
 */

import { useEffect } from "react";
import { AlertTriangle, RefreshCw, Shield, TrendingUp } from "lucide-react";
import { useBriefingStore } from "@/stores/useBriefingStore";
import { useContextStore } from "@/stores/useContextStore";
import PageHeader from "@/components/shared/PageHeader";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import Badge from "@/components/shared/Badge";
import SectionMarker from "@/components/shared/SectionMarker";
import {
  ClusterCard,
  EmptyBriefingState,
  RegenerateButton,
  TimeframeSelector,
  TrendCard,
  formatBriefDate,
  type Cluster,
} from "../_shared";

export default function ClusteringPage() {
  const {
    clusters,
    trends,
    briefDate,
    totalRisks,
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

  const sortedClusters: Cluster[] = [...clusters].sort(
    (a, b) => b.max_severity - a.max_severity
  );
  const criticalClusters = sortedClusters.filter(
    (c) => c.max_severity >= 8
  ).length;
  const escalatingClusters = sortedClusters.filter(
    (c) => c.severity_trend === "escalating"
  ).length;

  // Empty state — no brief yet
  if (!loading && !generating && !hasBrief && !error) {
    return (
      <EmptyBriefingState
        onGenerate={generate}
        generating={generating}
        title="Clustering for Risk"
        description="Generate an AI-powered briefing to see week-over-week category trends and entity-shared threat clusters."
      />
    );
  }

  if (loading && !hasBrief) return <LoadingSpinner size="lg" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clustering for Risk"
        subtitle="Cluster-level analysis · week-over-week trends · threat groupings with Prism implications."
        icon={Shield}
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

      {/* Quick Stats */}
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
          <p className="text-2xl font-bold text-foreground">
            {sortedClusters.length}
          </p>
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
          <p className="text-2xl font-bold text-orange-500">
            {escalatingClusters}
          </p>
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

      {/* C1 · Key Trends ──────────────────────────────────────── */}
      {trends && Object.keys(trends).length > 0 && (
        <div>
          <div className="mb-3">
            <SectionMarker
              number="C1"
              title="Key Trends — week-over-week movement by category"
              icon={<TrendingUp className="h-4 w-4" />}
            />
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {Object.entries(trends)
              .sort(
                ([, a], [, b]) => Math.abs(b.change_pct) - Math.abs(a.change_pct)
              )
              .map(([category, data]) => (
                <TrendCard key={category} category={category} data={data} />
              ))}
          </div>
        </div>
      )}

      {/* C2 · Threat Cluster ───────────────────────────────────── */}
      {sortedClusters.length > 0 && (
        <div>
          <div className="mb-3">
            <SectionMarker
              number="C2"
              title={
                <>
                  Threat Cluster
                  <span className="text-xs text-muted-foreground font-normal ml-2">
                    ({sortedClusters.length} identified)
                  </span>
                </>
              }
              icon={<Shield className="h-4 w-4" />}
            />
          </div>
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

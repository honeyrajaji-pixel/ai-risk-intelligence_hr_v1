"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import Badge from "@/components/shared/Badge";
import { useBriefingStore } from "@/stores/useBriefingStore";

const URGENCY_ORDER: Record<string, number> = {
  URGENT: 0,
  REVIEW: 1,
  MONITOR: 2,
};

const URGENCY_BADGE_VARIANT: Record<string, string> = {
  URGENT: "critical",
  REVIEW: "warning",
  MONITOR: "resolved",
};

const URGENCY_BORDER: Record<string, string> = {
  URGENT: "border-l-red-500",
  REVIEW: "border-l-amber-500",
  MONITOR: "border-l-green-500",
};

export default function BriefingSummaryWidget() {
  const {
    narrative,
    clusters,
    actions,
    briefDate,
    loading,
    generating,
    error,
    fetchLatest,
    generate,
  } = useBriefingStore();

  useEffect(() => {
    fetchLatest();
  }, [fetchLatest]);

  const escalatingCount = useMemo(
    () => clusters.filter((c) => c.severity_trend === "escalating").length,
    [clusters]
  );

  const urgentCount = useMemo(
    () => actions.filter((a) => a.urgency === "URGENT").length,
    [actions]
  );

  const topActions = useMemo(
    () =>
      [...actions]
        .sort(
          (a, b) =>
            (URGENCY_ORDER[a.urgency] ?? 9) - (URGENCY_ORDER[b.urgency] ?? 9)
        )
        .slice(0, 3),
    [actions]
  );

  const formattedDate = useMemo(() => {
    if (!briefDate) return null;
    try {
      return new Date(briefDate).toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return briefDate;
    }
  }, [briefDate]);

  // Loading state
  if (loading) {
    return (
      <div className="rounded-lg border border-border bg-card p-5">
        <div className="animate-pulse space-y-3">
          <div className="h-5 w-48 rounded bg-muted" />
          <div className="h-3 w-32 rounded bg-muted" />
          <div className="flex gap-4 pt-2">
            <div className="h-12 w-24 rounded bg-muted" />
            <div className="h-12 w-24 rounded bg-muted" />
            <div className="h-12 w-24 rounded bg-muted" />
          </div>
          <div className="space-y-2 pt-2">
            <div className="h-10 rounded bg-muted" />
            <div className="h-10 rounded bg-muted" />
          </div>
        </div>
      </div>
    );
  }

  // Empty state
  if (error || narrative === null) {
    return (
      <div className="rounded-lg border border-border bg-card p-5">
        <h3 className="font-semibold">Latest Intelligence Brief</h3>
        <div className="mt-6 flex flex-col items-center gap-3 py-4 text-center">
          <p className="text-sm text-muted-foreground">
            No intelligence brief available
          </p>
          <button
            onClick={() => generate()}
            disabled={generating}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${generating ? "animate-spin" : ""}`}
            />
            {generating ? "Generating..." : "Generate Brief"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-card p-5">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h3 className="font-semibold">Latest Intelligence Brief</h3>
          {formattedDate && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {formattedDate}
            </p>
          )}
        </div>
        <Link
          href="/risk-briefing"
          className="text-sm font-medium text-primary hover:underline"
        >
          View Full Briefing &rarr;
        </Link>
      </div>

      {/* Stats row */}
      <div className="mt-4 flex gap-6">
        <div>
          <p className="text-2xl font-bold">{clusters.length}</p>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Clusters
          </p>
        </div>
        <div>
          <p
            className={`text-2xl font-bold ${
              escalatingCount > 0 ? "text-red-500" : ""
            }`}
          >
            {escalatingCount}
          </p>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Escalating
          </p>
        </div>
        <div>
          <p
            className={`text-2xl font-bold ${
              urgentCount > 0 ? "text-red-500" : ""
            }`}
          >
            {urgentCount}
          </p>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Urgent Actions
          </p>
        </div>
      </div>

      {/* Top Actions */}
      {topActions.length > 0 && (
        <div className="mt-4 space-y-2">
          {topActions.map((action, i) => (
            <div
              key={i}
              className={`flex items-center gap-2 rounded border-l-2 ${
                URGENCY_BORDER[action.urgency] ?? "border-l-slate-300"
              } bg-muted/30 py-2 pl-3 pr-2`}
            >
              <Badge variant={URGENCY_BADGE_VARIANT[action.urgency] ?? "default"}>
                {action.urgency}
              </Badge>
              {action.category && (
                <span className="hidden shrink-0 text-[10px] uppercase text-muted-foreground sm:inline">
                  {action.category}
                </span>
              )}
              <span className="min-w-0 flex-1 truncate text-sm">
                {action.text}
              </span>
              {action.risk_ids && action.risk_ids.length > 0 && (
                <Link
                  href={`/risks?ids=${action.risk_ids.join(",")}`}
                  className="shrink-0 text-xs text-primary hover:underline"
                >
                  View risks
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

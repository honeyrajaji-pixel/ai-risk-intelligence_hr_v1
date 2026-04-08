"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  Globe2,
  TrendingUp,
  ArrowRight,
  Shield,
} from "lucide-react";
import Badge from "@/components/shared/Badge";
import type { GraphNode, GraphEdge } from "@/lib/types";
import { RISK_CATEGORY_LABELS, RISK_CATEGORY_COLORS } from "@/lib/constants";

interface GraphInsightsPanelProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  onNodeSelect: (node: GraphNode) => void;
}

export default function GraphInsightsPanel({
  nodes,
  edges,
  onNodeSelect,
}: GraphInsightsPanelProps) {
  const insights = useMemo(() => {
    const risks = nodes.filter((n) => n._labels?.[0] === "Risk");
    const entities = nodes.filter((n) => n._labels?.[0] === "Entity");
    const regions = nodes.filter((n) => n._labels?.[0] === "Region");

    // Group risks by category
    const byCategory: Record<string, GraphNode[]> = {};
    for (const r of risks) {
      const cat = r.category || "unknown";
      if (!byCategory[cat]) byCategory[cat] = [];
      byCategory[cat].push(r);
    }
    // Sort categories by total count
    const sortedCategories = Object.entries(byCategory).sort(
      (a, b) => b[1].length - a[1].length,
    );

    // Top risks by severity
    const topRisks = [...risks]
      .sort((a, b) => (b.severity ?? 0) - (a.severity ?? 0))
      .slice(0, 8);

    // Severity distribution
    const critical = risks.filter((r) => (r.severity ?? 0) >= 8).length;
    const high = risks.filter(
      (r) => (r.severity ?? 0) >= 6 && (r.severity ?? 0) < 8,
    ).length;
    const medium = risks.filter(
      (r) => (r.severity ?? 0) >= 4 && (r.severity ?? 0) < 6,
    ).length;
    const low = risks.filter((r) => (r.severity ?? 0) < 4).length;

    // Top entities (by edge count)
    const entityEdgeCount: Record<string, number> = {};
    for (const e of edges) {
      const srcId =
        typeof e.source === "object"
          ? (e.source as any).id || (e.source as any).name || ""
          : String(e.source);
      const tgtId =
        typeof e.target === "object"
          ? (e.target as any).id || (e.target as any).name || ""
          : String(e.target);
      for (const ent of entities) {
        const entId = ent.id || ent.name || "";
        if (entId === srcId || entId === tgtId) {
          entityEdgeCount[entId] = (entityEdgeCount[entId] || 0) + 1;
        }
      }
    }
    const topEntities = entities
      .map((e) => ({
        ...e,
        connections: entityEdgeCount[e.id || e.name || ""] || 0,
      }))
      .sort((a, b) => b.connections - a.connections)
      .slice(0, 6);

    return {
      risks,
      entities,
      regions,
      byCategory: sortedCategories,
      topRisks,
      topEntities,
      severity: { critical, high, medium, low },
    };
  }, [nodes, edges]);

  if (nodes.length === 0) return null;

  return (
    <div className="flex h-full flex-col overflow-y-auto border-l border-border bg-card">
      {/* Header */}
      <div className="sticky top-0 z-10 border-b border-border bg-card px-4 py-3">
        <h3 className="text-sm font-semibold text-foreground">
          Graph Insights
        </h3>
        <p className="text-[10px] text-muted-foreground mt-0.5">
          {insights.risks.length} risks · {insights.entities.length} entities ·{" "}
          {insights.regions.length} regions
        </p>
      </div>

      <div className="space-y-4 p-4">
        {/* ── Severity Distribution ──────────────────────── */}
        <div>
          <h4 className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider mb-2">
            Severity Distribution
          </h4>
          <div className="flex gap-1 h-2 rounded-full overflow-hidden">
            {insights.severity.critical > 0 && (
              <div
                className="bg-red-500 rounded-full"
                style={{
                  width: `${(insights.severity.critical / insights.risks.length) * 100}%`,
                }}
              />
            )}
            {insights.severity.high > 0 && (
              <div
                className="bg-orange-500 rounded-full"
                style={{
                  width: `${(insights.severity.high / insights.risks.length) * 100}%`,
                }}
              />
            )}
            {insights.severity.medium > 0 && (
              <div
                className="bg-yellow-500 rounded-full"
                style={{
                  width: `${(insights.severity.medium / insights.risks.length) * 100}%`,
                }}
              />
            )}
            {insights.severity.low > 0 && (
              <div
                className="bg-green-500 rounded-full"
                style={{
                  width: `${(insights.severity.low / insights.risks.length) * 100}%`,
                }}
              />
            )}
          </div>
          <div className="flex justify-between mt-1.5 text-[10px] text-muted-foreground">
            <span>
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-red-500 mr-0.5" />
              {insights.severity.critical} Critical
            </span>
            <span>
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-orange-500 mr-0.5" />
              {insights.severity.high} High
            </span>
            <span>
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-yellow-500 mr-0.5" />
              {insights.severity.medium} Med
            </span>
            <span>
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-green-500 mr-0.5" />
              {insights.severity.low} Low
            </span>
          </div>
        </div>

        {/* ── Category Breakdown ─────────────────────────── */}
        <div>
          <h4 className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider mb-2">
            By Category
          </h4>
          <div className="space-y-1.5">
            {insights.byCategory.map(([cat, catRisks]) => {
              const maxSev = Math.max(
                ...catRisks.map((r) => r.severity ?? 0),
              );
              const label =
                RISK_CATEGORY_LABELS[cat as keyof typeof RISK_CATEGORY_LABELS] ||
                cat;
              const color =
                RISK_CATEGORY_COLORS[
                  cat as keyof typeof RISK_CATEGORY_COLORS
                ] || "#64748B";
              return (
                <Link
                  key={cat}
                  href={`/risks?category=${cat}`}
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted/50 transition-colors group"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: color }}
                  />
                  <span className="text-xs text-foreground flex-1 truncate">
                    {label}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    {catRisks.length}
                  </span>
                  <Badge
                    variant={
                      maxSev >= 8
                        ? "critical"
                        : maxSev >= 6
                          ? "warning"
                          : "default"
                    }
                  >
                    {maxSev}/10
                  </Badge>
                </Link>
              );
            })}
          </div>
        </div>

        {/* ── Top Risks ──────────────────────────────────── */}
        <div>
          <h4 className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider mb-2">
            Highest Severity Risks
          </h4>
          <div className="space-y-1">
            {insights.topRisks.map((risk) => {
              const riskId = risk.id || risk.name || "";
              return (
                <button
                  key={riskId}
                  onClick={() => onNodeSelect(risk)}
                  className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted/50 transition-colors group"
                >
                  <span
                    className={`mt-0.5 shrink-0 text-[10px] font-bold ${
                      (risk.severity ?? 0) >= 8
                        ? "text-red-500"
                        : (risk.severity ?? 0) >= 6
                          ? "text-orange-500"
                          : "text-yellow-500"
                    }`}
                  >
                    {risk.severity}/10
                  </span>
                  <span className="text-xs text-foreground leading-tight line-clamp-2">
                    {risk.title || risk.name || riskId}
                  </span>
                </button>
              );
            })}
          </div>
          {insights.topRisks.length > 0 && insights.topRisks[0]?.id && (
            <Link
              href={`/risks/${insights.topRisks[0].id}`}
              className="mt-1.5 flex items-center gap-1 text-[10px] text-primary hover:underline px-2"
            >
              View top risk detail
              <ArrowRight className="h-2.5 w-2.5" />
            </Link>
          )}
        </div>

        {/* ── Connected Entities ──────────────────────────── */}
        {insights.topEntities.length > 0 && (
          <div>
            <h4 className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider mb-2">
              Key Entities
            </h4>
            <div className="space-y-1">
              {insights.topEntities.map((ent) => {
                const entId = ent.id || ent.name || "";
                return (
                  <button
                    key={entId}
                    onClick={() => onNodeSelect(ent)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted/50 transition-colors"
                  >
                    <Building2 className="h-3 w-3 text-indigo-400 shrink-0" />
                    <span className="text-xs text-foreground flex-1 truncate">
                      {ent.name || entId}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {ent.connections} links
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Regions ────────────────────────────────────── */}
        {insights.regions.length > 0 && (
          <div>
            <h4 className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider mb-2">
              Regions
            </h4>
            <div className="flex flex-wrap gap-1">
              {insights.regions.map((r) => (
                <button
                  key={r.id || r.name}
                  onClick={() => onNodeSelect(r)}
                  className="inline-flex items-center gap-1 rounded-full border border-green-500/20 bg-green-500/5 px-2 py-0.5 text-[10px] text-green-400 hover:bg-green-500/10 transition-colors"
                >
                  <Globe2 className="h-2.5 w-2.5" />
                  {r.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

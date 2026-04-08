"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  X,
  Expand,
  AlertTriangle,
  Building2,
  Globe2,
  Radio,
  ExternalLink,
  ArrowRight,
  TrendingUp,
} from "lucide-react";
import type { GraphNode, GraphEdge } from "@/lib/types";
import Badge from "@/components/shared/Badge";

const LABEL_ICONS: Record<string, typeof AlertTriangle> = {
  Risk: AlertTriangle,
  Entity: Building2,
  Region: Globe2,
  Signal: Radio,
};
const LABEL_COLORS: Record<string, string> = {
  Risk: "text-red-400",
  Entity: "text-indigo-400",
  Region: "text-green-400",
  Signal: "text-purple-400",
};
const LABEL_BG: Record<string, string> = {
  Risk: "bg-red-500/10 border-red-500/20",
  Entity: "bg-indigo-500/10 border-indigo-500/20",
  Region: "bg-green-500/10 border-green-500/20",
  Signal: "bg-purple-500/10 border-purple-500/20",
};

const SEVERITY_COLORS: Record<string, string> = {
  critical: "bg-red-500",
  high: "bg-orange-500",
  medium: "bg-yellow-500",
  low: "bg-green-500",
};

function getSeverityLevel(sev: number): string {
  if (sev >= 8) return "critical";
  if (sev >= 6) return "high";
  if (sev >= 4) return "medium";
  return "low";
}

function formatSourceName(source: string): string {
  return source
    .replace("rss_", "")
    .replace("newsapi", "NewsAPI")
    .replace("csv_upload", "CSV Upload")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

interface NodeDetailPanelProps {
  node: GraphNode;
  onClose: () => void;
  onExpand: (nodeId: string) => void;
  graphData?: { nodes: GraphNode[]; edges: GraphEdge[] };
}

export default function NodeDetailPanel({
  node,
  onClose,
  onExpand,
  graphData,
}: NodeDetailPanelProps) {
  const label = node._labels?.[0] || "Entity";
  const Icon = LABEL_ICONS[label] || Building2;
  const colorClass = LABEL_COLORS[label] || "text-muted-foreground";
  const bgClass = LABEL_BG[label] || "bg-muted/30 border-border";
  const displayName = node.title || node.name || node.id || "Unknown";
  const nodeId = node.id || node.name || "";

  /* ── connection analysis ──────────────────────────────── */
  const connectionInfo = useMemo(() => {
    if (!graphData) return null;
    const { nodes: allNodes, edges } = graphData;

    const connectedEdges = edges.filter((e) => {
      const srcId =
        typeof e.source === "object" && e.source !== null
          ? (e.source as any).id || (e.source as any).name || ""
          : String(e.source);
      const tgtId =
        typeof e.target === "object" && e.target !== null
          ? (e.target as any).id || (e.target as any).name || ""
          : String(e.target);
      return srcId === nodeId || tgtId === nodeId;
    });

    const connectedNodeIds = new Set<string>();
    for (const e of connectedEdges) {
      const srcId =
        typeof e.source === "object" && e.source !== null
          ? (e.source as any).id || (e.source as any).name || ""
          : String(e.source);
      const tgtId =
        typeof e.target === "object" && e.target !== null
          ? (e.target as any).id || (e.target as any).name || ""
          : String(e.target);
      if (srcId !== nodeId) connectedNodeIds.add(srcId);
      if (tgtId !== nodeId) connectedNodeIds.add(tgtId);
    }

    const connectedNodes = allNodes.filter((n) =>
      connectedNodeIds.has(n.id || n.name || ""),
    );

    const risks = connectedNodes.filter((n) => n._labels?.[0] === "Risk");
    const entities = connectedNodes.filter((n) => n._labels?.[0] === "Entity");
    const regions = connectedNodes.filter((n) => n._labels?.[0] === "Region");
    const signals = connectedNodes.filter((n) => n._labels?.[0] === "Signal");
    const criticalRisks = risks.filter((n) => (n.severity ?? 0) >= 7);

    let summary = "";
    if (label === "Entity") {
      if (risks.length > 0) {
        summary = `Connected to ${risks.length} risk${risks.length !== 1 ? "s" : ""}`;
        if (criticalRisks.length > 0)
          summary += `, ${criticalRisks.length} critical`;
      } else {
        summary = `${connectedEdges.length} connection${connectedEdges.length !== 1 ? "s" : ""}`;
      }
    } else if (label === "Risk") {
      const parts: string[] = [];
      if (entities.length > 0)
        parts.push(
          `${entities.length} entit${entities.length === 1 ? "y" : "ies"}`,
        );
      if (regions.length > 0)
        parts.push(
          `${regions.length} region${regions.length !== 1 ? "s" : ""}`,
        );
      summary = parts.length > 0 ? `Affects ${parts.join(" and ")}` : "";
    } else if (label === "Region") {
      summary =
        risks.length > 0
          ? `${risks.length} risk${risks.length !== 1 ? "s" : ""} in this region`
          : "";
    } else if (label === "Signal") {
      summary =
        risks.length > 0
          ? `Generated ${risks.length} risk${risks.length !== 1 ? "s" : ""}`
          : "";
    }

    return {
      total: connectedEdges.length,
      risks,
      entities,
      regions,
      signals,
      criticalRisks,
      summary,
    };
  }, [graphData, nodeId, label]);

  return (
    <div className="flex h-full w-full flex-col border-l border-border bg-card/95 backdrop-blur-sm">
      {/* ── Header ──────────────────────────────────────── */}
      <div className="border-b border-border p-4">
        <div className="flex items-start justify-between">
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${bgClass} ${colorClass}`}
          >
            <Icon className="h-3 w-3" />
            {label}
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1 hover:bg-muted/50 text-muted-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <h3 className="mt-2 text-sm font-semibold text-foreground leading-tight">
          {displayName}
        </h3>
        {connectionInfo?.summary && (
          <p className="mt-1 text-xs text-muted-foreground">
            {connectionInfo.summary}
          </p>
        )}
      </div>

      {/* ── Content ─────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* ── Risk node ─────────────────────────────────── */}
        {label === "Risk" && (
          <>
            {/* Severity bar */}
            {node.severity != null && (
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs text-muted-foreground">
                    Severity
                  </span>
                  <Badge
                    variant={
                      node.severity >= 7
                        ? "critical"
                        : node.severity >= 4
                          ? "warning"
                          : "default"
                    }
                  >
                    {node.severity}/10
                  </Badge>
                </div>
                <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${SEVERITY_COLORS[getSeverityLevel(node.severity)]}`}
                    style={{ width: `${node.severity * 10}%` }}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {node.category && (
                <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                  <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">
                    Category
                  </span>
                  <span className="text-xs font-medium text-foreground capitalize">
                    {node.category}
                  </span>
                </div>
              )}
              {node.alert_level && (
                <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                  <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">
                    Alert
                  </span>
                  <Badge
                    variant={
                      node.alert_level === "critical"
                        ? "critical"
                        : node.alert_level === "warning"
                          ? "warning"
                          : "default"
                    }
                  >
                    {node.alert_level}
                  </Badge>
                </div>
              )}
              {node.sentiment != null && (
                <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                  <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">
                    Sentiment
                  </span>
                  <span className="text-xs font-medium text-foreground">
                    {node.sentiment.toFixed(2)}
                  </span>
                </div>
              )}
              {node.detected_at && (
                <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                  <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">
                    Detected
                  </span>
                  <span className="text-xs font-medium text-foreground">
                    {typeof node.detected_at === "string"
                      ? new Date(node.detected_at).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                        })
                      : "—"}
                  </span>
                </div>
              )}
            </div>

            {/* Summary */}
            {node.summary && (
              <div>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1.5">
                  Summary
                </p>
                <p className="text-xs text-foreground/80 leading-relaxed">
                  {node.summary.length > 200
                    ? node.summary.slice(0, 200) + "…"
                    : node.summary}
                </p>
              </div>
            )}

            {/* View Full Risk link */}
            <Link
              href={`/risks/${nodeId}`}
              className="flex items-center justify-between rounded-lg border border-border bg-muted/20 p-3 text-sm text-foreground hover:bg-muted/40 transition-colors group"
            >
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
                <span className="text-xs font-medium">
                  View Full Risk Detail
                </span>
              </div>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
            </Link>
          </>
        )}

        {/* ── Entity node ───────────────────────────────── */}
        {label === "Entity" && (
          <>
            {node.type && (
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <span className="block text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
                  Entity Type
                </span>
                <span className="text-sm font-medium text-foreground capitalize">
                  {node.type}
                </span>
              </div>
            )}
            {node.risk_count != null && (
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <span className="block text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
                  Connected Risks
                </span>
                <span className="text-lg font-bold text-foreground">
                  {node.risk_count}
                </span>
              </div>
            )}
            {/* Connected critical risks */}
            {connectionInfo &&
              connectionInfo.criticalRisks.length > 0 && (
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2">
                    Critical Risks
                  </p>
                  <div className="space-y-1.5">
                    {connectionInfo.criticalRisks.slice(0, 3).map((r) => (
                      <Link
                        key={r.id || r.name}
                        href={`/risks/${r.id || r.name}`}
                        className="flex items-center justify-between rounded-md border border-red-500/20 bg-red-500/5 px-2.5 py-1.5 text-xs hover:bg-red-500/10 transition-colors"
                      >
                        <span className="text-foreground truncate max-w-[180px]">
                          {r.title || r.name || r.id}
                        </span>
                        <Badge variant="critical">
                          {r.severity ?? "?"}/10
                        </Badge>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
          </>
        )}

        {/* ── Signal node ───────────────────────────────── */}
        {label === "Signal" && (
          <>
            {node.source && (
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <span className="block text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
                  Source
                </span>
                <span className="text-sm font-medium text-foreground">
                  {formatSourceName(node.source)}
                </span>
              </div>
            )}
            {node.title && (
              <div>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1.5">
                  Original Title
                </p>
                <p className="text-xs text-foreground/80 leading-relaxed">
                  {node.title}
                </p>
              </div>
            )}
            {node.published_at && (
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <span className="block text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
                  Published
                </span>
                <span className="text-sm text-foreground">
                  {new Date(node.published_at).toLocaleDateString("en-US", {
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
              </div>
            )}
          </>
        )}

        {/* ── Region node ───────────────────────────────── */}
        {label === "Region" && (
          <>
            <div className="rounded-lg border border-border bg-muted/20 p-3">
              <span className="block text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
                Region
              </span>
              <span className="text-sm font-medium text-foreground">
                {node.name}
              </span>
            </div>
            {connectionInfo && connectionInfo.risks.length > 0 && (
              <div>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2">
                  Top Risks in Region
                </p>
                <div className="space-y-1.5">
                  {connectionInfo.risks
                    .sort((a, b) => (b.severity ?? 0) - (a.severity ?? 0))
                    .slice(0, 4)
                    .map((r) => (
                      <Link
                        key={r.id || r.name}
                        href={`/risks/${r.id || r.name}`}
                        className="flex items-center justify-between rounded-md border border-border bg-muted/20 px-2.5 py-1.5 text-xs hover:bg-muted/40 transition-colors"
                      >
                        <span className="text-foreground truncate max-w-[160px]">
                          {r.title || r.name || r.id}
                        </span>
                        <Badge
                          variant={
                            (r.severity ?? 0) >= 7
                              ? "critical"
                              : (r.severity ?? 0) >= 4
                                ? "warning"
                                : "default"
                          }
                        >
                          {r.severity ?? "?"}/10
                        </Badge>
                      </Link>
                    ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* ── Connection Summary (all types) ──────────── */}
        {connectionInfo && connectionInfo.total > 0 && (
          <div>
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2">
              Connections
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {connectionInfo.risks.length > 0 && (
                <div className="flex items-center gap-1.5 rounded-md bg-red-500/5 border border-red-500/10 px-2 py-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                  <span className="text-[10px] text-muted-foreground">
                    {connectionInfo.risks.length} Risks
                  </span>
                </div>
              )}
              {connectionInfo.entities.length > 0 && (
                <div className="flex items-center gap-1.5 rounded-md bg-indigo-500/5 border border-indigo-500/10 px-2 py-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                  <span className="text-[10px] text-muted-foreground">
                    {connectionInfo.entities.length} Entities
                  </span>
                </div>
              )}
              {connectionInfo.regions.length > 0 && (
                <div className="flex items-center gap-1.5 rounded-md bg-green-500/5 border border-green-500/10 px-2 py-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
                  <span className="text-[10px] text-muted-foreground">
                    {connectionInfo.regions.length} Regions
                  </span>
                </div>
              )}
              {connectionInfo.signals.length > 0 && (
                <div className="flex items-center gap-1.5 rounded-md bg-purple-500/5 border border-purple-500/10 px-2 py-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-purple-500" />
                  <span className="text-[10px] text-muted-foreground">
                    {connectionInfo.signals.length} Signals
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Footer actions ──────────────────────────────── */}
      <div className="border-t border-border p-3 space-y-2">
        <button
          onClick={() => onExpand(nodeId)}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          <Expand className="h-3.5 w-3.5" />
          Explore Neighborhood
        </button>
        {label === "Risk" && (
          <Link
            href={`/risks/${nodeId}`}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-muted/50 transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open Risk Detail
          </Link>
        )}
      </div>
    </div>
  );
}

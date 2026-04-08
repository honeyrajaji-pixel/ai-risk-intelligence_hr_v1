"use client";

import React, { useEffect, useRef, useState, useMemo, useCallback } from "react";
import dynamic from "next/dynamic";
import { RefreshCw, Loader2, X, Network, ChevronRight } from "lucide-react";
import { useGraphStore } from "@/stores/useGraphStore";
import GraphStatsBar from "@/components/graph/GraphStatsBar";
import GraphSearch from "@/components/graph/GraphSearch";
import NodeDetailPanel from "@/components/graph/NodeDetailPanel";
import GraphInsightsPanel from "@/components/graph/GraphInsightsPanel";
import type { GraphNode, GraphNodeLabel } from "@/lib/types";

// SSR-safe dynamic import for canvas component
const GraphCanvas = dynamic(() => import("@/components/graph/GraphCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
    </div>
  ),
});

/* ── filter pill config ──────────────────────────────────── */
const FILTER_PILLS: { label: GraphNodeLabel; dot: string }[] = [
  { label: "Risk", dot: "bg-red-500" },
  { label: "Entity", dot: "bg-indigo-500" },
  { label: "Region", dot: "bg-green-500" },
  { label: "Signal", dot: "bg-purple-500" },
];

export default function GraphPage() {
  const {
    graphData,
    stats,
    selectedNode,
    filters,
    pinnedFilters,
    initialLoadDone,
    loadingOverview,
    fetchStats,
    fetchOverview,
    expandNode,
    startFromSearch,
    selectNode,
    toggleFilter,
    removePinnedFilter,
    clearPinnedFilters,
  } = useGraphStore();

  /* ── breadcrumb navigation ────────────────────────────────── */
  const [breadcrumbs, setBreadcrumbs] = useState<Array<{ id: string; label: string }>>([]);

  /* ── canvas sizing ─────────────────────────────────────── */
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setDimensions({ width: Math.floor(width), height: Math.floor(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [initialLoadDone]);

  /* ── initial data load ─────────────────────────────────── */
  useEffect(() => {
    fetchStats();
    // Don't fetch overview on mount — wait for user to search
  }, [fetchStats]);

  /* ── filtered data ─────────────────────────────────────── */
  const filteredData = useMemo(() => {
    const activeLabels = new Set(
      (Object.entries(filters) as [GraphNodeLabel, boolean][])
        .filter(([, v]) => v)
        .map(([k]) => k),
    );

    // Create shallow copies so react-force-graph detects the change
    // (the library mutates node objects in-place with x/y/vx/vy)
    const visibleNodes = graphData.nodes
      .filter((n) => {
        const nodeLabel = n._labels?.[0] || "Entity";
        return activeLabels.has(nodeLabel as GraphNodeLabel);
      })
      .map((n) => ({ ...n }));

    const visibleIds = new Set(
      visibleNodes.map((n) => n.id || n.name || ""),
    );

    const visibleEdges = graphData.edges
      .filter((e) => {
        const srcId =
          typeof e.source === "object" && e.source !== null
            ? (e.source as any).id || (e.source as any).name || ""
            : String(e.source);
        const tgtId =
          typeof e.target === "object" && e.target !== null
            ? (e.target as any).id || (e.target as any).name || ""
            : String(e.target);
        return visibleIds.has(srcId) && visibleIds.has(tgtId);
      })
      .map((e) => ({
        ...e,
        // Reset source/target to string IDs (library may have replaced with objects)
        source: typeof e.source === "object" && e.source !== null
          ? (e.source as any).id || (e.source as any).name || ""
          : e.source,
        target: typeof e.target === "object" && e.target !== null
          ? (e.target as any).id || (e.target as any).name || ""
          : e.target,
      }));

    return { nodes: visibleNodes, edges: visibleEdges };
  }, [graphData, filters]);

  /* ── dark mode detection ───────────────────────────────── */
  const [isDark, setIsDark] = useState(false);
  useEffect(() => {
    const check = () =>
      setIsDark(document.documentElement.classList.contains("dark"));
    check();
    const obs = new MutationObserver(check);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => obs.disconnect();
  }, []);

  /* ── handlers ──────────────────────────────────────────── */
  const handleNodeClick = useCallback(
    (node: GraphNode) => selectNode(node),
    [selectNode],
  );

  const handleNodeDoubleClick = useCallback(
    (node: GraphNode) => {
      const id = node.id || node.name || "";
      const displayName = node.title || node.name || node.id || "Node";
      if (id) {
        expandNode(id, 2);
        setBreadcrumbs((prev) => {
          // Don't add duplicate consecutive breadcrumbs
          if (prev.length > 0 && prev[prev.length - 1].id === id) return prev;
          return [...prev, { id, label: displayName }];
        });
      }
    },
    [expandNode],
  );

  const handleBreadcrumbClick = useCallback(
    (bc: { id: string; label: string }) => {
      // Trim breadcrumbs to this point
      setBreadcrumbs((prev) => {
        const idx = prev.findIndex((b) => b.id === bc.id);
        return idx >= 0 ? prev.slice(0, idx + 1) : prev;
      });
      // Re-expand from this node
      startFromSearch(bc.id, 2);
    },
    [startFromSearch],
  );

  const handleRefresh = useCallback(() => {
    fetchStats();
    fetchOverview(40);
  }, [fetchStats, fetchOverview]);

  const handleExpandFromPanel = useCallback(
    (nodeId: string) => {
      expandNode(nodeId, 2);
      // Find display name from current graph data
      const node = graphData.nodes.find(
        (n) => (n.id || n.name || "") === nodeId,
      );
      const displayName = node
        ? node.title || node.name || node.id || "Node"
        : nodeId;
      setBreadcrumbs((prev) => {
        if (prev.length > 0 && prev[prev.length - 1].id === nodeId) return prev;
        return [...prev, { id: nodeId, label: displayName }];
      });
    },
    [expandNode, graphData.nodes],
  );

  return (
    <div className="flex flex-col gap-4" style={{ height: "calc(100vh - 8rem)" }}>
      {/* ── Header ────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            Knowledge Graph
          </h1>
          <p className="text-sm text-muted-foreground">
            Explore risk correlations and entity relationships
          </p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={loadingOverview}
          className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground hover:bg-muted/50 disabled:opacity-50 transition-colors"
        >
          <RefreshCw
            className={`h-4 w-4 ${loadingOverview ? "animate-spin" : ""}`}
          />
          Refresh
        </button>
      </div>

      {/* ── Stats ─────────────────────────────────────────── */}
      {initialLoadDone && <GraphStatsBar stats={stats} />}

      {/* ── Empty State (search-first) ────────────────────── */}
      {!initialLoadDone && !loadingOverview && (
        <div className="flex flex-col items-center justify-center h-[60vh] text-center">
          <Network className="h-16 w-16 text-muted-foreground/30 mb-4" />
          <h2 className="text-xl font-semibold text-foreground mb-2">
            Explore Risk Connections
          </h2>
          <p className="text-muted-foreground mb-6 max-w-md">
            Search for a risk, entity, or region to visualize how threats are
            connected
          </p>
          <div className="w-full max-w-md">
            <GraphSearch onEntrySelect={(result) => startFromSearch(result.id, 2)} />
          </div>
          <button
            onClick={handleRefresh}
            className="mt-4 text-xs text-muted-foreground hover:text-foreground transition-colors underline underline-offset-2"
          >
            Or load overview graph
          </button>
        </div>
      )}

      {/* ── Loading state for initial load ────────────────── */}
      {!initialLoadDone && loadingOverview && (
        <div className="flex flex-col items-center justify-center h-[60vh]">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">Loading graph data...</p>
        </div>
      )}

      {/* ── Graph view (shown after initial load) ─────────── */}
      {initialLoadDone && (
        <>
          {/* ── Search + Filter pills ─────────────────────── */}
          <div className="flex flex-wrap items-center gap-3">
            <GraphSearch onEntrySelect={(result) => startFromSearch(result.id, 2)} />
            <div className="flex items-center gap-1.5">
              {FILTER_PILLS.map(({ label, dot }) => (
                <button
                  key={label}
                  onClick={() => toggleFilter(label)}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    filters[label]
                      ? "border-border bg-card text-foreground"
                      : "border-transparent bg-muted/30 text-muted-foreground line-through"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${dot} ${
                      !filters[label] ? "opacity-30" : ""
                    }`}
                  />
                  {label}
                </button>
              ))}
            </div>
            <span className="ml-auto text-xs text-muted-foreground">
              {filteredData.nodes.length} nodes · {filteredData.edges.length} edges
              {loadingOverview && " · Loading..."}
            </span>
          </div>

          {/* ── Breadcrumbs ────────────────────────────────── */}
          {breadcrumbs.length > 0 && (
            <div className="flex items-center gap-1 text-sm text-muted-foreground">
              {breadcrumbs.map((bc, i) => (
                <React.Fragment key={bc.id}>
                  {i > 0 && <ChevronRight className="h-3 w-3" />}
                  <button
                    onClick={() => handleBreadcrumbClick(bc)}
                    className={`hover:text-foreground transition-colors ${
                      i === breadcrumbs.length - 1
                        ? "text-foreground font-medium"
                        : ""
                    }`}
                  >
                    {bc.label}
                  </button>
                </React.Fragment>
              ))}
            </div>
          )}

          {/* ── Pinned Filter Chips ───────────────────────── */}
          {pinnedFilters.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Focused on:</span>
              {pinnedFilters.map((p) => (
                <span
                  key={p.id}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                    p.label === "Risk"
                      ? "border-red-500/30 bg-red-500/10 text-red-400"
                      : p.label === "Entity"
                        ? "border-indigo-500/30 bg-indigo-500/10 text-indigo-400"
                        : p.label === "Region"
                          ? "border-green-500/30 bg-green-500/10 text-green-400"
                          : "border-purple-500/30 bg-purple-500/10 text-purple-400"
                  }`}
                >
                  {p.display_name}
                  <button
                    onClick={() => removePinnedFilter(p.id)}
                    className="rounded-full p-0.5 hover:bg-white/10 transition-colors"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              <button
                onClick={clearPinnedFilters}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                Clear all
              </button>
            </div>
          )}

          {/* ── Split: Canvas + Insights Panel ────────────── */}
          <div className="flex flex-1 min-h-0 gap-0 overflow-hidden rounded-lg border border-border">
            {/* Graph Canvas (left side) */}
            <div className="relative flex-1 min-w-0 bg-card">
              <div ref={containerRef} className="absolute inset-0">
                {loadingOverview && filteredData.nodes.length === 0 ? (
                  <div className="flex h-full items-center justify-center">
                    <div className="text-center">
                      <Loader2 className="mx-auto h-8 w-8 animate-spin text-muted-foreground" />
                      <p className="mt-2 text-sm text-muted-foreground">
                        Loading graph data...
                      </p>
                    </div>
                  </div>
                ) : filteredData.nodes.length === 0 ? (
                  <div className="flex h-full items-center justify-center">
                    <p className="text-sm text-muted-foreground">
                      No graph data available. Process signals to populate the
                      knowledge graph.
                    </p>
                  </div>
                ) : (
                  <GraphCanvas
                    nodes={filteredData.nodes}
                    edges={filteredData.edges}
                    selectedNodeId={
                      selectedNode
                        ? selectedNode.id || selectedNode.name || null
                        : null
                    }
                    onNodeClick={handleNodeClick}
                    onNodeDoubleClick={handleNodeDoubleClick}
                    width={dimensions.width}
                    height={dimensions.height}
                    isDark={isDark}
                  />
                )}

                {/* Legend overlay */}
                {filteredData.nodes.length > 0 && (
                  <div className="absolute bottom-3 left-3 flex items-center gap-3 rounded-md bg-card/80 backdrop-blur-sm border border-border px-3 py-1.5 text-[10px] text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-red-500" /> Risk
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-indigo-500" /> Entity
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-green-500" /> Region
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-purple-500" /> Signal
                    </span>
                    <span className="border-l border-border pl-3">
                      Click · Double-click: expand
                    </span>
                  </div>
                )}
              </div>

              {/* Detail Panel -- overlay on right side of canvas */}
              {selectedNode && (
                <div className="absolute right-0 top-0 bottom-0 z-10 w-80 shadow-2xl">
                  <NodeDetailPanel
                    node={selectedNode}
                    onClose={() => selectNode(null)}
                    onExpand={handleExpandFromPanel}
                    graphData={graphData}
                  />
                </div>
              )}
            </div>

            {/* Insights Panel (right side) */}
            {filteredData.nodes.length > 0 && !selectedNode && (
              <div className="w-72 shrink-0">
                <GraphInsightsPanel
                  nodes={filteredData.nodes}
                  edges={filteredData.edges}
                  onNodeSelect={handleNodeClick}
                />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

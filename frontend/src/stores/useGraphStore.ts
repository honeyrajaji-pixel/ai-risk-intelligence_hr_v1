"use client";

import { create } from "zustand";
import api from "@/lib/api";
import type {
  GraphNode,
  GraphEdge,
  GraphData,
  GraphStats,
  GraphSearchResult,
  GraphNodeLabel,
} from "@/lib/types";

interface GraphFilters {
  Risk: boolean;
  Entity: boolean;
  Region: boolean;
  Signal: boolean;
}

interface GraphState {
  // Data
  graphData: { nodes: GraphNode[]; edges: GraphEdge[] };
  stats: GraphStats | null;
  searchResults: GraphSearchResult[];

  // Selection
  selectedNode: GraphNode | null;
  expandedNodes: Set<string>;

  // Filters
  filters: GraphFilters;
  pinnedFilters: GraphSearchResult[];

  // UX state
  initialLoadDone: boolean;

  // Loading states
  loadingOverview: boolean;
  loadingSearch: boolean;
  loadingExpand: boolean;
  loadingStats: boolean;

  // Actions
  fetchStats: () => Promise<void>;
  fetchOverview: (limit?: number) => Promise<void>;
  searchNodes: (q: string) => Promise<void>;
  expandNode: (nodeId: string, depth?: number) => Promise<void>;
  startFromSearch: (nodeId: string, depth?: number) => Promise<void>;
  mergeGraphData: (incoming: GraphData) => void;
  selectNode: (node: GraphNode | null) => void;
  toggleFilter: (label: GraphNodeLabel) => void;
  addPinnedFilter: (result: GraphSearchResult) => void;
  removePinnedFilter: (id: string) => void;
  clearPinnedFilters: () => void;
  clearGraph: () => void;
}

export const useGraphStore = create<GraphState>((set, get) => ({
  graphData: { nodes: [], edges: [] },
  stats: null,
  searchResults: [],
  selectedNode: null,
  expandedNodes: new Set(),
  filters: { Risk: true, Entity: true, Region: true, Signal: true },
  pinnedFilters: [],
  initialLoadDone: false,
  loadingOverview: false,
  loadingSearch: false,
  loadingExpand: false,
  loadingStats: false,

  fetchStats: async () => {
    set({ loadingStats: true });
    try {
      const { data } = await api.get<GraphStats>("/graph/stats");
      set({ stats: data, loadingStats: false });
    } catch {
      set({ loadingStats: false });
    }
  },

  fetchOverview: async (limit = 40) => {
    set({ loadingOverview: true });
    try {
      const { data } = await api.get<GraphData>("/graph/overview", {
        params: { entity_limit: 10, limit },
      });
      // Replace graph data on initial load
      set({
        graphData: { nodes: data.nodes, edges: data.edges },
        loadingOverview: false,
        initialLoadDone: true,
      });
    } catch {
      set({ loadingOverview: false });
    }
  },

  searchNodes: async (q: string) => {
    set({ loadingSearch: true });
    try {
      if (!q.trim()) {
        // Empty query: fetch top entities (most connected) as suggestions
        const { data } = await api.get<{ nodes: any[] }>("/graph/overview", {
          params: { entity_limit: 10, limit: 0 },
        });
        const results: GraphSearchResult[] = (data.nodes || [])
          .filter((n: any) => n._labels?.[0] === "Entity")
          .slice(0, 10)
          .map((n: any) => ({
            id: n.id || n.name || "",
            label: "Entity" as const,
            display_name: n.name || n.title || n.id || "",
            type: n.type || null,
            risk_count: n.risk_count || null,
          }));
        set({ searchResults: results, loadingSearch: false });
      } else {
        const { data } = await api.get<GraphSearchResult[]>("/graph/search", {
          params: { q, limit: 15 },
        });
        set({ searchResults: data, loadingSearch: false });
      }
    } catch {
      set({ searchResults: [], loadingSearch: false });
    }
  },

  expandNode: async (nodeId: string, depth = 2) => {
    const { expandedNodes } = get();
    if (expandedNodes.has(nodeId)) return; // Already expanded

    set({ loadingExpand: true });
    try {
      const { data } = await api.get<GraphData>("/graph/explore", {
        params: { node_id: nodeId, depth, limit: 50 },
      });

      const newExpanded = new Set(expandedNodes);
      newExpanded.add(nodeId);
      set({ expandedNodes: newExpanded });

      get().mergeGraphData(data);
    } catch {
      // silently fail
    }
    set({ loadingExpand: false });
  },

  startFromSearch: async (nodeId: string, depth = 2) => {
    set({ loadingOverview: true });
    try {
      const { data } = await api.get<GraphData>("/graph/explore", {
        params: { node_id: nodeId, depth, limit: 50 },
      });
      const newExpanded = new Set(get().expandedNodes);
      newExpanded.add(nodeId);
      set({
        graphData: { nodes: data.nodes, edges: data.edges },
        expandedNodes: newExpanded,
        loadingOverview: false,
        initialLoadDone: true,
      });
    } catch {
      set({ loadingOverview: false });
    }
  },

  mergeGraphData: (incoming: GraphData) => {
    const { graphData } = get();

    // Deduplicate nodes by id
    const nodeMap = new Map<string, GraphNode>();
    for (const n of graphData.nodes) {
      const id = n.id || n.name || "";
      if (id) nodeMap.set(id, n);
    }
    for (const n of incoming.nodes) {
      const id = n.id || n.name || "";
      if (id) nodeMap.set(id, n);
    }

    // Deduplicate edges by source-type-target key
    const edgeMap = new Map<string, GraphEdge>();
    for (const e of graphData.edges) {
      const key = `${e.source}-${e.type}-${e.target}`;
      edgeMap.set(key, e);
    }
    for (const e of incoming.edges) {
      const key = `${e.source}-${e.type}-${e.target}`;
      edgeMap.set(key, e);
    }

    set({
      graphData: {
        nodes: Array.from(nodeMap.values()),
        edges: Array.from(edgeMap.values()),
      },
    });
  },

  selectNode: (node: GraphNode | null) => {
    set({ selectedNode: node });
  },

  toggleFilter: (label: GraphNodeLabel) => {
    set((state) => ({
      filters: { ...state.filters, [label]: !state.filters[label] },
    }));
  },

  addPinnedFilter: (result: GraphSearchResult) => {
    const { pinnedFilters } = get();
    // Don't add duplicates
    if (pinnedFilters.some((p) => p.id === result.id)) return;
    set({ pinnedFilters: [...pinnedFilters, result] });
    // Also expand this node's neighborhood
    get().expandNode(result.id, 2);
  },

  removePinnedFilter: (id: string) => {
    set((state) => ({
      pinnedFilters: state.pinnedFilters.filter((p) => p.id !== id),
    }));
  },

  clearPinnedFilters: () => {
    set({ pinnedFilters: [] });
  },

  clearGraph: () => {
    set({
      graphData: { nodes: [], edges: [] },
      selectedNode: null,
      expandedNodes: new Set(),
      searchResults: [],
      pinnedFilters: [],
      initialLoadDone: false,
    });
  },
}));

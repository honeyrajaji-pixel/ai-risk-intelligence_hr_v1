"use client";

import { create } from "zustand";
import api from "@/lib/api";
import { useContextStore } from "./useContextStore";

interface ThreatCluster {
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
}

interface TrendData {
  [category: string]: {
    this_week: number;
    last_week: number;
    change_pct: number;
    direction: "up" | "down" | "stable" | "new";
  };
}

interface ActionItem {
  urgency: string;
  text: string;
  category?: string;
  severity?: number;
  risk_count?: number;
  risk_ids?: string[];
  cluster_title?: string;
}

interface BriefingState {
  narrative: string | null;
  clusters: ThreatCluster[];
  trends: TrendData | null;
  actions: ActionItem[];
  briefDate: string | null;
  totalRisks: number;
  criticalRisks: number;
  loading: boolean;
  generating: boolean;
  error: string | null;
  fetchLatest: () => Promise<void>;
  generate: () => Promise<void>;
}

export const useBriefingStore = create<BriefingState>((set) => ({
  narrative: null,
  clusters: [],
  trends: null,
  actions: [],
  briefDate: null,
  totalRisks: 0,
  criticalRisks: 0,
  loading: false,
  generating: false,
  error: null,

  fetchLatest: async () => {
    set({ loading: true, error: null });
    try {
      const { selectedRegions } = useContextStore.getState();
      const params: Record<string, string> = {};
      if (selectedRegions.length > 0) params.region = selectedRegions.join(",");
      const { data } = await api.get("/briefing/latest", { params });
      set({
        narrative: data.narrative,
        clusters: data.clusters || [],
        trends: data.trends,
        actions: data.actions || [],
        briefDate: data.brief_date,
        totalRisks: data.total_risks || 0,
        criticalRisks: data.critical_risks || 0,
        loading: false,
      });
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to load brief", loading: false });
    }
  },

  generate: async () => {
    set({ generating: true, error: null });
    try {
      const { selectedRegions } = useContextStore.getState();
      const params: Record<string, string> = {};
      if (selectedRegions.length > 0) params.region = selectedRegions.join(",");
      const { data } = await api.post("/briefing/generate", null, { params });
      set({
        narrative: data.narrative,
        clusters: data.clusters || [],
        trends: data.trends,
        actions: data.actions || [],
        briefDate: data.brief_date,
        totalRisks: data.total_risks || 0,
        criticalRisks: data.critical_risks || 0,
        generating: false,
      });
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to generate brief", generating: false });
    }
  },
}));

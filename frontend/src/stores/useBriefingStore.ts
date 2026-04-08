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

interface DomainVariableImpact {
  variable: string;
  name: string;
  signal_count: number;
  dominant_magnitude: string;
  dominant_direction: string;
  summary: string;
}

interface BriefingState {
  narrative: string | null;
  clusters: ThreatCluster[];
  trends: TrendData | null;
  actions: ActionItem[];
  domainVariableSummary: DomainVariableImpact[];
  briefDate: string | null;
  totalRisks: number;
  criticalRisks: number;
  days: number;
  loading: boolean;
  generating: boolean;
  error: string | null;
  setDays: (days: number) => void;
  fetchLatest: () => Promise<void>;
  generate: () => Promise<void>;
}

export const useBriefingStore = create<BriefingState>((set, get) => ({
  narrative: null,
  clusters: [],
  trends: null,
  actions: [],
  domainVariableSummary: [],
  briefDate: null,
  totalRisks: 0,
  criticalRisks: 0,
  days: 7,
  loading: false,
  generating: false,
  error: null,

  setDays: (days: number) => set({ days }),

  fetchLatest: async () => {
    set({ loading: true, error: null });
    try {
      const { selectedRegions, selectedDomain } = useContextStore.getState();
      const params: Record<string, string> = {};
      if (selectedRegions.length > 0) params.region = selectedRegions.join(",");
      if (selectedDomain) params.domain = selectedDomain;
      const { data } = await api.get("/briefing/latest", { params });
      set({
        narrative: data.narrative,
        clusters: data.clusters || [],
        trends: data.trends,
        actions: data.actions || [],
        domainVariableSummary: data.domain_variable_summary || [],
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
      const { selectedRegions, selectedDomain } = useContextStore.getState();
      const { days } = get();
      const params: Record<string, any> = {};
      if (selectedRegions.length > 0) params.region = selectedRegions.join(",");
      if (selectedDomain) params.domain = selectedDomain;
      params.days = days;
      const { data } = await api.post("/briefing/generate", null, { params });
      set({
        narrative: data.narrative,
        clusters: data.clusters || [],
        trends: data.trends,
        actions: data.actions || [],
        domainVariableSummary: data.domain_variable_summary || [],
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

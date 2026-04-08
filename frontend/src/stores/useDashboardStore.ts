"use client";

import { create } from "zustand";
import api from "@/lib/api";
import type { RadarDataPoint, TrendDataPoint, ThemeDataPoint } from "@/lib/types";
import { useContextStore } from "./useContextStore";

interface DashboardSummary {
  total_signals: number;
  total_risks: number;
  total_alerts: number;
  critical_alerts: number;
  avg_severity: number;
  signals_today: number;
  risks_today: number;
}

interface DashboardState {
  summary: DashboardSummary | null;
  radarData: RadarDataPoint[];
  trendData: TrendDataPoint[];
  topRisks: any[];
  themeData: ThemeDataPoint[];
  dateMode: "published" | "ingested";
  loading: boolean;
  error: string | null;
  setDateMode: (mode: "published" | "ingested") => void;
  fetchSummary: () => Promise<void>;
  fetchRadar: () => Promise<void>;
  fetchTrends: () => Promise<void>;
  fetchTopRisks: () => Promise<void>;
  fetchThemes: () => Promise<void>;
  fetchAll: () => Promise<void>;
}

export const useDashboardStore = create<DashboardState>((set, get) => ({
  summary: null,
  radarData: [],
  trendData: [],
  topRisks: [],
  themeData: [],
  dateMode: "published",
  loading: false,
  error: null,

  setDateMode: (mode) => {
    set({ dateMode: mode });
    // Refetch data with new date mode
    const store = useDashboardStore.getState();
    store.fetchAll();
  },

  fetchSummary: async () => {
    try {
      const params: Record<string, any> = {};
      const { selectedRegions, selectedDomain } = useContextStore.getState();
      if (selectedRegions.length > 0) params.region = selectedRegions.join(",");
      if (selectedDomain) params.domain = selectedDomain;
      params.date_mode = get().dateMode;
      const { data } = await api.get("/dashboard/summary", { params });
      set({ summary: data });
    } catch (e: any) {
      set({ error: e.message });
    }
  },

  fetchRadar: async () => {
    try {
      const params: Record<string, any> = {};
      const { selectedRegions, selectedDomain } = useContextStore.getState();
      if (selectedRegions.length > 0) params.region = selectedRegions.join(",");
      if (selectedDomain) params.domain = selectedDomain;
      const { data } = await api.get("/dashboard/radar", { params });
      set({ radarData: data });
    } catch (e: any) {
      set({ error: e.message });
    }
  },

  fetchTrends: async () => {
    try {
      const params: Record<string, any> = {};
      const { selectedRegions, selectedDomain } = useContextStore.getState();
      if (selectedRegions.length > 0) params.region = selectedRegions.join(",");
      if (selectedDomain) params.domain = selectedDomain;
      params.date_mode = get().dateMode;
      const { data } = await api.get("/dashboard/trends", { params });
      set({ trendData: data });
    } catch (e: any) {
      set({ error: e.message });
    }
  },

  fetchTopRisks: async () => {
    try {
      const params: Record<string, any> = {};
      const { selectedRegions, selectedDomain } = useContextStore.getState();
      if (selectedRegions.length > 0) params.region = selectedRegions.join(",");
      if (selectedDomain) params.domain = selectedDomain;
      const { data } = await api.get("/dashboard/top-risks", { params });
      set({ topRisks: data });
    } catch (e: any) {
      set({ error: e.message });
    }
  },

  fetchThemes: async () => {
    try {
      const params: Record<string, any> = {};
      const { selectedRegions, selectedDomain } = useContextStore.getState();
      if (selectedRegions.length > 0) params.region = selectedRegions.join(",");
      if (selectedDomain) params.domain = selectedDomain;
      const { data } = await api.get("/dashboard/themes", { params });
      set({ themeData: data });
    } catch (e: any) {
      set({ error: e.message });
    }
  },

  fetchAll: async () => {
    set({ loading: true, error: null });
    const store = useDashboardStore.getState();
    await Promise.all([
      store.fetchSummary(),
      store.fetchRadar(),
      store.fetchTrends(),
      store.fetchTopRisks(),
      store.fetchThemes(),
    ]);
    set({ loading: false });
  },
}));

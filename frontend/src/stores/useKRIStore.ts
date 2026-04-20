"use client";
import { create } from "zustand";
import api from "@/lib/api";
import { useContextStore } from "./useContextStore";

export interface KRIItem {
  id: string;
  domain_slug: string;
  domain_name: string;
  variable_slug: string;
  green_max: number;
  amber_max: number;
  current_value: number | null;
  unit: string;
  /**
   * Polarity of the KRI:
   *   "higher_is_worse"  — green_max < amber_max, e.g. claims ratio
   *   "higher_is_better" — green_max > amber_max, e.g. investment yield
   * Used by the UI to flip the ≤/≥ operator and the threshold-bar gradient.
   */
  direction: "higher_is_worse" | "higher_is_better";
  status: "green" | "amber" | "red" | "unknown";
  signal_count: number;
  last_updated: string | null;
}

interface RecalculateResult {
  updated: number;
  unchanged: number;
  total_risks_analyzed: number;
  lookback_days: number;
}

interface KRIState {
  items: KRIItem[];
  loading: boolean;
  recalculating: boolean;
  error: string | null;
  lastRecalculate: RecalculateResult | null;
  fetchStatus: () => Promise<void>;
  updateValue: (variableSlug: string, domainSlug: string, value: number) => Promise<void>;
  updateThreshold: (id: string, updates: { green_max?: number; amber_max?: number; current_value?: number }) => Promise<void>;
  recalculate: (days?: number) => Promise<void>;
}

export const useKRIStore = create<KRIState>((set, get) => ({
  items: [],
  loading: false,
  recalculating: false,
  error: null,
  lastRecalculate: null,

  fetchStatus: async () => {
    set({ loading: true, error: null });
    try {
      const { selectedDomain } = useContextStore.getState();
      const params: Record<string, string> = {};
      if (selectedDomain) params.domain = selectedDomain;
      const { data } = await api.get("/kri/status", { params });
      set({ items: data, loading: false });
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to load KRI status", loading: false });
    }
  },

  updateValue: async (variableSlug, domainSlug, value) => {
    try {
      await api.put("/kri/current-values", [{ variable_slug: variableSlug, domain_slug: domainSlug, value }]);
      await get().fetchStatus();
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to update value" });
    }
  },

  updateThreshold: async (id, updates) => {
    try {
      await api.put(`/kri/thresholds/${id}`, updates);
      await get().fetchStatus();
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to update threshold" });
    }
  },

  recalculate: async (days = 30) => {
    set({ recalculating: true, error: null });
    try {
      const { selectedRegions } = useContextStore.getState();
      const params: Record<string, any> = { days };
      if (selectedRegions.length > 0) params.region = selectedRegions[0];
      const { data } = await api.post("/kri/recalculate", null, { params });
      set({ lastRecalculate: data, recalculating: false });
      await get().fetchStatus();
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Recalculation failed", recalculating: false });
    }
  },
}));

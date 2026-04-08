"use client";
import { create } from "zustand";
import api from "@/lib/api";
import { useContextStore } from "./useContextStore";

interface KRIItem {
  id: string;
  domain_slug: string;
  domain_name: string;
  variable_slug: string;
  green_max: number;
  amber_max: number;
  current_value: number | null;
  unit: string;
  status: "green" | "amber" | "red" | "unknown";
  signal_count: number;
  last_updated: string | null;
}

interface KRIState {
  items: KRIItem[];
  loading: boolean;
  error: string | null;
  fetchStatus: () => Promise<void>;
  updateValue: (variableSlug: string, domainSlug: string, value: number) => Promise<void>;
}

export const useKRIStore = create<KRIState>((set) => ({
  items: [],
  loading: false,
  error: null,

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
      // Refetch
      const { selectedDomain } = useContextStore.getState();
      const params: Record<string, string> = {};
      if (selectedDomain) params.domain = selectedDomain;
      const { data } = await api.get("/kri/status", { params });
      set({ items: data });
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to update value" });
    }
  },
}));

"use client";
import { create } from "zustand";
import api from "@/lib/api";
import { useContextStore } from "./useContextStore";

interface ScenarioTemplate {
  id: string;
  name: string;
  description: string | null;
  trigger_type: string;
  trigger_params: Record<string, any> | null;
  search_keywords: string[];
  search_categories: string[] | null;
  is_template: boolean;
}

interface ScenarioVariableResult {
  slug: string;
  signal_count: number;
  direction: string;
  magnitude: string;
  current_value: number | null;
  projected_value: number | null;
  green_max: number | null;
  amber_max: number | null;
  unit: string;
  current_status: string | null;
  projected_status: string | null;
}

interface ScenarioDomainResult {
  severity: string;
  variables: ScenarioVariableResult[];
}

interface ScenarioResult {
  scenario: { id: string; name: string; description: string | null; trigger_type: string };
  matched_risk_count: number;
  domain_impacts: Record<string, ScenarioDomainResult>;
  kri_breaches: number;
  total_degraded: number;
  narrative: string;
  matched_risk_ids: string[];
}

interface ScenarioState {
  scenarios: ScenarioTemplate[];
  result: ScenarioResult | null;
  loading: boolean;
  runningId: string | null;
  error: string | null;
  fetchScenarios: () => Promise<void>;
  runScenario: (id: string) => Promise<void>;
  createScenario: (data: {
    name: string;
    description: string;
    trigger_type: string;
    search_keywords: string[];
    search_categories: string[];
  }) => Promise<void>;
  deleteScenario: (id: string) => Promise<void>;
  clearResult: () => void;
}

export const useScenarioStore = create<ScenarioState>((set, get) => ({
  scenarios: [],
  result: null,
  loading: false,
  runningId: null,
  error: null,

  fetchScenarios: async () => {
    set({ loading: true, error: null });
    try {
      const { data } = await api.get("/scenarios");
      set({ scenarios: data, loading: false });
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to load scenarios", loading: false });
    }
  },

  runScenario: async (id) => {
    set({ runningId: id, error: null, result: null });
    try {
      const { selectedRegions } = useContextStore.getState();
      const params: Record<string, string> = {};
      if (selectedRegions.length > 0) params.region = selectedRegions[0];
      const { data } = await api.post(`/scenarios/${id}/run`, null, { params });
      set({ result: data, runningId: null });
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Scenario execution failed", runningId: null });
    }
  },

  createScenario: async (body) => {
    try {
      await api.post("/scenarios", body);
      await get().fetchScenarios();
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to create scenario" });
    }
  },

  deleteScenario: async (id) => {
    try {
      await api.delete(`/scenarios/${id}`);
      await get().fetchScenarios();
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to delete scenario" });
    }
  },

  clearResult: () => set({ result: null }),
}));

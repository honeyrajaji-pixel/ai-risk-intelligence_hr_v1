"use client";
import { create } from "zustand";
import api from "@/lib/api";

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
  narrative: string;
  matched_risk_ids: string[];
}

interface ScenarioState {
  scenarios: ScenarioTemplate[];
  result: ScenarioResult | null;
  loading: boolean;
  running: boolean;
  error: string | null;
  fetchScenarios: () => Promise<void>;
  runScenario: (id: string) => Promise<void>;
  clearResult: () => void;
}

export const useScenarioStore = create<ScenarioState>((set) => ({
  scenarios: [],
  result: null,
  loading: false,
  running: false,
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
    set({ running: true, error: null, result: null });
    try {
      const { data } = await api.post(`/scenarios/${id}/run`);
      set({ result: data, running: false });
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Scenario execution failed", running: false });
    }
  },

  clearResult: () => set({ result: null }),
}));

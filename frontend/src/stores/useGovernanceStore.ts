"use client";

import { create } from "zustand";
import api from "@/lib/api";

// ─────────────────────────────────────────────────────────────────────
// Types (mirror the governance API payload shapes)
// ─────────────────────────────────────────────────────────────────────

export interface PipelineNode {
  id: string;
  label: string;
  kind: string;
  code_ref?: string | null;
  owner?: string;
  model?: string | null;
  prompt_file?: string | null;
  sla?: string;
  failure_mode?: string;
  human_review?: boolean;
  review_date?: string;
  policies?: string[];
  regs?: string[];
  telemetry?: {
    runs_24h: number;
    success_rate: number | null;
    p50_duration_ms: number | null;
    last_run_at: string | null;
  };
}

export interface PipelineEdge {
  from: string;
  to: string;
  payload?: string;
}

export interface PipelineTopology {
  version: string;
  last_review: string;
  review_committee: string;
  nodes: PipelineNode[];
  edges: PipelineEdge[];
}

export interface AgentRow {
  agent_name: string;
  model: string | null;
  runs: number;
  success_rate: number | null;
  avg_duration_ms: number | null;
  tokens_in_total: number;
  tokens_out_total: number;
  last_run_at: string | null;
  prompt_hash: string | null;
}

export interface ModelRegistry {
  bulk: { model: string; use_case: string };
  complex: { model: string; use_case: string };
}

export interface InternalPolicy {
  slug: string;
  name: string;
  owner?: string;
  document_ref?: string;
  effective_date?: string;
  category?: string;
  description?: string;
  applicable_categories?: string[];
  keyword_patterns?: string[];
}

export interface RegulatoryFrame {
  code: string;
  name: string;
  jurisdiction: string;
  authority?: string;
  version?: string;
  description?: string;
  applicable_categories?: string[];
  key_requirements?: string[];
  keyword_patterns?: string[];
}

export interface FrameworksPayload {
  internal: InternalPolicy[];
  regulatory: RegulatoryFrame[];
}

export interface SourceRow {
  id: string;
  slug: string;
  display_name: string;
  kind: string;
  url: string | null;
  jurisdiction: string | null;
  trust_tier: number;
  enabled: boolean;
  notes: string | null;
  signals_30d: number;
  last_signal_at: string | null;
}

export interface CoverageCell {
  region: string;
  category: string;
  count: number;
}

export interface CoverageMap {
  since: string;
  regions: string[];
  categories: string[];
  cells: CoverageCell[];
}

export interface MacroSourceRow {
  code: string;
  name: string;
  tier: number;
  unit: string;
  cadence: string;
  latest_observed_at: string | null;
  observations: number;
  lag_days: number | null;
}

// ─────────────────────────────────────────────────────────────────────
// Store
// ─────────────────────────────────────────────────────────────────────

interface GovernanceState {
  topology: PipelineTopology | null;
  agents: AgentRow[];
  models: ModelRegistry | null;
  frameworks: FrameworksPayload | null;
  sources: SourceRow[];
  coverage: CoverageMap | null;
  macroSources: MacroSourceRow[];
  loading: boolean;
  error: string | null;

  fetchAll: () => Promise<void>;
  fetchModelPage: () => Promise<void>;
  fetchInputPage: () => Promise<void>;
}

export const useGovernanceStore = create<GovernanceState>((set) => ({
  topology: null,
  agents: [],
  models: null,
  frameworks: null,
  sources: [],
  coverage: null,
  macroSources: [],
  loading: false,
  error: null,

  fetchAll: async () => {
    set({ loading: true, error: null });
    try {
      const [pipeline, agents, models, frameworks, sources, coverage, macros] =
        await Promise.all([
          api.get<PipelineTopology>("/governance/pipeline"),
          api.get<AgentRow[]>("/governance/agents"),
          api.get<ModelRegistry>("/governance/models"),
          api.get<FrameworksPayload>("/governance/frameworks"),
          api.get<SourceRow[]>("/governance/sources"),
          api.get<CoverageMap>("/governance/coverage"),
          api.get<MacroSourceRow[]>("/governance/macro-sources"),
        ]);
      set({
        topology: pipeline.data,
        agents: agents.data,
        models: models.data,
        frameworks: frameworks.data,
        sources: sources.data,
        coverage: coverage.data,
        macroSources: macros.data,
        loading: false,
      });
    } catch (e: any) {
      set({ error: e.message ?? "Failed to load governance data", loading: false });
    }
  },

  fetchModelPage: async () => {
    set({ loading: true, error: null });
    try {
      const [pipeline, agents, models, frameworks] = await Promise.all([
        api.get<PipelineTopology>("/governance/pipeline"),
        api.get<AgentRow[]>("/governance/agents"),
        api.get<ModelRegistry>("/governance/models"),
        api.get<FrameworksPayload>("/governance/frameworks"),
      ]);
      set({
        topology: pipeline.data,
        agents: agents.data,
        models: models.data,
        frameworks: frameworks.data,
        loading: false,
      });
    } catch (e: any) {
      set({ error: e.message ?? "Failed to load model governance", loading: false });
    }
  },

  fetchInputPage: async () => {
    set({ loading: true, error: null });
    try {
      const [sources, coverage, macros] = await Promise.all([
        api.get<SourceRow[]>("/governance/sources"),
        api.get<CoverageMap>("/governance/coverage"),
        api.get<MacroSourceRow[]>("/governance/macro-sources"),
      ]);
      set({
        sources: sources.data,
        coverage: coverage.data,
        macroSources: macros.data,
        loading: false,
      });
    } catch (e: any) {
      set({ error: e.message ?? "Failed to load input governance", loading: false });
    }
  },
}));

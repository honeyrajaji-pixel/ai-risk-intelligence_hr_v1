"use client";

import { create } from "zustand";
import api from "@/lib/api";
import { useContextStore } from "@/stores/useContextStore";

export interface MacroVariable {
  code: string;
  name: string;
  tier: number;
  unit: string;
  cadence: string;
  is_user_shockable: boolean;
  description: string | null;
  latest_value: number | null;
  latest_date: string | null;
}

export interface MacroSeriesPoint {
  date: string;
  value: number;
}

export interface MacroLink {
  driver_code: string;
  target_code: string;
  elasticity_curated: number;
  elasticity_fitted: number | null;
  fit_r2: number | null;
  fit_sample_n: number | null;
  blend_weight_curated: number;
  lag_months: number;
  rationale: string;
  literature_ref: string | null;
}

export interface MacroMicroLink {
  driver_code: string;
  micro_slug: string;
  micro_name: string;
  business_line: string | null;
  elasticity_curated: number;
  elasticity_fitted: number | null;
  fit_r2: number | null;
  fit_sample_n: number | null;
  blend_weight_curated: number;
  lag_months: number;
  rationale: string;
  literature_ref: string | null;
}

export interface InsuranceMicroVariable {
  slug: string;
  name: string;
  category: string | null;
  description: string | null;
  baseline_value: number | null;
  baseline_unit: string | null;
  baseline_as_of: string | null;
  source_doc: string | null;
  source_url: string | null;
  source_page: number | null;
  source_type: string | null;
  kri_green_max: number | null;
  kri_amber_max: number | null;
  kri_direction: string | null;
  kri_status_now: string | null;
}

export interface ShockScenario {
  id: string;
  name: string;
  description: string | null;
  shocks_json: Record<string, { delta_pct?: number; delta_abs?: number }>;
  horizon_months: number;
  is_template: boolean;
}

export interface PeriodPoint {
  t: number;
  v: number;
  v_lo?: number;
  v_hi?: number;
  delta_pct: number;
  delta_lo?: number;
  delta_hi?: number;
  baseline: number;
  kri_status?: string;
  category?: string;
}

export interface NarrativeBlock {
  headline: string;
  drivers: string[];
  watch: string[];
  caveats: string;
}

export interface ShockRunSummary {
  id: string;
  scenario_id: string | null;
  run_at: string;
  horizon_months: number;
  shock_count: number;
  breach_red: number;
  breach_amber: number;
  breach_green: number;
  headline_motor_combined: number | null;
  headline_scr: number | null;
}

export interface SankeyNode {
  name: string;
  tier: number;
  delta_pct: number | null;
  kri_status: string | null;
}

export interface SankeyLink {
  source: number;
  target: number;
  value: number;
  elasticity: number;
  lag_months: number;
  rationale: string | null;
}

export interface SankeyData {
  nodes: SankeyNode[];
  links: SankeyLink[];
}

export interface ShockCompare {
  run_a: ShockRunResult;
  run_b: ShockRunResult;
  micro_diff: Record<
    string,
    {
      a_v: number | null;
      b_v: number | null;
      delta_v: number | null;
      a_kri: string | null;
      b_kri: string | null;
      category: string | null;
    }
  >;
  macro_diff: Record<
    string,
    { a_v: number | null; b_v: number | null; a_delta_pct: number | null; b_delta_pct: number | null }
  >;
}

export interface ShockRunResult {
  id: string;
  scenario_id: string | null;
  run_at: string;
  horizon_months: number;
  shocks_json: Record<string, { delta_pct?: number; delta_abs?: number }>;
  macro_results_json: Record<string, PeriodPoint[]>;
  micro_results_json: Record<string, PeriodPoint[]>;
  summary_json: {
    headlines: Record<string, PeriodPoint>;
    breach_count: { green?: number; amber?: number; red?: number };
    by_category: Record<string, { green: number; amber: number; red: number }>;
  };
  narrative: string | null;
  source_type?: string | null;
  source_snapshot_json?: Record<string, unknown> | null;
}

/** Provenance marker surfaced via the Prism → Macro Shock bridge. */
export interface PendingShockSource {
  type: "threat_cluster" | "manual";
  title: string;                    // for the breadcrumb
  snapshot: Record<string, unknown>; // stored verbatim on the ShockRun
}

interface MacroShockState {
  // Catalogue
  variables: MacroVariable[];
  links: MacroLink[];
  microLinks: MacroMicroLink[];
  micros: InsuranceMicroVariable[];
  scenarios: ShockScenario[];
  // User input
  shocks: Record<string, number>;
  horizonMonths: number;
  selectedSeriesCode: string | null;
  pendingSource: PendingShockSource | null;
  // Results
  result: ShockRunResult | null;
  series: MacroSeriesPoint[];
  sankey: SankeyData | null;
  runs: ShockRunSummary[];
  compare: ShockCompare | null;
  compareSelection: string[]; // up to 2 run ids
  // UI
  loading: boolean;
  running: boolean;
  error: string | null;
  // Actions
  fetchCatalogue: (vertical?: string) => Promise<void>;
  fetchSeries: (code: string) => Promise<void>;
  setShock: (code: string, deltaPct: number) => void;
  clearShock: (code: string) => void;
  setHorizon: (months: number) => void;
  applyTemplate: (scenarioId: string) => void;
  runShock: () => Promise<void>;
  fetchRuns: () => Promise<void>;
  loadRun: (runId: string) => Promise<void>;
  toggleCompareSelection: (runId: string) => void;
  fetchCompare: () => Promise<void>;
  clearCompare: () => void;
  fetchTrace: (target: string) => Promise<SankeyData | null>;
  applyPrefill: (payload: {
    shocks: Record<string, number>;
    horizon_months?: number;
    source: PendingShockSource;
  }) => void;
  clearPendingSource: () => void;
}

export const useMacroShockStore = create<MacroShockState>((set, get) => ({
  variables: [],
  links: [],
  microLinks: [],
  micros: [],
  scenarios: [],
  shocks: {},
  horizonMonths: 12,
  selectedSeriesCode: null,
  pendingSource: null,
  result: null,
  series: [],
  sankey: null,
  runs: [],
  compare: null,
  compareSelection: [],
  loading: false,
  running: false,
  error: null,

  fetchCatalogue: async (vertical?: string) => {
    set({ loading: true, error: null });
    try {
      // Thread `vertical` through every endpoint that has vertical-aware
      // filtering. /macro/links is universal (macro→macro) so stays unfiltered.
      const q = vertical ? `?vertical=${vertical}` : "";
      const [vars, links, microLinks, micros, scenarios] = await Promise.all([
        api.get<MacroVariable[]>(`/macro/variables${q}`),
        api.get<MacroLink[]>(`/macro/links${q}`),
        api.get<MacroMicroLink[]>(`/macro/micro-links${q}`),
        api.get<InsuranceMicroVariable[]>(`/insurance/micro-variables${q}`),
        api.get<ShockScenario[]>("/shock/scenarios"),
      ]);
      set({
        variables: vars.data,
        links: links.data,
        microLinks: microLinks.data,
        micros: micros.data.filter((m) => m.baseline_value != null),
        scenarios: scenarios.data,
        loading: false,
      });
    } catch (e: any) {
      set({ error: e.message ?? "Failed to load catalogue", loading: false });
    }
  },

  fetchSeries: async (code: string) => {
    try {
      const { data } = await api.get<MacroSeriesPoint[]>(
        `/macro/variables/${code}/series`
      );
      set({ series: data, selectedSeriesCode: code });
    } catch (e: any) {
      set({ error: e.message ?? "Failed to load series" });
    }
  },

  setShock: (code, deltaPct) =>
    set((s) => ({ shocks: { ...s.shocks, [code]: deltaPct } })),

  clearShock: (code) =>
    set((s) => {
      const next = { ...s.shocks };
      delete next[code];
      return { shocks: next };
    }),

  setHorizon: (months) => set({ horizonMonths: months }),

  applyTemplate: (scenarioId) => {
    const tpl = get().scenarios.find((s) => s.id === scenarioId);
    if (!tpl) return;
    const flat: Record<string, number> = {};
    Object.entries(tpl.shocks_json).forEach(([code, spec]) => {
      if (spec.delta_pct != null) flat[code] = spec.delta_pct;
    });
    set({ shocks: flat, horizonMonths: tpl.horizon_months });
  },

  runShock: async () => {
    const { shocks, horizonMonths, pendingSource, fetchRuns } = get();
    if (Object.keys(shocks).length === 0) {
      set({ error: "Apply at least one shock before running" });
      return;
    }
    set({ running: true, error: null, sankey: null });
    try {
      // Pull the active vertical from useContextStore so the simulator
      // runs against the right Domain's micros (retail_banking returns
      // retail KRIs; insurance returns insurance KRIs). Mirrored from
      // selectedDomain so it remains coherent across all controls.
      const activeVertical =
        useContextStore.getState().selectedVertical || "insurance";
      const body: Record<string, unknown> = {
        horizon_months: horizonMonths,
        domain_slug: activeVertical,
        generate_narrative: true,
        shocks: Object.fromEntries(
          Object.entries(shocks).map(([code, dp]) => [code, { delta_pct: dp }])
        ),
      };
      if (pendingSource) {
        body.source_type = pendingSource.type;
        body.source_snapshot_json = pendingSource.snapshot;
      }
      const { data } = await api.post<ShockRunResult>("/shock/run", body);
      // Keep the pending source pinned on the result so the breadcrumb stays
      // visible; clear it after a run so the next fresh shock isn't tagged.
      set({ result: data, running: false, pendingSource: null });
      // Fetch sankey + refresh history in parallel
      try {
        const sk = await api.get<SankeyData>(`/shock/runs/${data.id}/sankey`);
        set({ sankey: sk.data });
      } catch {}
      fetchRuns();
      // Re-fetch catalogue scoped to the same vertical the run targeted, so
      // SD2.1 (Macro Elasticity Matrix), SD2.2 (Macro→Micro Matrix), and the
      // shockable list all reflect the active vertical's data immediately
      // after Run — even if a downstream seed / migration changed the graph
      // between the page load and this Run.
      get().fetchCatalogue(activeVertical);
    } catch (e: any) {
      set({ error: e.response?.data?.detail ?? e.message, running: false });
    }
  },

  fetchRuns: async () => {
    try {
      const { data } = await api.get<ShockRunSummary[]>("/shock/runs?limit=20");
      set({ runs: data });
    } catch (e: any) {
      // non-fatal
    }
  },

  loadRun: async (runId: string) => {
    set({ running: true, error: null, sankey: null });
    try {
      const { data } = await api.get<ShockRunResult>(`/shock/runs/${runId}`);
      // Re-hydrate the shock sliders from the saved run
      const flatShocks: Record<string, number> = {};
      Object.entries(data.shocks_json).forEach(([code, spec]) => {
        if (spec.delta_pct != null) flatShocks[code] = spec.delta_pct;
      });
      set({
        result: data,
        shocks: flatShocks,
        horizonMonths: data.horizon_months,
        running: false,
      });
      try {
        const sk = await api.get<SankeyData>(`/shock/runs/${runId}/sankey`);
        set({ sankey: sk.data });
      } catch {}
    } catch (e: any) {
      set({ error: e.response?.data?.detail ?? e.message, running: false });
    }
  },

  toggleCompareSelection: (runId: string) => {
    const cur = get().compareSelection;
    if (cur.includes(runId)) {
      set({ compareSelection: cur.filter((id) => id !== runId) });
    } else {
      set({ compareSelection: [...cur, runId].slice(-2) });
    }
  },

  fetchCompare: async () => {
    const sel = get().compareSelection;
    if (sel.length !== 2) return;
    try {
      const { data } = await api.get<ShockCompare>(
        `/shock/compare?a=${sel[0]}&b=${sel[1]}`
      );
      set({ compare: data });
    } catch (e: any) {
      set({ error: e.response?.data?.detail ?? e.message });
    }
  },

  clearCompare: () => set({ compare: null, compareSelection: [] }),

  fetchTrace: async (target: string) => {
    const runId = get().result?.id;
    if (!runId) return null;
    try {
      const { data } = await api.get<SankeyData>(
        `/shock/runs/${runId}/trace?target=${encodeURIComponent(target)}&direction=upstream`
      );
      return data;
    } catch {
      return null;
    }
  },

  applyPrefill: ({ shocks, horizon_months, source }) => {
    set({
      shocks,
      horizonMonths: horizon_months ?? get().horizonMonths,
      pendingSource: source,
      result: null,
      sankey: null,
      error: null,
    });
  },

  clearPendingSource: () => set({ pendingSource: null }),
}));

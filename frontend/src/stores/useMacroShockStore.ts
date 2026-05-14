"use client";

import { create } from "zustand";
import api from "@/lib/api";
import { useContextStore } from "@/stores/useContextStore";

export interface MacroVariable {
  code: string;
  name: string;
  tier: number;
  scope?: "global" | "local";   // Phase 8 — orthogonal to tier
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

/** Synthetic-anchored micro series — emitted by the on-demand
 *  `/insurance/micro-variables/{slug}/series` endpoint. Carries the
 *  anchor macro reference so SD1 can label the dual-line chart. */
export interface MicroSeriesPoint {
  date: string;
  value: number;
  anchor_code: string;
  anchor_value: number;
}

/** One forecast horizon point with 80% CI band. The `horizon_month`
 *  field name is preserved for back-compat with the DB column but now
 *  holds any forecast-horizon date (business day / month / quarter)
 *  depending on the parent's `forecast_cadence`. */
export interface ForecastPoint {
  horizon_month: string;  // yyyy-mm-dd (cadence-dependent)
  central: number;
  lo_80: number;
  hi_80: number;
}

/** Bundled response: history + nowcast + baseline forecast for one macro.
 *
 *  Three time layers, chronologically:
 *    history          — real observed points up to last_obs_date
 *    nowcast          — model-fitted points from last_obs+1 to today,
 *                       filling the gap when data is stale (rendered
 *                       as a distinct dashed grey segment)
 *    baseline_forecast — model-projected points from today forward
 *                       (rendered as the standard dotted + CI band)
 *
 *  Both nowcast and baseline_forecast share the same fitted model and
 *  source_ref. Shocked trajectory comes from
 *  `result.macro_results_json[code]` — not duplicated here.
 *  `monthly_anchors` is 12 yyyy-mm-01 dates aligned to the simulator's
 *  t=1..12 monthly shock periods.
 */
export interface MacroForecast {
  code: string;
  name: string;
  unit: string;
  cadence: string;
  forecast_cadence: string;
  history: { date: string; value: number }[];
  nowcast: ForecastPoint[];
  baseline_forecast: ForecastPoint[];
  monthly_anchors: string[];
  source: string | null;
  source_ref: string | null;
  forecast_generated_at: string | null;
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

/** Flat row from the macro→KPI elasticity matrix (used by SD2.3). */
export interface MacroKPILink {
  macro_code: string;
  macro_name: string;
  kpi_slug: string;
  kpi_name: string;
  kpi_category: string;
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

/** One projected KPI value at a horizon period (parallel to PeriodPoint
 *  but with KPI-specific fields: additive `delta_pp`, the KPI's own band
 *  classification against min/max, and a copy of the catalogue meta so
 *  the UI doesn't need a second lookup). */
export interface KPIPeriodPoint {
  t: number;
  v: number;
  v_lo?: number;
  v_hi?: number;
  delta_pp: number;
  delta_lo?: number;
  delta_hi?: number;
  baseline: number;
  min_acceptable: number;
  max_acceptable: number;
  direction: "higher_is_better" | "lower_is_better";
  unit: string;
  band: "green" | "amber" | "red";
  category_group: string;
  name: string;
  composition_kind?: "aggregate_of_micros" | "direct_signal" | "behavioural";
}

export interface ShockRunResult {
  id: string;
  scenario_id: string | null;
  run_at: string;
  horizon_months: number;
  shocks_json: Record<string, { delta_pct?: number; delta_abs?: number }>;
  macro_results_json: Record<string, PeriodPoint[]>;
  micro_results_json: Record<string, PeriodPoint[]>;
  /** Phase-E portfolio-KPI projections. Empty / null for non-retail runs. */
  kpi_results_json?: Record<string, KPIPeriodPoint[]> | null;
  summary_json: {
    headlines: Record<string, PeriodPoint>;
    breach_count: { green?: number; amber?: number; red?: number; unknown?: number };
    by_category: Record<string, Partial<Record<"green" | "amber" | "red" | "unknown", number>>>;
    kpi_breach_count?: { green?: number; amber?: number; red?: number };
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
  kpiLinks: MacroKPILink[];
  micros: InsuranceMicroVariable[];
  scenarios: ShockScenario[];
  // User input
  shocks: Record<string, number>;
  horizonMonths: number;
  elasticityMode: "auto" | "curated" | "fitted";   // Phase 7
  selectedSeriesCode: string | null;
  selectedMicroSlug: string | null;
  pendingSource: PendingShockSource | null;
  // Results
  result: ShockRunResult | null;
  series: MacroSeriesPoint[];
  microSeries: MicroSeriesPoint[];
  // Per-macro baseline forecasts — populated lazily as the user picks
  // a macro in the new S2 panel. Cached by code so repeat selections
  // don't re-fetch.
  forecasts: Record<string, MacroForecast>;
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
  fetchMicroSeries: (slug: string, vertical?: string) => Promise<void>;
  fetchForecast: (code: string) => Promise<void>;
  setShock: (code: string, deltaPct: number) => void;
  clearShock: (code: string) => void;
  setHorizon: (months: number) => void;
  setElasticityMode: (mode: "auto" | "curated" | "fitted") => void;   // Phase 7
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
  kpiLinks: [],
  micros: [],
  scenarios: [],
  shocks: {},
  horizonMonths: 12,
  elasticityMode: "auto",
  selectedSeriesCode: null,
  selectedMicroSlug: null,
  pendingSource: null,
  result: null,
  series: [],
  microSeries: [],
  forecasts: {},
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
      // Macro→KPI elasticities are retail-only; tolerate absence on other
      // verticals so the page still renders.
      const kpiLinksPromise = api
        .get<MacroKPILink[]>("/retail-kpi/elasticities")
        .catch(() => ({ data: [] as MacroKPILink[] }));
      const [vars, links, microLinks, kpiLinks, micros, scenarios] = await Promise.all([
        api.get<MacroVariable[]>(`/macro/variables${q}`),
        api.get<MacroLink[]>(`/macro/links${q}`),
        api.get<MacroMicroLink[]>(`/macro/micro-links${q}`),
        kpiLinksPromise,
        api.get<InsuranceMicroVariable[]>(`/insurance/micro-variables${q}`),
        api.get<ShockScenario[]>("/shock/scenarios"),
      ]);
      set({
        variables: vars.data,
        links: links.data,
        microLinks: microLinks.data,
        kpiLinks: kpiLinks.data,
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

  fetchMicroSeries: async (slug: string, vertical?: string) => {
    try {
      const q = vertical ? `?vertical=${vertical}` : "";
      const { data } = await api.get<MicroSeriesPoint[]>(
        `/insurance/micro-variables/${slug}/series${q}`
      );
      set({ microSeries: data, selectedMicroSlug: slug });
    } catch (e: any) {
      // Non-fatal: micro has no synthetic anchor (e.g. ncr_consumer_credit_health
      // anchor not persisted). Keep prior series so the chart still renders.
      set({ microSeries: [], selectedMicroSlug: slug });
    }
  },

  fetchForecast: async (code: string) => {
    // Cache hit — don't re-fetch the same macro in the same session.
    // Stale-while-revalidate isn't worth the complexity until forecasts
    // regenerate intra-day; today they're nightly at most.
    if (get().forecasts[code]) return;
    try {
      const { data } = await api.get<MacroForecast>(
        `/macro/variables/${code}/forecast`
      );
      set((s) => ({ forecasts: { ...s.forecasts, [code]: data } }));
    } catch (e: any) {
      // Persist a sentinel so the UI exits "Loading…" and shows a real
      // empty/error state. Without this, a 404 (backend not yet reloaded
      // after the endpoint was added) keeps the panel spinning forever.
      const status = e?.response?.status;
      const reason =
        status === 404
          ? "endpoint not registered (backend needs reload after the migration)"
          : e?.response?.data?.detail ?? e?.message ?? "fetch failed";
      console.warn(`[fetchForecast] ${code}: ${reason}`, e);
      set((s) => ({
        forecasts: {
          ...s.forecasts,
          [code]: {
            code,
            name: code,
            unit: "",
            cadence: "",
            forecast_cadence: "monthly",
            history: [],
            nowcast: [],
            baseline_forecast: [],
            monthly_anchors: [],
            source: null,
            source_ref: null,
            forecast_generated_at: null,
          },
        },
      }));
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

  setElasticityMode: (mode) => set({ elasticityMode: mode }),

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
    const { shocks, horizonMonths, elasticityMode, pendingSource, fetchRuns } = get();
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
        elasticity_mode: elasticityMode,   // Phase 7 toggle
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

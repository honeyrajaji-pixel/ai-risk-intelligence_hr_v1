"use client";

/**
 * Retail KPI dashboard store.
 *
 * Pulls catalogue + observations + composite from the new
 * `/api/v1/retail-kpi/*` endpoints. The segment filter is a flat dict
 * of {dimension: value}; sending it to the backend uses JSONB containment
 * — a missing key means "any value for that dimension".
 */

import { create } from "zustand";
import api from "@/lib/api";

// ─── Types ────────────────────────────────────────────────────────────

export type Direction = "higher_is_better" | "lower_is_better";
export type Band = "green" | "amber" | "red";

export interface ConstituentKRI {
  slug: string;
  name: string;
  category: string | null;
}

export interface RetailKPI {
  slug: string;
  name: string;
  category_group: string;
  description: string | null;
  unit: string;
  direction: Direction;
  min_acceptable: number;
  max_acceptable: number;
  product_applicability: string[];
  display_order: number;
  // Phase F — how this KPI is constructed
  composition_kind?: "aggregate_of_micros" | "direct_signal" | "behavioural";
  // For aggregate_of_micros KPIs: which per-product KRIs roll up into this
  constituent_kris?: ConstituentKRI[];
}

export interface KPICatalogue {
  kpis: RetailKPI[];
  by_category: Record<string, string[]>;
}

export interface KPIObservation {
  date: string;
  value: number;
  segment: Record<string, string>;
  source_type: string;
}

export interface KPILatest {
  kpi_slug: string;
  value: number;
  observed_at: string;
  band: Band;
  direction: Direction;
  min_acceptable: number;
  max_acceptable: number;
  unit: string;
  segment: Record<string, string>;
}

export interface KPIElasticity {
  macro_code: string;
  macro_name: string;
  elasticity_curated: number;
  lag_months: number;
  rationale: string;
  literature_ref: string | null;
}

export interface SegmentFilter {
  product?: string;
  portfolio?: string;
  portfolio2?: string;
  customer_type?: string;
  mob_bucket?: string;
  rc_bucket?: string;
}

interface RetailKPIState {
  catalogue: KPICatalogue | null;
  segment: SegmentFilter;
  latestBySlug: Record<string, KPILatest | null>; // null = no obs for this segment
  observations: Record<string, KPIObservation[]>; // slug → series for current segment
  elasticities: Record<string, KPIElasticity[]>;
  loading: boolean;
  refreshKey: number;

  // actions
  fetchCatalogue: () => Promise<void>;
  setSegment: (s: SegmentFilter) => void;
  fetchLatestAll: () => Promise<void>;
  fetchSeries: (slug: string) => Promise<void>;
  fetchElasticities: (slug: string) => Promise<void>;
}

// ─── Helpers ──────────────────────────────────────────────────────────

function buildQuery(seg: SegmentFilter): string {
  const params = new URLSearchParams();
  Object.entries(seg).forEach(([k, v]) => {
    if (v) params.set(k, v);
  });
  const q = params.toString();
  return q ? `?${q}` : "";
}

// ─── Store ────────────────────────────────────────────────────────────

export const useRetailKPIStore = create<RetailKPIState>((set, get) => ({
  catalogue: null,
  segment: {},
  latestBySlug: {},
  observations: {},
  elasticities: {},
  loading: false,
  refreshKey: 0,

  fetchCatalogue: async () => {
    if (get().catalogue) return;
    set({ loading: true });
    try {
      const { data } = await api.get<KPICatalogue>("/retail-kpi/catalogue");
      set({ catalogue: data });
    } finally {
      set({ loading: false });
    }
  },

  setSegment: (s: SegmentFilter) => {
    // Drop empty-string values
    const cleaned: SegmentFilter = {};
    for (const [k, v] of Object.entries(s)) {
      if (v && v !== "all") cleaned[k as keyof SegmentFilter] = v;
    }
    set({
      segment: cleaned,
      latestBySlug: {},
      observations: {},
      refreshKey: get().refreshKey + 1,
    });
  },

  fetchLatestAll: async () => {
    const cat = get().catalogue;
    const seg = get().segment;
    if (!cat) return;
    set({ loading: true });
    const q = buildQuery(seg);
    const slugs = cat.kpis.map((k) => k.slug);
    // Fire requests in parallel; tolerate 404 (no obs for this segment)
    const results = await Promise.all(
      slugs.map(async (slug) => {
        try {
          const { data } = await api.get<KPILatest>(`/retail-kpi/${slug}/latest${q}`);
          return [slug, data] as const;
        } catch {
          return [slug, null] as const;
        }
      })
    );
    const next: Record<string, KPILatest | null> = {};
    for (const [slug, v] of results) next[slug] = v;
    set({ latestBySlug: next, loading: false });
  },

  fetchSeries: async (slug: string) => {
    const seg = get().segment;
    const q = buildQuery(seg);
    try {
      const { data } = await api.get<{ observations: KPIObservation[] }>(
        `/retail-kpi/${slug}/observations${q}`
      );
      set((s) => ({
        observations: { ...s.observations, [slug]: data.observations },
      }));
    } catch (e: any) {
      set((s) => ({ observations: { ...s.observations, [slug]: [] } }));
    }
  },

  fetchElasticities: async (slug: string) => {
    if (get().elasticities[slug]) return;
    try {
      const { data } = await api.get<KPIElasticity[]>(`/retail-kpi/elasticities/${slug}`);
      set((s) => ({ elasticities: { ...s.elasticities, [slug]: data } }));
    } catch {
      set((s) => ({ elasticities: { ...s.elasticities, [slug]: [] } }));
    }
  },
}));

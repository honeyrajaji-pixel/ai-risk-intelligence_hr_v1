"use client";

import { create } from "zustand";
import api from "@/lib/api";
import type { RiskItem, RiskDetail, RiskCategory, RiskSubcategory, PaginatedResponse } from "@/lib/types";
import { useContextStore } from "./useContextStore";

interface RiskFilters {
  category?: RiskCategory;
  subcategory?: string;
  min_severity?: number;
  max_severity?: number;
  region?: string;
  ids?: string;
  days?: number;    // Time filter: last N days
  sort?: string;    // Sort: recent, severity, relevance
  date_mode?: "published" | "ingested";  // Published date vs ingestion date
  page: number;
  page_size: number;
}

interface RiskState {
  risks: RiskItem[];
  total: number;
  selectedRisk: RiskDetail | null;
  filters: RiskFilters;
  subcategories: RiskSubcategory[];
  loading: boolean;
  error: string | null;
  fetchRisks: () => Promise<void>;
  fetchRiskById: (id: string) => Promise<void>;
  fetchSubcategories: (category?: string) => Promise<void>;
  setFilters: (filters: Partial<RiskFilters>) => void;
  searchRisks: (query: string) => Promise<any[]>;
}

export const useRiskStore = create<RiskState>((set, get) => ({
  risks: [],
  total: 0,
  selectedRisk: null,
  filters: { page: 1, page_size: 20 },
  subcategories: [],
  loading: false,
  error: null,

  fetchRisks: async () => {
    set({ loading: true, error: null });
    try {
      const { filters } = get();
      const params: Record<string, any> = {
        page: filters.page,
        page_size: filters.page_size,
      };
      if (filters.ids) params.ids = filters.ids;
      if (filters.days) params.days = filters.days;
      if (filters.sort) params.sort = filters.sort;
      params.date_mode = filters.date_mode || "published";
      if (filters.category) params.category = filters.category;
      if (filters.subcategory) params.subcategory = filters.subcategory;
      if (filters.min_severity) params.severity_min = filters.min_severity;
      // Skip context store filters when viewing specific IDs (e.g. from scenario results)
      if (!filters.ids) {
        const { selectedRegions, selectedDomain } = useContextStore.getState();
        if (selectedRegions.length > 0) params.region = selectedRegions.join(",");
        if (selectedDomain) params.domain = selectedDomain;
      }
      if (filters.region) params.region = filters.region;

      const { data } = await api.get<PaginatedResponse<RiskItem>>("/risks", { params });
      set({ risks: data.items, total: data.total, loading: false });
    } catch (e: any) {
      set({ error: e.message, loading: false });
    }
  },

  fetchRiskById: async (id: string) => {
    set({ loading: true });
    try {
      const { data } = await api.get<RiskDetail>(`/risks/${id}`);
      set({ selectedRisk: data, loading: false });
    } catch (e: any) {
      set({ error: e.message, loading: false });
    }
  },

  fetchSubcategories: async (category?: string) => {
    try {
      const params: Record<string, string> = {};
      if (category) params.category = category;
      const { data } = await api.get<RiskSubcategory[]>("/risks/subcategories", { params });
      set({ subcategories: data });
    } catch {
      set({ subcategories: [] });
    }
  },

  setFilters: (newFilters) => {
    set((state) => ({
      filters: { ...state.filters, ...newFilters, page: newFilters.page ?? 1 },
    }));
  },

  searchRisks: async (query: string) => {
    try {
      const { data } = await api.get("/risks/search", { params: { query } });
      return data;
    } catch {
      return [];
    }
  },
}));

"use client";

import { create } from "zustand";
import api from "@/lib/api";
import type { DataSource, DataSourceList, DataSourceCreate, DataSourceUpdate } from "@/lib/types";

interface SourceState {
  sources: DataSource[];
  total: number;
  loading: boolean;
  error: string | null;
  fetchSources: (filters?: { source_type?: string; is_active?: boolean }) => Promise<void>;
  createSource: (data: DataSourceCreate) => Promise<DataSource | null>;
  updateSource: (id: string, data: DataSourceUpdate) => Promise<DataSource | null>;
  deleteSource: (id: string) => Promise<boolean>;
  toggleSource: (id: string) => Promise<boolean>;
  seedSources: () => Promise<void>;
}

export const useSourceStore = create<SourceState>((set, get) => ({
  sources: [],
  total: 0,
  loading: false,
  error: null,

  fetchSources: async (filters) => {
    set({ loading: true, error: null });
    try {
      const params: Record<string, unknown> = {};
      if (filters?.source_type) params.source_type = filters.source_type;
      if (filters?.is_active !== undefined) params.is_active = filters.is_active;
      const { data } = await api.get<DataSourceList>("/sources", { params });
      set({ sources: data.sources, total: data.total, loading: false });
    } catch (e: any) {
      set({ error: e.message, loading: false });
    }
  },

  createSource: async (body) => {
    try {
      const { data } = await api.post<DataSource>("/sources", body);
      set((state) => ({
        sources: [...state.sources, data].sort((a, b) => a.name.localeCompare(b.name)),
        total: state.total + 1,
      }));
      return data;
    } catch (e: any) {
      set({ error: e.message });
      return null;
    }
  },

  updateSource: async (id, body) => {
    try {
      const { data } = await api.patch<DataSource>(`/sources/${id}`, body);
      set((state) => ({
        sources: state.sources
          .map((s) => (s.id === id ? data : s))
          .sort((a, b) => a.name.localeCompare(b.name)),
      }));
      return data;
    } catch (e: any) {
      set({ error: e.message });
      return null;
    }
  },

  deleteSource: async (id) => {
    try {
      await api.delete(`/sources/${id}`);
      set((state) => ({
        sources: state.sources.filter((s) => s.id !== id),
        total: state.total - 1,
      }));
      return true;
    } catch (e: any) {
      set({ error: e.message });
      return false;
    }
  },

  toggleSource: async (id) => {
    try {
      const { data } = await api.patch<DataSource>(`/sources/${id}/toggle`);
      set((state) => ({
        sources: state.sources.map((s) => (s.id === id ? data : s)),
      }));
      return true;
    } catch (e: any) {
      set({ error: e.message });
      return false;
    }
  },

  seedSources: async () => {
    set({ loading: true, error: null });
    try {
      const { data } = await api.post<DataSourceList>("/sources/seed");
      set({ sources: data.sources, total: data.total, loading: false });
    } catch (e: any) {
      set({ error: e.message, loading: false });
    }
  },
}));

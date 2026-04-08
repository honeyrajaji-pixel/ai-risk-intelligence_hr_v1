"use client";

import { create } from "zustand";
import api from "@/lib/api";
import type { RawSignal, PaginatedResponse } from "@/lib/types";

interface SignalState {
  signals: RawSignal[];
  total: number;
  page: number;
  loading: boolean;
  error: string | null;
  fetchSignals: (page?: number, source?: string) => Promise<void>;
  triggerIngestion: () => Promise<void>;
}

export const useSignalStore = create<SignalState>((set) => ({
  signals: [],
  total: 0,
  page: 1,
  loading: false,
  error: null,

  fetchSignals: async (page = 1, source?) => {
    set({ loading: true, error: null });
    try {
      const params: Record<string, any> = { page, page_size: 20 };
      if (source) params.source = source;
      const { data } = await api.get<PaginatedResponse<RawSignal>>("/signals", { params });
      set({ signals: data.items, total: data.total, page, loading: false });
    } catch (e: any) {
      set({ error: e.message, loading: false });
    }
  },

  triggerIngestion: async () => {
    try {
      await api.post("/signals/ingest/trigger");
    } catch (e: any) {
      set({ error: e.message });
    }
  },
}));

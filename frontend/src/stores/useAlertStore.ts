"use client";

import { create } from "zustand";
import api from "@/lib/api";
import type { Alert, AlertStatus, PaginatedResponse } from "@/lib/types";
import { useContextStore } from "./useContextStore";

interface AlertCounts {
  critical: number;
  warning: number;
  info: number;
  total: number;
}

interface AlertUpdateResponse {
  alert: Alert;
  action: string;
  previous_status: string;
}

interface AlertState {
  alerts: Alert[];
  total: number;
  counts: AlertCounts;
  loading: boolean;
  error: string | null;
  lastAction: string | null;
  fetchAlerts: (status?: AlertStatus, level?: string) => Promise<void>;
  fetchCounts: () => Promise<void>;
  updateAlertStatus: (id: string, status: AlertStatus) => Promise<string>;
  clearLastAction: () => void;
}

export const useAlertStore = create<AlertState>((set) => ({
  alerts: [],
  total: 0,
  counts: { critical: 0, warning: 0, info: 0, total: 0 },
  loading: false,
  error: null,
  lastAction: null,

  fetchAlerts: async (status?, level?) => {
    set({ loading: true, error: null });
    try {
      const params: Record<string, any> = {};
      if (status) params.status = status;
      if (level) params.level = level;
      const { selectedRegions, selectedDomain } = useContextStore.getState();
      if (selectedRegions.length > 0) params.region = selectedRegions.join(",");
      if (selectedDomain) params.domain = selectedDomain;
      const { data } = await api.get<PaginatedResponse<Alert>>("/alerts", { params });
      set({ alerts: data.items, total: data.total, loading: false });
    } catch (e: any) {
      set({ error: e.message, loading: false });
    }
  },

  fetchCounts: async () => {
    try {
      const params: Record<string, any> = {};
      const { selectedRegions, selectedDomain } = useContextStore.getState();
      if (selectedRegions.length > 0) params.region = selectedRegions.join(",");
      if (selectedDomain) params.domain = selectedDomain;
      const { data } = await api.get<AlertCounts>("/alerts/count", { params });
      set({ counts: data });
    } catch (e: any) {
      set({ error: e.message });
    }
  },

  updateAlertStatus: async (id: string, status: AlertStatus) => {
    try {
      const { data } = await api.patch<AlertUpdateResponse>(`/alerts/${id}`, { status });
      const actionMsg = data.action || `Status changed to ${status}`;
      set({ lastAction: actionMsg });

      // Refresh lists
      const store = useAlertStore.getState();
      await store.fetchAlerts();
      await store.fetchCounts();

      return actionMsg;
    } catch (e: any) {
      set({ error: e.message });
      return "";
    }
  },

  clearLastAction: () => set({ lastAction: null }),
}));

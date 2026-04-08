import { create } from "zustand";
import api from "@/lib/api";
import type { ProcessingConfig, ScheduleConfig, SystemHealth } from "@/lib/types";

interface SettingsState {
  apiKeyStatus: Record<string, string> | null;
  processingConfig: ProcessingConfig | null;
  scheduleConfig: ScheduleConfig | null;
  systemHealth: SystemHealth | null;
  loading: boolean;
  fetchApiKeyStatus: () => Promise<void>;
  fetchProcessingConfig: () => Promise<void>;
  updateProcessingConfig: (config: Partial<ProcessingConfig>) => Promise<void>;
  fetchScheduleConfig: () => Promise<void>;
  updateScheduleConfig: (config: Partial<ScheduleConfig>) => Promise<void>;
  fetchSystemHealth: () => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  apiKeyStatus: null,
  processingConfig: null,
  scheduleConfig: null,
  systemHealth: null,
  loading: false,

  fetchApiKeyStatus: async () => {
    const { data } = await api.get("/settings/api-keys");
    set({ apiKeyStatus: data });
  },

  fetchProcessingConfig: async () => {
    const { data } = await api.get("/settings/processing");
    set({ processingConfig: data });
  },

  updateProcessingConfig: async (config) => {
    await api.put("/settings/processing", config);
    const { data } = await api.get("/settings/processing");
    set({ processingConfig: data });
  },

  fetchScheduleConfig: async () => {
    const { data } = await api.get("/settings/schedule");
    set({ scheduleConfig: data });
  },

  updateScheduleConfig: async (config) => {
    await api.put("/settings/schedule", config);
    const { data } = await api.get("/settings/schedule");
    set({ scheduleConfig: data });
  },

  fetchSystemHealth: async () => {
    set({ loading: true });
    try {
      const { data } = await api.get("/settings/system-health");
      set({ systemHealth: data });
    } finally {
      set({ loading: false });
    }
  },
}));

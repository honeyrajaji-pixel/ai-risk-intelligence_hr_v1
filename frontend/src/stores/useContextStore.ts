"use client";

import { create } from "zustand";

interface ContextState {
  selectedRegions: string[];
  hydrated: boolean;
  setRegions: (regions: string[]) => void;
  clearRegions: () => void;
  hydrate: () => void;
}

export const useContextStore = create<ContextState>((set) => ({
  selectedRegions: [],
  hydrated: false,

  hydrate: () => {
    if (typeof window === "undefined") return;
    try {
      const stored = localStorage.getItem("context-regions");
      if (stored) {
        set({ selectedRegions: JSON.parse(stored), hydrated: true });
      } else {
        set({ hydrated: true });
      }
    } catch {
      set({ hydrated: true });
    }
  },

  setRegions: (regions) => {
    if (typeof window !== "undefined") {
      localStorage.setItem("context-regions", JSON.stringify(regions));
    }
    set({ selectedRegions: regions });
  },

  clearRegions: () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem("context-regions");
    }
    set({ selectedRegions: [] });
  },
}));

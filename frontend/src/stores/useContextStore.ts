"use client";

import { create } from "zustand";

interface ContextState {
  selectedRegions: string[];
  selectedDomain: string | null;
  hydrated: boolean;
  setRegions: (regions: string[]) => void;
  clearRegions: () => void;
  setDomain: (domain: string | null) => void;
  clearDomain: () => void;
  hydrate: () => void;
}

export const useContextStore = create<ContextState>((set) => ({
  selectedRegions: [],
  selectedDomain: null,
  hydrated: false,

  hydrate: () => {
    if (typeof window === "undefined") return;
    try {
      const stored = localStorage.getItem("context-regions");
      const storedDomain = localStorage.getItem("context-domain");
      set({
        selectedRegions: stored ? JSON.parse(stored) : [],
        selectedDomain: storedDomain || null,
        hydrated: true,
      });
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

  setDomain: (domain) => {
    if (typeof window !== "undefined") {
      if (domain) {
        localStorage.setItem("context-domain", domain);
      } else {
        localStorage.removeItem("context-domain");
      }
    }
    set({ selectedDomain: domain });
  },

  clearDomain: () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem("context-domain");
    }
    set({ selectedDomain: null });
  },
}));

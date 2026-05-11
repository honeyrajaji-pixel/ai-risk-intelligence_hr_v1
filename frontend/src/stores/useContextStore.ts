"use client";

import { create } from "zustand";

/**
 * Domain / vertical context — one canonical concept exposed under two field
 * names for historical reasons:
 *
 *   selectedDomain   — original field, used by ~9 pre-Phase-5 readers
 *                      (briefing, risks, dashboard, alerts, KRI, etc).
 *                      Type: `string | null` (null = "All domains").
 *
 *   selectedVertical — Phase 5 field used by the top-bar VerticalSwitcher
 *                      and the Macro Shock + Prism + Cluster wiring.
 *                      Type: `string` (always set; defaults to "retail_banking").
 *
 * The setters MIRROR each other so any UI control (top-bar switcher OR the
 * old ContextBar domain dropdown OR programmatic Prism hand-off) updates a
 * single underlying value. Removing the ContextBar dropdown leaves the top-
 * bar VerticalSwitcher as the single point of UI control, but the two store
 * fields stay coherent for all existing readers.
 */

interface ContextState {
  selectedRegions: string[];
  selectedDomain: string | null;
  selectedVertical: string;  // slug — defaults to "retail_banking" for the Phase 5 demo
  hydrated: boolean;
  setRegions: (regions: string[]) => void;
  clearRegions: () => void;
  setDomain: (domain: string | null) => void;
  clearDomain: () => void;
  setVertical: (slug: string) => void;
  hydrate: () => void;
}

const DEFAULT_VERTICAL = "retail_banking";

export const useContextStore = create<ContextState>((set) => ({
  selectedRegions: [],
  selectedDomain: DEFAULT_VERTICAL,
  selectedVertical: DEFAULT_VERTICAL,
  hydrated: false,

  hydrate: () => {
    if (typeof window === "undefined") return;
    try {
      const stored = localStorage.getItem("context-regions");
      const storedDomain = localStorage.getItem("context-domain");
      const storedVertical = localStorage.getItem("context-vertical");
      // Prefer vertical if set (Phase 5 control), fall back to domain
      // (older sessions), default to retail_banking.
      const resolved = storedVertical || storedDomain || DEFAULT_VERTICAL;
      set({
        selectedRegions: stored ? JSON.parse(stored) : [],
        selectedDomain: resolved,
        selectedVertical: resolved,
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
    // Mirror into selectedVertical too (null clears to default).
    const slug = domain || DEFAULT_VERTICAL;
    if (typeof window !== "undefined") {
      if (domain) {
        localStorage.setItem("context-domain", domain);
        localStorage.setItem("context-vertical", domain);
      } else {
        localStorage.removeItem("context-domain");
        localStorage.setItem("context-vertical", DEFAULT_VERTICAL);
      }
    }
    set({ selectedDomain: domain, selectedVertical: slug });
  },

  clearDomain: () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem("context-domain");
      localStorage.setItem("context-vertical", DEFAULT_VERTICAL);
    }
    set({ selectedDomain: DEFAULT_VERTICAL, selectedVertical: DEFAULT_VERTICAL });
  },

  setVertical: (slug) => {
    // Mirror into selectedDomain too so all pre-Phase-5 readers stay coherent.
    if (typeof window !== "undefined") {
      localStorage.setItem("context-vertical", slug);
      localStorage.setItem("context-domain", slug);
    }
    set({ selectedVertical: slug, selectedDomain: slug });
  },
}));

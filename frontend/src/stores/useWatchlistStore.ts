"use client";

import { create } from "zustand";
import api from "@/lib/api";

interface Watchlist {
  id: string;
  name: string;
  regions_json: string[] | null;
  entities_json: string[] | null;
  categories_json: string[] | null;
  created_at: string;
  updated_at: string;
}

interface WatchlistSummary {
  watchlist_id: string;
  name: string;
  matching_risks: number;
}

interface WatchlistState {
  watchlists: Watchlist[];
  loading: boolean;
  error: string | null;
  fetchWatchlists: () => Promise<void>;
  createWatchlist: (data: { name: string; regions_json?: string[]; entities_json?: string[]; categories_json?: string[] }) => Promise<void>;
  updateWatchlist: (id: string, data: Partial<Watchlist>) => Promise<void>;
  deleteWatchlist: (id: string) => Promise<void>;
  fetchSummary: (id: string) => Promise<WatchlistSummary | null>;
}

export const useWatchlistStore = create<WatchlistState>((set, get) => ({
  watchlists: [],
  loading: false,
  error: null,

  fetchWatchlists: async () => {
    set({ loading: true, error: null });
    try {
      const { data } = await api.get("/watchlists");
      set({ watchlists: data, loading: false });
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to load watchlists", loading: false });
    }
  },

  createWatchlist: async (wlData) => {
    try {
      await api.post("/watchlists", wlData);
      await get().fetchWatchlists();
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to create watchlist" });
    }
  },

  updateWatchlist: async (id, wlData) => {
    try {
      await api.patch(`/watchlists/${id}`, wlData);
      await get().fetchWatchlists();
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to update watchlist" });
    }
  },

  deleteWatchlist: async (id) => {
    try {
      await api.delete(`/watchlists/${id}`);
      await get().fetchWatchlists();
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to delete watchlist" });
    }
  },

  fetchSummary: async (id) => {
    try {
      const { data } = await api.get(`/watchlists/${id}/summary`);
      return data;
    } catch {
      return null;
    }
  },
}));

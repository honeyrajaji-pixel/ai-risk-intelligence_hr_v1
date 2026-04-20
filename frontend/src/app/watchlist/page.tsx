"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Eye, Plus, Pencil, Trash2, ArrowRight, X } from "lucide-react";
import { useWatchlistStore } from "@/stores/useWatchlistStore";
import { useContextStore } from "@/stores/useContextStore";
import LoadingSpinner from "@/components/shared/LoadingSpinner";

const RISK_CATEGORIES = [
  "Regulatory & Legal",
  "Operational",
  "Cyber & Technical",
  "Reputational",
  "Financial",
  "Geopolitical",
  "Environmental",
  "Strategic",
];

interface Watchlist {
  id: string;
  name: string;
  regions_json: string[] | null;
  entities_json: string[] | null;
  categories_json: string[] | null;
  created_at: string;
  updated_at: string;
}

interface ModalState {
  open: boolean;
  editId: string | null;
  name: string;
  regions: string[];
  entities: string;
  categories: string[];
}

const initialModal: ModalState = {
  open: false,
  editId: null,
  name: "",
  regions: [],
  entities: "",
  categories: [],
};

const REGION_OPTIONS = [
  "North America",
  "South America",
  "Europe",
  "Middle East",
  "Africa",
  "Central Asia",
  "South Asia",
  "East Asia",
  "Southeast Asia",
  "Oceania",
];

export default function WatchlistPage() {
  const router = useRouter();
  const { watchlists, loading, error, fetchWatchlists, createWatchlist, updateWatchlist, deleteWatchlist, fetchSummary } =
    useWatchlistStore();
  const [summaries, setSummaries] = useState<Record<string, number>>({});
  const [modal, setModal] = useState<ModalState>(initialModal);

  useEffect(() => {
    fetchWatchlists();
  }, [fetchWatchlists]);

  // Fetch summaries for all watchlists
  useEffect(() => {
    const loadSummaries = async () => {
      const results: Record<string, number> = {};
      for (const wl of watchlists) {
        const summary = await fetchSummary(wl.id);
        if (summary) {
          results[wl.id] = summary.matching_risks;
        }
      }
      setSummaries(results);
    };
    if (watchlists.length > 0) {
      loadSummaries();
    }
  }, [watchlists, fetchSummary]);

  const handleViewDashboard = useCallback(
    (wl: Watchlist) => {
      if (wl.regions_json?.length) {
        useContextStore.getState().setRegions(wl.regions_json);
      }
      router.push("/risk-summary");
    },
    [router]
  );

  const openCreateModal = () => {
    setModal({ ...initialModal, open: true });
  };

  const openEditModal = (wl: Watchlist) => {
    setModal({
      open: true,
      editId: wl.id,
      name: wl.name,
      regions: wl.regions_json || [],
      entities: (wl.entities_json || []).join(", "),
      categories: wl.categories_json || [],
    });
  };

  const handleSave = async () => {
    const payload = {
      name: modal.name,
      regions_json: modal.regions.length > 0 ? modal.regions : undefined,
      entities_json: modal.entities.trim()
        ? modal.entities.split(",").map((e) => e.trim()).filter(Boolean)
        : undefined,
      categories_json: modal.categories.length > 0 ? modal.categories : undefined,
    };

    if (modal.editId) {
      await updateWatchlist(modal.editId, payload);
    } else {
      await createWatchlist(payload);
    }
    setModal(initialModal);
  };

  const handleDelete = async (id: string) => {
    await deleteWatchlist(id);
  };

  const toggleRegion = (region: string) => {
    setModal((prev) => ({
      ...prev,
      regions: prev.regions.includes(region)
        ? prev.regions.filter((r) => r !== region)
        : [...prev.regions, region],
    }));
  };

  const toggleCategory = (cat: string) => {
    setModal((prev) => ({
      ...prev,
      categories: prev.categories.includes(cat)
        ? prev.categories.filter((c) => c !== cat)
        : [...prev.categories, cat],
    }));
  };

  if (loading && watchlists.length === 0) return <LoadingSpinner size="lg" />;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">My Watchlists</h1>
          <p className="text-sm text-muted-foreground">
            Track risks by region, entity, or category
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <Plus className="h-4 w-4" />
          Create Watchlist
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Empty State */}
      {watchlists.length === 0 && !loading && (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card py-16">
          <Eye className="mb-4 h-12 w-12 text-muted-foreground/40" />
          <h3 className="text-lg font-medium text-foreground">No watchlists yet</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Create a watchlist to track risks by region, entity, or category
          </p>
          <button
            onClick={openCreateModal}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Create Watchlist
          </button>
        </div>
      )}

      {/* Watchlist Cards */}
      {watchlists.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {watchlists.map((wl) => (
            <div
              key={wl.id}
              className="rounded-lg border border-border bg-card p-6 space-y-4"
            >
              {/* Card Header */}
              <div className="flex items-start justify-between">
                <h3 className="text-lg font-semibold text-foreground">{wl.name}</h3>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEditModal(wl)}
                    className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    title="Edit watchlist"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(wl.id)}
                    className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    title="Delete watchlist"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Chips */}
              <div className="space-y-2">
                {wl.regions_json && wl.regions_json.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    <span className="text-xs font-medium text-muted-foreground mr-1">Regions:</span>
                    {wl.regions_json.map((r) => (
                      <span
                        key={r}
                        className="rounded-full bg-muted px-2.5 py-1 text-xs text-foreground"
                      >
                        {r}
                      </span>
                    ))}
                  </div>
                )}
                {wl.entities_json && wl.entities_json.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    <span className="text-xs font-medium text-muted-foreground mr-1">Entities:</span>
                    {wl.entities_json.map((e) => (
                      <span
                        key={e}
                        className="rounded-full bg-muted px-2.5 py-1 text-xs text-foreground"
                      >
                        {e}
                      </span>
                    ))}
                  </div>
                )}
                {wl.categories_json && wl.categories_json.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    <span className="text-xs font-medium text-muted-foreground mr-1">Categories:</span>
                    {wl.categories_json.map((c) => (
                      <span
                        key={c}
                        className="rounded-full bg-muted px-2.5 py-1 text-xs text-foreground"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Matching Risks */}
              <div className="text-sm text-muted-foreground">
                Matching risks:{" "}
                <span className="font-semibold text-foreground">
                  {summaries[wl.id] !== undefined ? summaries[wl.id] : "--"}
                </span>
              </div>

              {/* View Dashboard */}
              <button
                onClick={() => handleViewDashboard(wl)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-primary transition-colors hover:text-primary/80"
              >
                View Filtered Dashboard
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Create/Edit Modal */}
      {modal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-full max-w-lg rounded-lg border border-border bg-card p-6 shadow-xl">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-semibold text-foreground">
                {modal.editId ? "Edit Watchlist" : "Create Watchlist"}
              </h2>
              <button
                onClick={() => setModal(initialModal)}
                className="rounded-md p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5">
              {/* Name */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-foreground">
                  Name
                </label>
                <input
                  type="text"
                  value={modal.name}
                  onChange={(e) => setModal((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g., APAC Regulatory Watch"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              {/* Regions */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-foreground">
                  Regions
                </label>
                <div className="flex flex-wrap gap-2">
                  {REGION_OPTIONS.map((region) => (
                    <button
                      key={region}
                      onClick={() => toggleRegion(region)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                        modal.regions.includes(region)
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {region}
                    </button>
                  ))}
                </div>
              </div>

              {/* Entities */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-foreground">
                  Entities (comma-separated)
                </label>
                <input
                  type="text"
                  value={modal.entities}
                  onChange={(e) => setModal((prev) => ({ ...prev, entities: e.target.value }))}
                  placeholder="e.g., OpenAI, Google DeepMind, Anthropic"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              {/* Categories */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-foreground">
                  Risk Categories
                </label>
                <div className="flex flex-wrap gap-2">
                  {RISK_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => toggleCategory(cat)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                        modal.categories.includes(cat)
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setModal(initialModal)}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={!modal.name.trim()}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {modal.editId ? "Save Changes" : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

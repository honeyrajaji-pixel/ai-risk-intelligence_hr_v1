"use client";

import { useEffect, useState } from "react";
import { useSourceStore } from "@/stores/useSourceStore";
import SourceFormModal from "@/components/sources/SourceFormModal";
import Badge from "@/components/shared/Badge";
import { timeAgo, formatDateTime } from "@/lib/utils";
import toast from "react-hot-toast";
import {
  Rss,
  Plus,
  Pencil,
  Trash2,
  ToggleLeft,
  ToggleRight,
  ExternalLink,
  Clock,
  Loader2,
  Inbox,
  Download,
  RefreshCw,
  Search,
} from "lucide-react";
import type { DataSource, DataSourceCreate, DataSourceUpdate } from "@/lib/types";

const SOURCE_TYPE_LABELS: Record<string, { label: string; variant: string }> = {
  rss_bis: { label: "BIS", variant: "info" },
  rss_ecb: { label: "ECB", variant: "new" },
  rss_reuters: { label: "Reuters", variant: "warning" },
  rss_custom: { label: "Custom", variant: "default" },
};

const CATEGORY_LABELS: Record<string, string> = {
  regulatory: "Regulatory",
  credit: "Credit Risk",
  fraud: "Fraud",
  cyber: "Cybersecurity",
  market: "Market Risk",
  climate: "Climate Risk",
  operational: "Operational",
  model: "Model Risk",
};

export default function SourcesPage() {
  const { sources, total, loading, fetchSources, createSource, updateSource, deleteSource, toggleSource, seedSources } =
    useSourceStore();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSource, setEditingSource] = useState<DataSource | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    fetchSources();
  }, [fetchSources]);

  const handleAdd = () => {
    setEditingSource(null);
    setModalOpen(true);
  };

  const handleEdit = (source: DataSource) => {
    setEditingSource(source);
    setModalOpen(true);
  };

  const handleSubmit = async (data: DataSourceCreate | DataSourceUpdate) => {
    setIsSubmitting(true);
    if (editingSource) {
      const result = await updateSource(editingSource.id, data as DataSourceUpdate);
      if (result) {
        toast.success("Source updated");
        setModalOpen(false);
      } else {
        toast.error("Failed to update source");
      }
    } else {
      const result = await createSource(data as DataSourceCreate);
      if (result) {
        toast.success("Source added");
        setModalOpen(false);
      } else {
        toast.error("Failed to add source");
      }
    }
    setIsSubmitting(false);
  };

  const handleDelete = async (id: string) => {
    if (deleteConfirmId !== id) {
      setDeleteConfirmId(id);
      setTimeout(() => setDeleteConfirmId(null), 3000);
      return;
    }
    const success = await deleteSource(id);
    setDeleteConfirmId(null);
    if (success) {
      toast.success("Source deleted");
    } else {
      toast.error("Failed to delete source");
    }
  };

  const handleToggle = async (id: string) => {
    const success = await toggleSource(id);
    if (success) {
      const source = sources.find((s) => s.id === id);
      toast.success(source?.is_active ? "Source disabled" : "Source enabled");
    } else {
      toast.error("Failed to toggle source");
    }
  };

  const handleSeed = async () => {
    setIsSeeding(true);
    await seedSources();
    setIsSeeding(false);
    toast.success("Default sources seeded");
  };

  const filteredSources = searchQuery
    ? sources.filter(
        (s) =>
          s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          s.source_type.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (s.url || "").toLowerCase().includes(searchQuery.toLowerCase())
      )
    : sources;

  const activeCount = sources.filter((s) => s.is_active).length;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <Rss className="h-6 w-6 text-primary" />
            Feed Sources
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage RSS feeds and data sources for signal ingestion
          </p>
        </div>
        <div className="flex items-center gap-2">
          {sources.length === 0 && (
            <button
              onClick={handleSeed}
              disabled={isSeeding}
              className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground transition-all hover:border-primary/30 hover:bg-muted"
            >
              {isSeeding ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Load Defaults
            </button>
          )}
          <button
            onClick={() => fetchSources()}
            className="rounded-lg border border-border p-2 text-muted-foreground transition-all hover:border-primary/30 hover:bg-muted hover:text-foreground"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={handleAdd}
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-all hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Add Source
          </button>
        </div>
      </div>

      {/* Stats Bar */}
      <div className="grid grid-cols-3 gap-3">
        <div className="flex items-center gap-3 rounded-lg border border-border border-t-2 border-t-slate-400 dark:border-t-slate-500 bg-card p-4 shadow-sm">
          <div className="rounded-lg bg-slate-100 p-2 dark:bg-slate-500/10">
            <Rss className="h-4 w-4 text-foreground" />
          </div>
          <div>
            <p className="text-2xl font-bold text-foreground">{total}</p>
            <p className="text-xs text-muted-foreground">Total Sources</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-lg border border-border border-t-2 border-t-green-500 bg-card p-4 shadow-sm">
          <div className="rounded-lg bg-green-100 p-2 dark:bg-green-500/10">
            <ToggleRight className="h-4 w-4 text-green-600 dark:text-green-400" />
          </div>
          <div>
            <p className="text-2xl font-bold text-foreground">{activeCount}</p>
            <p className="text-xs text-muted-foreground">Active</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-lg border border-border border-t-2 border-t-amber-500 bg-card p-4 shadow-sm">
          <div className="rounded-lg bg-amber-100 p-2 dark:bg-amber-500/10">
            <ToggleLeft className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div>
            <p className="text-2xl font-bold text-foreground">
              {total - activeCount}
            </p>
            <p className="text-xs text-muted-foreground">Inactive</p>
          </div>
        </div>
      </div>

      {/* Source List */}
      <div className="rounded-lg border border-border bg-card shadow-sm">
        {/* Search & Filter Bar */}
        <div className="flex items-center gap-3 border-b border-border p-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search sources..."
              className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring/20"
            />
          </div>
          <span className="text-xs text-muted-foreground">
            {filteredSources.length} source{filteredSources.length !== 1 ? "s" : ""}
          </span>
        </div>

        {/* Source Cards */}
        <div className="divide-y divide-border/50">
          {loading && sources.length === 0 ? (
            <div className="flex items-center justify-center gap-2 p-12">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <span className="text-sm text-muted-foreground">Loading sources...</span>
            </div>
          ) : filteredSources.length === 0 ? (
            <div className="flex flex-col items-center gap-3 p-12">
              <div className="rounded-full bg-muted p-3">
                <Inbox className="h-6 w-6 text-muted-foreground" />
              </div>
              <div className="text-center">
                <p className="text-sm font-medium text-foreground">
                  {searchQuery ? "No matching sources" : "No sources configured"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {searchQuery
                    ? "Try a different search term"
                    : "Click \"Load Defaults\" to import built-in feeds, or add a custom one"}
                </p>
              </div>
              {!searchQuery && (
                <div className="flex gap-2">
                  <button
                    onClick={handleSeed}
                    disabled={isSeeding}
                    className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground transition-all hover:border-primary/30 hover:bg-muted"
                  >
                    {isSeeding ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                    Load Defaults
                  </button>
                  <button
                    onClick={handleAdd}
                    className="flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                  >
                    <Plus className="h-4 w-4" />
                    Add Custom
                  </button>
                </div>
              )}
            </div>
          ) : (
            filteredSources.map((source) => (
              <SourceRow
                key={source.id}
                source={source}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onToggle={handleToggle}
                deleteConfirmId={deleteConfirmId}
              />
            ))
          )}
        </div>
      </div>

      {/* Form Modal */}
      <SourceFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
        editSource={editingSource}
      />
    </div>
  );
}

function SourceRow({
  source,
  onEdit,
  onDelete,
  onToggle,
  deleteConfirmId,
}: {
  source: DataSource;
  onEdit: (s: DataSource) => void;
  onDelete: (id: string) => void;
  onToggle: (id: string) => void;
  deleteConfirmId: string | null;
}) {
  const typeInfo = SOURCE_TYPE_LABELS[source.source_type] || { label: source.source_type, variant: "default" };
  const categoryHint = (source.config_json as Record<string, string>)?.category_hint || "";

  return (
    <div
      className={`group flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-muted/50 ${
        !source.is_active ? "opacity-60" : ""
      }`}
    >
      {/* Icon + Active indicator */}
      <div className="relative">
        <div
          className={`rounded-lg p-2.5 ${
            source.is_active
              ? "bg-primary/10"
              : "bg-muted"
          }`}
        >
          <Rss
            className={`h-4 w-4 ${
              source.is_active ? "text-primary" : "text-muted-foreground"
            }`}
          />
        </div>
        {source.is_active && (
          <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-green-500" />
        )}
      </div>

      {/* Source Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground truncate">
            {source.name}
          </h3>
          <Badge variant={typeInfo.variant}>{typeInfo.label}</Badge>
          {categoryHint && (
            <Badge variant="default">
              {CATEGORY_LABELS[categoryHint] || categoryHint}
            </Badge>
          )}
        </div>
        <div className="mt-1 flex items-center gap-3">
          {source.url && (
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors truncate max-w-md"
              title={source.url}
              onClick={(e) => e.stopPropagation()}
            >
              <ExternalLink className="h-3 w-3 shrink-0" />
              <span className="truncate">{source.url}</span>
            </a>
          )}
        </div>
      </div>

      {/* Last Fetched */}
      <div className="hidden md:flex items-center gap-1 text-xs text-muted-foreground shrink-0">
        <Clock className="h-3 w-3" />
        {source.last_fetched_at ? (
          <span title={formatDateTime(source.last_fetched_at)}>
            {timeAgo(source.last_fetched_at)}
          </span>
        ) : (
          <span>Never fetched</span>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1 shrink-0">
        {/* Toggle */}
        <button
          onClick={() => onToggle(source.id)}
          className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          title={source.is_active ? "Disable" : "Enable"}
        >
          {source.is_active ? (
            <ToggleRight className="h-4 w-4 text-green-500" />
          ) : (
            <ToggleLeft className="h-4 w-4" />
          )}
        </button>

        {/* Edit */}
        <button
          onClick={() => onEdit(source)}
          className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          title="Edit"
        >
          <Pencil className="h-4 w-4" />
        </button>

        {/* Delete */}
        <button
          onClick={() => onDelete(source.id)}
          className={`rounded-lg p-2 text-muted-foreground transition-all ${
            deleteConfirmId === source.id
              ? "bg-red-500 text-white hover:bg-red-600"
              : "hover:bg-red-500/10 hover:text-red-500"
          }`}
          title={deleteConfirmId === source.id ? "Click again to confirm" : "Delete"}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

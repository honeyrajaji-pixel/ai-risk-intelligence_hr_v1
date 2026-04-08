"use client";

import { useState, useEffect } from "react";
import Modal from "@/components/shared/Modal";
import { Rss, Plus, Save, Loader2 } from "lucide-react";
import type { DataSource, DataSourceCreate, DataSourceUpdate } from "@/lib/types";

const SOURCE_TYPES = [
  { value: "rss_bis", label: "RSS — BIS", description: "Bank for International Settlements" },
  { value: "rss_ecb", label: "RSS — ECB", description: "European Central Bank" },
  { value: "rss_reuters", label: "RSS — Reuters / Google News", description: "Via Google News RSS proxy" },
  { value: "rss_custom", label: "RSS — Custom", description: "Any custom RSS feed" },
];

const CATEGORY_HINTS = [
  { value: "regulatory", label: "Regulatory" },
  { value: "credit", label: "Credit Risk" },
  { value: "fraud", label: "Fraud" },
  { value: "cyber", label: "Cybersecurity" },
  { value: "market", label: "Market Risk" },
  { value: "climate", label: "Climate Risk" },
  { value: "operational", label: "Operational" },
  { value: "model", label: "Model Risk" },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: DataSourceCreate | DataSourceUpdate) => Promise<void>;
  isSubmitting: boolean;
  editSource?: DataSource | null;
}

export default function SourceFormModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
  editSource,
}: Props) {
  const [name, setName] = useState("");
  const [sourceType, setSourceType] = useState("rss_custom");
  const [url, setUrl] = useState("");
  const [categoryHint, setCategoryHint] = useState("regulatory");
  const [fetchInterval, setFetchInterval] = useState(30);

  const isEditing = !!editSource;

  useEffect(() => {
    if (editSource) {
      setName(editSource.name);
      setSourceType(editSource.source_type);
      setUrl(editSource.url || "");
      setCategoryHint(
        (editSource.config_json as Record<string, string>)?.category_hint || "regulatory"
      );
      setFetchInterval(editSource.fetch_interval_minutes);
    } else {
      setName("");
      setSourceType("rss_custom");
      setUrl("");
      setCategoryHint("regulatory");
      setFetchInterval(30);
    }
  }, [editSource, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !url.trim()) return;

    const data = {
      name: name.trim(),
      source_type: sourceType,
      url: url.trim(),
      fetch_interval_minutes: fetchInterval,
      config_json: { category_hint: categoryHint },
    };

    await onSubmit(data);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Source" : "Add New Source"}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Source Name */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-foreground">
            Source Name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., BIS - Press Releases"
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring/20"
            required
          />
        </div>

        {/* Source Type */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-foreground">
            Source Type
          </label>
          <select
            value={sourceType}
            onChange={(e) => setSourceType(e.target.value)}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring/20"
          >
            {SOURCE_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted-foreground">
            {SOURCE_TYPES.find((t) => t.value === sourceType)?.description}
          </p>
        </div>

        {/* Feed URL */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-foreground">
            Feed URL
          </label>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com/rss/feed.xml"
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-mono text-foreground placeholder:text-muted-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring/20"
            required
          />
        </div>

        {/* Category Hint */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-foreground">
            Category Hint
          </label>
          <select
            value={categoryHint}
            onChange={(e) => setCategoryHint(e.target.value)}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring/20"
          >
            {CATEGORY_HINTS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted-foreground">
            Helps the AI categorize signals from this feed
          </p>
        </div>

        {/* Fetch Interval */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-foreground">
            Fetch Interval (minutes)
          </label>
          <input
            type="number"
            value={fetchInterval}
            onChange={(e) => setFetchInterval(Number(e.target.value))}
            min={1}
            max={1440}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring/20"
          />
        </div>

        {/* Buttons */}
        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={isSubmitting || !name.trim() || !url.trim()}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-all hover:bg-primary/90 disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {isEditing ? "Saving..." : "Adding..."}
              </>
            ) : (
              <>
                {isEditing ? (
                  <Save className="h-4 w-4" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                {isEditing ? "Save Changes" : "Add Source"}
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}

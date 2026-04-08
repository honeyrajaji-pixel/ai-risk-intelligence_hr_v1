"use client";

import { useState, useEffect } from "react";
import { Download, Cpu, FileText, Play, Loader2 } from "lucide-react";
import Modal from "@/components/shared/Modal";
import type { JobType } from "@/lib/types";

const JOB_CONFIG: Record<
  JobType,
  { label: string; description: string; icon: typeof Download }
> = {
  ingest_signals: {
    label: "Signal Ingestion",
    description: "Fetch signals from configured data sources",
    icon: Download,
  },
  process_pipeline: {
    label: "Pipeline Processing",
    description: "Run AI analysis on unprocessed signals",
    icon: Cpu,
  },
  generate_digest: {
    label: "Digest Generation",
    description: "Create an AI-powered daily risk digest",
    icon: FileText,
  },
};

interface Props {
  isOpen: boolean;
  onClose: () => void;
  jobType: JobType | null;
  onSubmit: (params: Record<string, unknown>) => void;
  isSubmitting: boolean;
}

function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-border bg-background p-4 transition-colors hover:bg-muted/50">
      <div>
        <p className="text-sm font-medium text-foreground">{label}</p>
        {description && (
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        )}
      </div>
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-all duration-200 ${
          checked ? "bg-primary" : "bg-muted"
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
            checked ? "translate-x-[22px]" : "translate-x-0.5"
          } mt-0.5`}
        />
      </button>
    </label>
  );
}

export default function RunConfigModal({
  isOpen,
  onClose,
  jobType,
  onSubmit,
  isSubmitting,
}: Props) {
  // Ingest config
  const [includeRss, setIncludeRss] = useState(true);
  const [includeNewsapi, setIncludeNewsapi] = useState(true);

  // Process config
  const [signalLimit, setSignalLimit] = useState("");

  // Reset on close/type change
  useEffect(() => {
    if (!isOpen) {
      setIncludeRss(true);
      setIncludeNewsapi(true);
      setSignalLimit("");
    }
  }, [isOpen]);

  if (!jobType) return null;

  const config = JOB_CONFIG[jobType];
  const Icon = config.icon;

  const handleSubmit = () => {
    let params: Record<string, unknown> = {};

    if (jobType === "ingest_signals") {
      params = { include_rss: includeRss, include_newsapi: includeNewsapi };
    } else if (jobType === "process_pipeline") {
      if (signalLimit && parseInt(signalLimit) > 0) {
        params = { limit: parseInt(signalLimit) };
      }
    }

    onSubmit(params);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      {/* Header with icon */}
      <div className="mb-6 flex items-center gap-3">
        <div className="rounded-xl bg-primary/10 p-3">
          <Icon className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h3 className="text-lg font-semibold text-foreground">
            {config.label}
          </h3>
          <p className="text-sm text-muted-foreground">{config.description}</p>
        </div>
      </div>

      {/* Config form per job type */}
      <div className="space-y-3">
        {jobType === "ingest_signals" && (
          <>
            <Toggle
              checked={includeRss}
              onChange={setIncludeRss}
              label="Include RSS Feeds"
              description="Fetch signals from configured RSS sources"
            />
            <Toggle
              checked={includeNewsapi}
              onChange={setIncludeNewsapi}
              label="Include NewsAPI"
              description="Fetch signals from NewsAPI keyword searches"
            />
            {!includeRss && !includeNewsapi && (
              <p className="text-xs text-red-500">
                At least one source must be enabled
              </p>
            )}
          </>
        )}

        {jobType === "process_pipeline" && (
          <div className="rounded-lg border border-border bg-background p-4">
            <label className="text-sm font-medium text-foreground">
              Signal Limit
            </label>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Maximum number of signals to process. Leave empty to process all.
            </p>
            <input
              type="number"
              min="1"
              value={signalLimit}
              onChange={(e) => setSignalLimit(e.target.value)}
              placeholder="All unprocessed signals"
              className="mt-2 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/20"
            />
          </div>
        )}

        {jobType === "generate_digest" && (
          <div className="rounded-lg border border-border bg-background p-4">
            <p className="text-sm text-muted-foreground">
              This will generate a daily digest summarizing the latest risk
              signals, trends, and critical alerts. No additional configuration
              needed.
            </p>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="mt-6 flex items-center gap-3">
        <button
          onClick={handleSubmit}
          disabled={
            isSubmitting ||
            (jobType === "ingest_signals" && !includeRss && !includeNewsapi)
          }
          className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-all hover:bg-primary/90 disabled:opacity-50"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Starting...
            </>
          ) : (
            <>
              <Play className="h-4 w-4" />
              Start Run
            </>
          )}
        </button>
        <button
          onClick={onClose}
          disabled={isSubmitting}
          className="rounded-lg px-4 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          Cancel
        </button>
      </div>
    </Modal>
  );
}

"use client";

import { useState } from "react";
import { usePipelineStore } from "@/stores/usePipelineStore";
import Badge from "@/components/shared/Badge";
import { formatDateTime } from "@/lib/utils";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Inbox,
  Trash2,
  RotateCcw,
} from "lucide-react";
import toast from "react-hot-toast";
import type { PipelineJob, JobType, JobStatus } from "@/lib/types";

/** Capitalise first letter of each word */
const toTitleCase = (s: string) =>
  s.replace(/\b\w/g, (c) => c.toUpperCase());

const JOB_TYPE_LABELS: Record<JobType, string> = {
  ingest_signals: "Ingest",
  process_pipeline: "Process",
  generate_digest: "Digest",
};

const STATUS_BADGE: Record<JobStatus, string> = {
  pending: "new",
  running: "new",
  completed: "resolved",
  failed: "critical",
  cancelled: "warning",
};

function formatDuration(
  started: string | null,
  completed: string | null
): string {
  if (!started || !completed) return "-";
  const diff = Math.floor(
    (new Date(completed).getTime() - new Date(started).getTime()) / 1000
  );
  if (diff < 60) return `${diff}s`;
  const mins = Math.floor(diff / 60);
  const secs = diff % 60;
  return `${mins}m ${secs}s`;
}

function formatRelativeTime(dateStr: string): string {
  const now = Date.now();
  const date = new Date(dateStr).getTime();
  const diff = Math.floor((now - date) / 1000);

  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return formatDateTime(dateStr);
}

export default function JobHistoryTable() {
  const { jobs, total, page, loading, fetchJobs, deleteJob } =
    usePipelineStore();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<JobType | "">("");
  const [filterStatus, setFilterStatus] = useState<JobStatus | "">("");

  const handleFilter = () => {
    const filters: { job_type?: JobType; status?: JobStatus } = {};
    if (filterType) filters.job_type = filterType;
    if (filterStatus) filters.status = filterStatus;
    fetchJobs(1, filters);
  };

  const handleReset = () => {
    setFilterType("");
    setFilterStatus("");
    fetchJobs(1);
  };

  const pageCount = Math.ceil(total / 20);

  return (
    <div className="rounded-lg border border-border bg-card shadow-sm">
      {/* Filters */}
      <div className="flex items-center gap-3 border-b border-border p-4">
        <h3 className="text-sm font-semibold text-foreground">Job History</h3>
        <div className="ml-auto flex items-center gap-2">
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as JobType | "")}
            className="rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring/20"
          >
            <option value="">All Types</option>
            <option value="ingest_signals">Ingest</option>
            <option value="process_pipeline">Process</option>
            <option value="generate_digest">Digest</option>
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as JobStatus | "")}
            className="rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring/20"
          >
            <option value="">All Statuses</option>
            {(["completed", "failed", "running", "pending", "cancelled"] as JobStatus[]).map(
              (s) => (
                <option key={s} value={s}>
                  {toTitleCase(s)}
                </option>
              )
            )}
          </select>
          <button
            onClick={handleFilter}
            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Filter
          </button>
          {(filterType || filterStatus) && (
            <button
              onClick={handleReset}
              className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-border bg-muted/50 text-left text-xs text-muted-foreground">
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">Trigger</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Duration</th>
              <th className="px-4 py-3 font-medium">Started</th>
              <th className="px-4 py-3 font-medium">Result</th>
              <th className="w-10 px-4 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => (
              <JobRow
                key={job.id}
                job={job}
                expanded={expandedId === job.id}
                onToggle={() =>
                  setExpandedId(expandedId === job.id ? null : job.id)
                }
                onDelete={deleteJob}
              />
            ))}
            {jobs.length === 0 && (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-12 text-center"
                >
                  <div className="flex flex-col items-center gap-2">
                    <div className="rounded-full bg-muted p-3">
                      <Inbox className="h-6 w-6 text-muted-foreground" />
                    </div>
                    <p className="text-sm font-medium text-foreground">
                      No jobs found
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Run a pipeline action to see job history here
                    </p>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {pageCount > 1 && (
        <div className="flex items-center justify-center gap-1 border-t border-border p-3">
          <button
            onClick={() => fetchJobs(page - 1)}
            disabled={page <= 1}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-40"
          >
            Previous
          </button>
          {Array.from({ length: Math.min(pageCount, 5) }, (_, i) => {
            const pageNum = i + 1;
            return (
              <button
                key={pageNum}
                onClick={() => fetchJobs(pageNum)}
                className={`h-8 w-8 rounded-lg text-xs font-medium transition-colors ${
                  page === pageNum
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {pageNum}
              </button>
            );
          })}
          {pageCount > 5 && (
            <span className="px-1 text-xs text-muted-foreground">...</span>
          )}
          <button
            onClick={() => fetchJobs(page + 1)}
            disabled={page >= pageCount}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

function JobRow({
  job,
  expanded,
  onToggle,
  onDelete,
}: {
  job: PipelineJob;
  expanded: boolean;
  onToggle: () => void;
  onDelete: (id: string) => Promise<boolean>;
}) {
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  /** Pretty-format a result key: snake_case → Title Case */
  const formatKey = (k: string) =>
    k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  /** Build a short one-line result summary for the table row */
  const resultSummary = job.result_json
    ? Object.entries(job.result_json)
        .filter(([k]) => k !== "status")
        .slice(0, 3)
        .map(([k, v]) => `${formatKey(k)}: ${v}`)
        .join("  ·  ")
    : "-";

  const handleDelete = async () => {
    if (!deleteConfirm) {
      setDeleteConfirm(true);
      setTimeout(() => setDeleteConfirm(false), 3000);
      return;
    }
    setDeleting(true);
    const success = await onDelete(job.id);
    setDeleting(false);
    setDeleteConfirm(false);
    if (success) {
      toast.success("Job deleted");
    } else {
      toast.error("Failed to delete job");
    }
  };

  const canDelete = job.status !== "running";

  return (
    <>
      <tr
        className="cursor-pointer border-b border-border/50 text-sm transition-colors hover:bg-muted/50"
        onClick={onToggle}
      >
        <td className="px-4 py-3 font-medium text-foreground">
          {JOB_TYPE_LABELS[job.job_type]}
        </td>
        <td className="px-4 py-3">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
              job.trigger === "scheduled"
                ? "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                : "bg-zinc-500/10 text-zinc-400 border border-zinc-500/20"
            }`}
          >
            {job.trigger === "scheduled" ? "⏱ Auto" : "▶ Manual"}
          </span>
        </td>
        <td className="px-4 py-3">
          <Badge variant={STATUS_BADGE[job.status] as any}>
            {toTitleCase(job.status)}
          </Badge>
        </td>
        <td className="px-4 py-3 text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {formatDuration(job.started_at, job.completed_at)}
          </span>
        </td>
        <td
          className="px-4 py-3 text-muted-foreground"
          title={job.started_at ? formatDateTime(job.started_at) : undefined}
        >
          {job.started_at ? formatRelativeTime(job.started_at) : "-"}
        </td>
        <td className="max-w-xs truncate px-4 py-3 text-muted-foreground">
          {resultSummary}
        </td>
        <td className="px-4 py-3">
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </td>
      </tr>
      {expanded && (
        <tr className="border-b border-border/50">
          <td colSpan={7} className="bg-muted/30 px-4 py-4">
            <div className="flex gap-4">
              {/* Details */}
              <div className="flex-1 space-y-3 border-l-2 border-primary/20 pl-4 text-xs">
                <div>
                  <span className="font-medium text-foreground">Job ID:</span>{" "}
                  <span className="font-mono text-muted-foreground">
                    {job.id}
                  </span>
                </div>
                {job.status_message && (
                  <div>
                    <span className="font-medium text-foreground">
                      Message:
                    </span>{" "}
                    <span className="text-muted-foreground">
                      {job.status_message}
                    </span>
                  </div>
                )}
                {job.params_json && Object.keys(job.params_json).length > 0 && (
                  <div>
                    <span className="font-medium text-foreground">Parameters</span>
                    <div className="mt-1.5 grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-lg border border-border bg-muted/50 p-3 sm:grid-cols-3">
                      {Object.entries(job.params_json).map(([k, v]) => (
                        <div key={k}>
                          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                            {formatKey(k)}
                          </span>
                          <p className="font-medium text-foreground">
                            {String(v)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {job.result_json && (
                  <div>
                    <span className="font-medium text-foreground">Result</span>
                    <div className="mt-1.5 grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-lg border border-border bg-muted/50 p-3 sm:grid-cols-3">
                      {Object.entries(job.result_json)
                        .filter(([k]) => k !== "status")
                        .map(([k, v]) => (
                          <div key={k}>
                            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                              {formatKey(k)}
                            </span>
                            <p className="font-medium text-foreground">
                              {String(v)}
                            </p>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
                {job.error_message && (
                  <div>
                    <span className="font-medium text-red-600 dark:text-red-400">
                      Error:
                    </span>
                    <pre className="mt-1 overflow-x-auto rounded bg-red-50 p-2 text-red-700 dark:bg-red-500/10 dark:text-red-400">
                      {job.error_message}
                    </pre>
                  </div>
                )}
              </div>

              {/* Actions */}
              {canDelete && (
                <div className="flex shrink-0 flex-col items-end">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete();
                    }}
                    disabled={deleting}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                      deleteConfirm
                        ? "bg-red-500 text-white hover:bg-red-600"
                        : "border border-border text-muted-foreground hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-500"
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {deleting
                      ? "Deleting..."
                      : deleteConfirm
                      ? "Confirm Delete"
                      : "Delete"}
                  </button>
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

"use client";

import { useEffect, useState } from "react";
import {
  Download,
  Cpu,
  FileText,
  CheckCircle2,
  XCircle,
  Clock,
  StopCircle,
} from "lucide-react";
import { useSSE } from "@/lib/useSSE";
import { usePipelineStore } from "@/stores/usePipelineStore";
import toast from "react-hot-toast";
import type { PipelineJob, JobType } from "@/lib/types";
import { API_BASE_URL } from "@/lib/constants";

const JOB_ICONS: Record<JobType, typeof Download> = {
  ingest_signals: Download,
  process_pipeline: Cpu,
  generate_digest: FileText,
};

const JOB_LABELS: Record<JobType, string> = {
  ingest_signals: "Signal Ingestion",
  process_pipeline: "Pipeline Processing",
  generate_digest: "Digest Generation",
};

function formatElapsed(startedAt: string | null): string {
  if (!startedAt) return "0s";
  const start = new Date(startedAt).getTime();
  const diff = Math.floor((Date.now() - start) / 1000);
  if (diff < 60) return `${diff}s`;
  const mins = Math.floor(diff / 60);
  const secs = diff % 60;
  return `${mins}m ${secs}s`;
}

interface Props {
  job: PipelineJob;
}

export default function ActiveJobCard({ job }: Props) {
  const { updateJobFromSSE, cancelJob } = usePipelineStore();
  const [elapsed, setElapsed] = useState("0s");
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const isActive = job.status === "pending" || job.status === "running";
  const sseUrl = isActive
    ? `${API_BASE_URL}/pipeline/jobs/${job.id}/stream`
    : null;
  const { data } = useSSE(sseUrl);

  // Update store when SSE data arrives
  useEffect(() => {
    if (data) {
      updateJobFromSSE(data);
    }
  }, [data, updateJobFromSSE]);

  // Live elapsed time counter
  useEffect(() => {
    if (!isActive) return;
    const interval = setInterval(() => {
      setElapsed(formatElapsed(job.started_at));
    }, 1000);
    return () => clearInterval(interval);
  }, [isActive, job.started_at]);

  // Reset cancel confirm when job changes
  useEffect(() => {
    setCancelConfirm(false);
  }, [job.status]);

  const progress = data?.progress ?? job.progress;
  const statusMessage = data?.status_message ?? job.status_message;
  const status = data?.status ?? job.status;
  const Icon = JOB_ICONS[job.job_type];

  const isCompleted = status === "completed";
  const isFailed = status === "failed";

  const handleCancel = async () => {
    if (!cancelConfirm) {
      setCancelConfirm(true);
      setTimeout(() => setCancelConfirm(false), 3000);
      return;
    }
    setCancelling(true);
    const success = await cancelJob(job.id);
    setCancelling(false);
    setCancelConfirm(false);
    if (success) {
      toast.success("Job cancelled");
    } else {
      toast.error("Failed to cancel job");
    }
  };

  return (
    <div
      className={`rounded-lg border bg-card p-4 transition-all duration-300 ${
        isActive
          ? "border-primary/30 shadow-lg"
          : isCompleted
          ? "border-green-500/30 shadow-sm"
          : isFailed
          ? "border-red-500/30 bg-red-500/5 shadow-sm"
          : "border-border shadow-sm"
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div
            className={`rounded-lg p-2.5 ${
              isActive
                ? "bg-primary/10 animate-pulse"
                : isCompleted
                ? "bg-green-500/10"
                : "bg-red-500/10"
            }`}
          >
            <Icon
              className={`h-5 w-5 ${
                isActive
                  ? "text-primary"
                  : isCompleted
                  ? "text-green-500"
                  : "text-red-500"
              }`}
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-semibold text-foreground">
                {JOB_LABELS[job.job_type]}
              </h4>
              {job.trigger === "scheduled" && (
                <span className="inline-flex items-center rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 px-1.5 py-0.5 text-[9px] font-medium">
                  Auto
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {statusMessage || "Queued"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {isActive && (
            <>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="h-3 w-3" />
                {elapsed}
              </span>
              <button
                onClick={handleCancel}
                disabled={cancelling}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                  cancelConfirm
                    ? "bg-red-500 text-white hover:bg-red-600"
                    : "border border-border text-muted-foreground hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-500"
                }`}
              >
                <StopCircle className="h-3.5 w-3.5" />
                {cancelling
                  ? "Cancelling..."
                  : cancelConfirm
                  ? "Confirm Cancel"
                  : "Cancel"}
              </button>
            </>
          )}
          {isCompleted && (
            <div className="animate-in zoom-in-50 duration-300">
              <CheckCircle2 className="h-5 w-5 text-green-500" />
            </div>
          )}
          {isFailed && <XCircle className="h-5 w-5 text-red-500" />}
        </div>
      </div>

      {/* Progress bar */}
      <div className="mt-3">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="font-medium">{progress}%</span>
          {isCompleted && job.result_json && (
            <span className="text-green-600 dark:text-green-400">
              {Object.entries(job.result_json)
                .filter(([k]) => k !== "status")
                .map(([k, v]) => `${k}: ${v}`)
                .join(", ")}
            </span>
          )}
        </div>
        <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full rounded-full transition-all duration-500 ease-out ${
              isCompleted
                ? "bg-gradient-to-r from-green-500 to-emerald-400"
                : isFailed
                ? "bg-gradient-to-r from-red-500 to-rose-400"
                : "bg-gradient-to-r from-primary to-primary/70"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Error message */}
      {isFailed && job.error_message && (
        <p className="mt-2 text-xs text-red-600 dark:text-red-400">
          {job.error_message}
        </p>
      )}
    </div>
  );
}

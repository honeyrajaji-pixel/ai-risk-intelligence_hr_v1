"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Download, Cpu, FileText, ArrowRight, Loader2, CheckCircle2, XCircle, Network, Eye } from "lucide-react";
import { usePipelineStore } from "@/stores/usePipelineStore";
import toast from "react-hot-toast";
import type { JobType, PipelineJob } from "@/lib/types";

const QUICK_ACTIONS: { type: JobType; label: string; icon: typeof Download }[] = [
  { type: "ingest_signals", label: "Ingest", icon: Download },
  { type: "process_pipeline", label: "Process", icon: Cpu },
  { type: "generate_digest", label: "Digest", icon: FileText },
];

function MiniJobItem({ job }: { job: PipelineJob }) {
  const isRunning = job.status === "running" || job.status === "pending";
  const isCompleted = job.status === "completed";
  const isFailed = job.status === "failed";

  return (
    <div className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-2">
      <div className="flex items-center gap-2">
        {isRunning && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />}
        {isCompleted && <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />}
        {isFailed && <XCircle className="h-3.5 w-3.5 text-red-500" />}
        <span className="text-xs font-medium text-foreground">
          {job.job_type.replace(/_/g, " ")}
        </span>
      </div>
      <div className="flex items-center gap-2">
        {isRunning && (
          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all duration-500"
              style={{ width: `${job.progress}%` }}
            />
          </div>
        )}
        <span className="text-xs text-muted-foreground">
          {job.status_message || job.status}
        </span>
      </div>
    </div>
  );
}

export default function CommandCenter() {
  const { activeJobs, health, createJob, fetchActiveJobs, fetchHealth } =
    usePipelineStore();

  useEffect(() => {
    fetchHealth();
    fetchActiveJobs();
  }, [fetchHealth, fetchActiveJobs]);

  const handleQuickAction = async (type: JobType) => {
    const job = await createJob(type);
    if (job) {
      toast.success(`${type.replace(/_/g, " ")} job started`);
    }
  };

  const recentJobs = activeJobs.slice(0, 3);

  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">
          Pipeline Command Center
        </h2>
        <Link
          href="/risk-processing"
          className="flex items-center gap-1 text-xs text-primary hover:underline"
        >
          View All <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      {/* Intelligence Quick Nav */}
      <div className="mt-4 flex gap-2">
        <Link
          href="/risk-briefing"
          className="flex items-center gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs font-medium text-foreground hover:bg-muted/50 transition-colors"
        >
          <FileText className="h-3.5 w-3.5" />
          Briefing
        </Link>
        <Link
          href="/graphs"
          className="flex items-center gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs font-medium text-foreground hover:bg-muted/50 transition-colors"
        >
          <Network className="h-3.5 w-3.5" />
          Graph
        </Link>
        <Link
          href="/watchlist"
          className="flex items-center gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs font-medium text-foreground hover:bg-muted/50 transition-colors"
        >
          <Eye className="h-3.5 w-3.5" />
          Watchlists
        </Link>
      </div>

      {/* Divider */}
      <div className="my-3 border-t border-border/50" />

      {/* Pipeline Actions */}
      <p className="mb-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        Pipeline
      </p>
      <div className="flex gap-2">
        {QUICK_ACTIONS.map((action) => (
          <button
            key={action.type}
            onClick={() => handleQuickAction(action.type)}
            className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-all hover:border-primary/30 hover:bg-primary/5"
          >
            <action.icon className="h-3.5 w-3.5 text-primary" />
            {action.label}
          </button>
        ))}

        {/* Health summary */}
        {health && (
          <div className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-green-500" />
              {health.completed} done
            </span>
            {health.failed > 0 && (
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-red-500" />
                {health.failed} failed
              </span>
            )}
            {health.running > 0 && (
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
                {health.running} running
              </span>
            )}
          </div>
        )}
      </div>

      {/* Recent Jobs */}
      {recentJobs.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {recentJobs.map((job) => (
            <MiniJobItem key={job.id} job={job} />
          ))}
        </div>
      )}
    </div>
  );
}

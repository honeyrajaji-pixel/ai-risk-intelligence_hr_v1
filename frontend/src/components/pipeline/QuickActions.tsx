"use client";

import { useState } from "react";
import { Download, Cpu, FileText, Loader2, Play } from "lucide-react";
import { usePipelineStore } from "@/stores/usePipelineStore";
import RunConfigModal from "@/components/pipeline/RunConfigModal";
import toast from "react-hot-toast";
import type { JobType } from "@/lib/types";

const actions: {
  type: JobType;
  label: string;
  description: string;
  icon: typeof Download;
}[] = [
  {
    type: "ingest_signals",
    label: "Ingest Signals",
    description: "Fetch signals from RSS feeds and NewsAPI sources",
    icon: Download,
  },
  {
    type: "process_pipeline",
    label: "Process Pipeline",
    description: "Run AI analysis on unprocessed signals",
    icon: Cpu,
  },
  {
    type: "generate_digest",
    label: "Generate Digest",
    description: "Create an AI-powered daily risk digest",
    icon: FileText,
  },
];

export default function QuickActions() {
  const { createJob, activeJobs } = usePipelineStore();
  const [modalType, setModalType] = useState<JobType | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isTypeRunning = (type: JobType) =>
    activeJobs.some(
      (j) =>
        j.job_type === type &&
        (j.status === "running" || j.status === "pending")
    );

  const handleSubmit = async (params: Record<string, unknown>) => {
    if (!modalType) return;
    setIsSubmitting(true);
    const job = await createJob(modalType, params);
    setIsSubmitting(false);
    if (job) {
      toast.success(`${modalType.replace(/_/g, " ")} job started`);
      setModalType(null);
    } else {
      toast.error("Failed to create job");
    }
  };

  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {actions.map((action) => {
          const running = isTypeRunning(action.type);
          return (
            <div
              key={action.type}
              className={`rounded-lg border-l-4 border border-border bg-card p-5 shadow-sm transition-all duration-200 ${
                running
                  ? "border-l-amber-500 opacity-75"
                  : "border-l-primary hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md"
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="rounded-xl bg-primary/10 p-3">
                  <action.icon className="h-5 w-5 text-primary" />
                </div>
                <div className="flex-1">
                  <h3 className="text-sm font-semibold text-foreground">
                    {action.label}
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {action.description}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setModalType(action.type)}
                disabled={running}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-all hover:bg-primary/90 disabled:opacity-50"
              >
                {running ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Running...
                  </>
                ) : (
                  <>
                    Configure & Run
                    <Play className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>

      <RunConfigModal
        isOpen={modalType !== null}
        onClose={() => setModalType(null)}
        jobType={modalType}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
      />
    </>
  );
}

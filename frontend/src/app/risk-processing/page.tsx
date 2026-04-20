"use client";

import { useEffect, useState, useCallback } from "react";
import { usePipelineStore } from "@/stores/usePipelineStore";
import QuickActions from "@/components/pipeline/QuickActions";
import ActiveJobCard from "@/components/pipeline/ActiveJobCard";
import JobHistoryTable from "@/components/pipeline/JobHistoryTable";
import PipelineHealthBar from "@/components/pipeline/PipelineHealthBar";
import ConversionFrameworkPanel from "@/components/pipeline/ConversionFrameworkPanel";
import {
  Activity,
  Zap,
  RefreshCw,
  Layers,
} from "lucide-react";

export default function PipelinePage() {
  const { activeJobs, health, loading, fetchJobs, fetchActiveJobs, fetchHealth } =
    usePipelineStore();
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [isRefreshing, setIsRefreshing] = useState(false);

  const refreshAll = useCallback(async () => {
    setIsRefreshing(true);
    await Promise.all([fetchHealth(), fetchActiveJobs(), fetchJobs()]);
    setLastRefreshed(new Date());
    setIsRefreshing(false);
  }, [fetchHealth, fetchActiveJobs, fetchJobs]);

  useEffect(() => {
    refreshAll();

    // Poll every 30 seconds
    const interval = setInterval(() => {
      fetchHealth();
      fetchActiveJobs();
      setLastRefreshed(new Date());
    }, 30000);

    return () => clearInterval(interval);
  }, [refreshAll, fetchHealth, fetchActiveJobs]);

  const formatLastRefreshed = () => {
    const now = Date.now();
    const diff = Math.floor((now - lastRefreshed.getTime()) / 1000);
    if (diff < 5) return "just now";
    if (diff < 60) return `${diff}s ago`;
    return `${Math.floor(diff / 60)}m ago`;
  };

  // Keep "last refreshed" display updating
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 5000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <Activity className="h-6 w-6 text-primary" />
            Risk Processing
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Monitor and manage data ingestion, processing, and digest generation
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            Updated {formatLastRefreshed()}
          </span>
          <button
            onClick={refreshAll}
            disabled={isRefreshing}
            className="rounded-lg border border-border p-2 text-muted-foreground transition-all hover:border-primary/30 hover:bg-muted hover:text-foreground"
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
            />
          </button>
        </div>
      </div>

      {/* Health Stats */}
      <PipelineHealthBar health={health} />

      {/* Quick Actions Section */}
      <div>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-foreground">
          <Zap className="h-5 w-5 text-primary" />
          Quick Actions
        </h2>
        <QuickActions />
      </div>

      {/* How the agent converts signals → risks (framework transparency) */}
      <ConversionFrameworkPanel />

      {/* Active Jobs Section */}
      {activeJobs.length > 0 && (
        <div>
          <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-foreground">
            <Layers className="h-5 w-5 text-primary" />
            Active Jobs
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
              {activeJobs.length}
            </span>
          </h2>
          <div className="space-y-3">
            {activeJobs.map((job) => (
              <ActiveJobCard key={job.id} job={job} />
            ))}
          </div>
        </div>
      )}

      {/* Job History */}
      <div>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-foreground">
          <Activity className="h-5 w-5 text-primary" />
          History
        </h2>
        <JobHistoryTable />
      </div>
    </div>
  );
}

"use client";

import { CheckCircle2, XCircle, Loader2, Clock, Activity } from "lucide-react";
import type { PipelineHealth } from "@/lib/types";

interface Props {
  health: PipelineHealth | null;
}

export default function PipelineHealthBar({ health }: Props) {
  if (!health) return null;

  const stats = [
    {
      label: "Total (24h)",
      value: health.total_jobs_24h,
      icon: Activity,
      color: "text-foreground",
      iconBg: "bg-slate-100 dark:bg-slate-500/10",
      accentBorder: "border-t-slate-400 dark:border-t-slate-500",
    },
    {
      label: "Completed",
      value: health.completed,
      icon: CheckCircle2,
      color: "text-green-600 dark:text-green-400",
      iconBg: "bg-green-100 dark:bg-green-500/10",
      accentBorder: "border-t-green-500",
    },
    {
      label: "Failed",
      value: health.failed,
      icon: XCircle,
      color: "text-red-600 dark:text-red-400",
      iconBg: "bg-red-100 dark:bg-red-500/10",
      accentBorder: "border-t-red-500",
    },
    {
      label: "Running",
      value: health.running,
      icon: Loader2,
      color: "text-blue-600 dark:text-blue-400",
      iconBg: "bg-blue-100 dark:bg-blue-500/10",
      accentBorder: "border-t-blue-500",
      showPulse: health.running > 0,
    },
    {
      label: "Avg Duration",
      value: health.avg_duration_seconds
        ? `${Math.round(health.avg_duration_seconds)}s`
        : "-",
      icon: Clock,
      color: "text-amber-600 dark:text-amber-400",
      iconBg: "bg-amber-100 dark:bg-amber-500/10",
      accentBorder: "border-t-amber-500",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
      {stats.map((stat) => (
        <div
          key={stat.label}
          className={`flex items-center gap-3 rounded-lg border border-border border-t-2 ${stat.accentBorder} bg-card p-4 shadow-sm transition-all duration-200 hover:border-primary/30 hover:shadow-md`}
        >
          <div className={`rounded-lg p-2 ${stat.iconBg}`}>
            <stat.icon
              className={`h-4 w-4 shrink-0 ${stat.color} ${
                stat.showPulse ? "animate-spin" : ""
              }`}
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <p className="text-2xl font-bold text-foreground">{stat.value}</p>
              {stat.showPulse && (
                <span className="h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
              )}
            </div>
            <p className="text-xs text-muted-foreground">{stat.label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

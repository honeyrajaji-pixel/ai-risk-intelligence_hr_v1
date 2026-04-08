"use client";

import type { GraphStats } from "@/lib/types";

const STAT_CONFIG: { key: string; label: string; dotColor: string }[] = [
  { key: "Risk", label: "Risks", dotColor: "bg-red-500" },
  { key: "Entity", label: "Entities", dotColor: "bg-indigo-500" },
  { key: "Region", label: "Regions", dotColor: "bg-green-500" },
  { key: "Signal", label: "Signals", dotColor: "bg-purple-500" },
];

interface GraphStatsBarProps {
  stats: GraphStats | null;
}

export default function GraphStatsBar({ stats }: GraphStatsBarProps) {
  if (!stats) return null;

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {STAT_CONFIG.map(({ key, label, dotColor }) => (
        <div
          key={key}
          className="rounded-lg border border-border bg-card px-4 py-3"
        >
          <div className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-full ${dotColor}`} />
            <p className="text-xs text-muted-foreground">{label}</p>
          </div>
          <p className="mt-1 text-xl font-semibold text-foreground">
            {(stats.nodes[key] ?? 0).toLocaleString()}
          </p>
        </div>
      ))}
    </div>
  );
}

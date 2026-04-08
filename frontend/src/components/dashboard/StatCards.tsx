"use client";

import { Activity, AlertTriangle, ChevronRight, Shield, TrendingUp } from "lucide-react";
import Link from "next/link";

interface StatCardsProps {
  summary: {
    total_signals: number;
    total_risks: number;
    total_alerts: number;
    critical_alerts: number;
    avg_severity: number;
    signals_today: number;
    risks_today: number;
  } | null;
}

export default function StatCards({ summary }: StatCardsProps) {
  const stats = [
    {
      label: "Total Signals",
      value: summary?.total_signals ?? 0,
      icon: Activity,
      sub: `${summary?.signals_today ?? 0} today`,
      color: "text-blue-500 dark:text-blue-400",
      bg: "bg-blue-100 dark:bg-blue-500/10",
      href: "/signals",
    },
    {
      label: "Risk Items",
      value: summary?.total_risks ?? 0,
      icon: Shield,
      sub: `${summary?.risks_today ?? 0} today`,
      color: "text-purple-500 dark:text-purple-400",
      bg: "bg-purple-100 dark:bg-purple-500/10",
      href: "/risks",
    },
    {
      label: "Active Alerts",
      value: summary?.total_alerts ?? 0,
      icon: AlertTriangle,
      sub: `${summary?.critical_alerts ?? 0} critical`,
      color: "text-yellow-600 dark:text-yellow-400",
      bg: "bg-yellow-100 dark:bg-yellow-500/10",
      href: "/alerts",
    },
    {
      label: "Avg Severity",
      value: summary?.avg_severity?.toFixed(1) ?? "0.0",
      icon: TrendingUp,
      sub: "out of 10",
      color: "text-red-500 dark:text-red-400",
      bg: "bg-red-100 dark:bg-red-500/10",
      href: "/risks",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {stats.map((stat) => (
        <Link key={stat.label} href={stat.href} className="group">
          <div className="relative rounded-lg border border-border bg-card p-5 transition-all duration-200 hover:border-primary/30 hover:shadow-md hover:cursor-pointer">
            <ChevronRight className="absolute top-3 right-3 h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">{stat.label}</p>
              <div className={`rounded-lg p-2 ${stat.bg}`}>
                <stat.icon className={`h-4 w-4 ${stat.color}`} />
              </div>
            </div>
            <p className="mt-2 text-2xl font-semibold text-foreground">{stat.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{stat.sub}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}

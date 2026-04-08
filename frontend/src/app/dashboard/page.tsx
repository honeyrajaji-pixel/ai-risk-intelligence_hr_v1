"use client";

import { useEffect } from "react";
import { useDashboardStore } from "@/stores/useDashboardStore";
import StatCards from "@/components/dashboard/StatCards";
import RiskRadarChart from "@/components/dashboard/RiskRadarChart";
import TrendChart from "@/components/dashboard/TrendChart";
import TopRiskCards from "@/components/dashboard/TopRiskCards";
import RiskThemesChart from "@/components/dashboard/RiskThemesChart";
import CommandCenter from "@/components/dashboard/CommandCenter";
import BriefingSummaryWidget from "@/components/dashboard/BriefingSummaryWidget";
import LoadingSpinner from "@/components/shared/LoadingSpinner";

export default function DashboardPage() {
  const { summary, radarData, trendData, topRisks, themeData, loading, fetchAll } =
    useDashboardStore();

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  if (loading && !summary) return <LoadingSpinner size="lg" />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Risk Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Real-time overview of your risk landscape
        </p>
      </div>

      <StatCards summary={summary} />

      <BriefingSummaryWidget />

      <CommandCenter />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <RiskRadarChart data={radarData} />
        <TrendChart data={trendData} />
      </div>

      <RiskThemesChart data={themeData} />

      <TopRiskCards risks={topRisks} />
    </div>
  );
}

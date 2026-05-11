"use client";

import { useEffect } from "react";
import { LayoutDashboard } from "lucide-react";
import { useDashboardStore } from "@/stores/useDashboardStore";
import StatCards from "@/components/dashboard/StatCards";
import RiskRadarChart from "@/components/dashboard/RiskRadarChart";
import TrendChart from "@/components/dashboard/TrendChart";
import TopRiskCards from "@/components/dashboard/TopRiskCards";
import RiskThemesChart from "@/components/dashboard/RiskThemesChart";
import CommandCenter from "@/components/dashboard/CommandCenter";
import BriefingSummaryWidget from "@/components/dashboard/BriefingSummaryWidget";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import PageHeader from "@/components/shared/PageHeader";

export default function DashboardPage() {
  const { summary, radarData, trendData, topRisks, themeData, dateMode, setDateMode, loading, fetchAll } =
    useDashboardStore();

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  if (loading && !summary) return <LoadingSpinner size="lg" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Risk Summary"
        subtitle="Real-time overview of your risk landscape"
        icon={LayoutDashboard}
      />

      {/* 1. KPIs */}
      <StatCards summary={summary} />

      {/* 2. Charts & visuals */}
      <div className="flex items-center justify-end gap-1.5 -mb-4">
        <span className="text-[10px] text-muted-foreground">Date by:</span>
        <div className="flex rounded-md border border-border overflow-hidden">
          <button
            onClick={() => setDateMode("published")}
            className={`px-2 py-0.5 text-[10px] font-medium transition-colors ${
              dateMode === "published"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Published
          </button>
          <button
            onClick={() => setDateMode("ingested")}
            className={`px-2 py-0.5 text-[10px] font-medium transition-colors ${
              dateMode === "ingested"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Ingested
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <RiskRadarChart data={radarData} />
        <TrendChart data={trendData} />
      </div>

      <RiskThemesChart data={themeData} />

      {/* 3. Latest Intelligence Brief */}
      <BriefingSummaryWidget />

      {/* 4. Top Risks */}
      <TopRiskCards risks={topRisks} />

      {/* 5. Pipeline Command Center */}
      <CommandCenter />
    </div>
  );
}

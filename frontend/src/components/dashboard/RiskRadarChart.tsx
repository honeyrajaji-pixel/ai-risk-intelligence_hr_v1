"use client";

import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import Link from "next/link";
import { RISK_CATEGORY_LABELS, RISK_CATEGORY_COLORS } from "@/lib/constants";
import { useChartTheme } from "@/lib/useChartTheme";
import type { RadarDataPoint, RiskCategory } from "@/lib/types";

export default function RiskRadarChart({ data }: { data: RadarDataPoint[] }) {
  const theme = useChartTheme();

  const chartData = data.map((d) => ({
    ...d,
    label: RISK_CATEGORY_LABELS[d.category] || d.category,
    fullMark: 10,
  }));

  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <h3 className="mb-4 text-sm font-medium text-card-foreground">Risk Radar</h3>
      {chartData.length > 0 ? (
        <ResponsiveContainer width="100%" height={300}>
          <RadarChart data={chartData}>
            <PolarGrid stroke={theme.grid} />
            <PolarAngleAxis
              dataKey="label"
              tick={{ fill: theme.axisText, fontSize: 11 }}
            />
            <PolarRadiusAxis
              angle={30}
              domain={[0, 10]}
              tick={{ fill: theme.axisTextSecondary, fontSize: 10 }}
            />
            <Radar
              name="Avg Severity"
              dataKey="avg_severity"
              stroke="#3b82f6"
              fill="#3b82f6"
              fillOpacity={0.2}
            />
            <Radar
              name="Count"
              dataKey="count"
              stroke="#8b5cf6"
              fill="#8b5cf6"
              fillOpacity={0.15}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: theme.tooltipBg,
                border: `1px solid ${theme.tooltipBorder}`,
                borderRadius: "8px",
                color: theme.tooltipText,
              }}
            />
          </RadarChart>
        </ResponsiveContainer>
      ) : (
        <div className="flex h-[300px] items-center justify-center text-sm text-muted-foreground">
          No risk data available
        </div>
      )}
      {/* Clickable Category Legend */}
      <div className="flex flex-wrap gap-2 mt-3 justify-center">
        {(Object.keys(RISK_CATEGORY_LABELS) as RiskCategory[]).map((cat) => (
          <Link
            key={cat}
            href={`/risks?category=${cat}`}
            className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors"
          >
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ backgroundColor: RISK_CATEGORY_COLORS[cat] }}
            />
            {RISK_CATEGORY_LABELS[cat]}
          </Link>
        ))}
      </div>
    </div>
  );
}

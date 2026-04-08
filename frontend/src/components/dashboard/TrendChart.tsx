"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import Link from "next/link";
import { RISK_CATEGORY_COLORS, RISK_CATEGORY_LABELS } from "@/lib/constants";
import { useChartTheme } from "@/lib/useChartTheme";
import type { TrendDataPoint, RiskCategory } from "@/lib/types";

export default function TrendChart({ data }: { data: TrendDataPoint[] }) {
  const theme = useChartTheme();

  // Pivot: group by date, with category counts as columns
  const dateMap = new Map<string, Record<string, number>>();
  for (const d of data) {
    if (!dateMap.has(d.date)) dateMap.set(d.date, {});
    const row = dateMap.get(d.date)!;
    row[d.category] = d.count;
  }

  const chartData = Array.from(dateMap.entries())
    .map(([date, cats]) => ({ date, ...cats }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const categories = Array.from(new Set(data.map((d) => d.category))) as RiskCategory[];

  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <h3 className="mb-4 text-sm font-medium text-card-foreground">Risk Trends</h3>
      {chartData.length > 0 ? (
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke={theme.grid} />
            <XAxis
              dataKey="date"
              tick={{ fill: theme.axisText, fontSize: 11 }}
              tickFormatter={(v) => v.slice(5)}
            />
            <YAxis tick={{ fill: theme.axisTextSecondary, fontSize: 10 }} />
            <Tooltip
              contentStyle={{
                backgroundColor: theme.tooltipBg,
                border: `1px solid ${theme.tooltipBorder}`,
                borderRadius: "8px",
                color: theme.tooltipText,
              }}
            />
            {categories.map((cat) => (
              <Line
                key={cat}
                type="monotone"
                dataKey={cat}
                name={RISK_CATEGORY_LABELS[cat] || cat}
                stroke={RISK_CATEGORY_COLORS[cat] || "#64748b"}
                strokeWidth={2}
                dot={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <div className="flex h-[300px] items-center justify-center text-sm text-muted-foreground">
          No trend data available
        </div>
      )}
      {/* Clickable Category Legend */}
      {categories.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-3 justify-center">
          {categories.map((cat) => (
            <Link
              key={cat}
              href={`/risks?category=${cat}`}
              className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors"
            >
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: RISK_CATEGORY_COLORS[cat] || "#64748b" }}
              />
              {RISK_CATEGORY_LABELS[cat] || cat}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

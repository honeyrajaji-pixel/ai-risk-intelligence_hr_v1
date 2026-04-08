"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { RISK_CATEGORY_COLORS, SUBCATEGORY_LABELS } from "@/lib/constants";
import { useChartTheme } from "@/lib/useChartTheme";
import type { ThemeDataPoint, RiskCategory } from "@/lib/types";
import { useRouter } from "next/navigation";

export default function RiskThemesChart({ data }: { data: ThemeDataPoint[] }) {
  const theme = useChartTheme();
  const router = useRouter();

  const chartData = data
    .filter((d) => d.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 15)
    .map((d) => ({
      ...d,
      label: SUBCATEGORY_LABELS[d.subcategory] || d.subcategory,
      color: RISK_CATEGORY_COLORS[d.category as RiskCategory] || "#64748b",
    }));

  const handleBarClick = (entry: (typeof chartData)[number]) => {
    router.push(`/risks?subcategory=${entry.subcategory}`);
  };

  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <h3 className="mb-4 text-sm font-medium text-card-foreground">
        Risk Themes
      </h3>
      {chartData.length > 0 ? (
        <ResponsiveContainer width="100%" height={Math.max(300, chartData.length * 32)}>
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 0, right: 20, bottom: 0, left: 0 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              stroke={theme.grid}
              horizontal={false}
            />
            <XAxis
              type="number"
              tick={{ fill: theme.axisTextSecondary, fontSize: 10 }}
              allowDecimals={false}
            />
            <YAxis
              type="category"
              dataKey="label"
              width={170}
              tick={{ fill: theme.axisText, fontSize: 11 }}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: theme.tooltipBg,
                border: `1px solid ${theme.tooltipBorder}`,
                borderRadius: "8px",
                color: theme.tooltipText,
              }}
              formatter={(value: number, name: string) => {
                if (name === "count") return [value, "Risks"];
                if (name === "avg_severity") return [value.toFixed(1), "Avg Severity"];
                return [value, name];
              }}
              labelFormatter={(label) => label}
            />
            <Bar
              dataKey="count"
              name="count"
              radius={[0, 4, 4, 0]}
              cursor="pointer"
              onClick={(_: unknown, index: number) => handleBarClick(chartData[index])}
            >
              {chartData.map((entry, index) => (
                <Cell key={index} fill={entry.color} fillOpacity={0.7} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <div className="flex h-[300px] items-center justify-center text-sm text-muted-foreground">
          No theme data available. Process signals to see risk themes.
        </div>
      )}
    </div>
  );
}

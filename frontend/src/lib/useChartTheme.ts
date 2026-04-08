"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

interface ChartTheme {
  grid: string;
  axisText: string;
  axisTextSecondary: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  legendText: string;
}

const lightTheme: ChartTheme = {
  grid: "#e2e8f0",
  axisText: "#64748b",
  axisTextSecondary: "#94a3b8",
  tooltipBg: "#ffffff",
  tooltipBorder: "#e2e8f0",
  tooltipText: "#1e293b",
  legendText: "#64748b",
};

const darkTheme: ChartTheme = {
  grid: "#222225",
  axisText: "#71717a",
  axisTextSecondary: "#52525b",
  tooltipBg: "#111113",
  tooltipBorder: "#222225",
  tooltipText: "#e4e4e7",
  legendText: "#71717a",
};

export function useChartTheme(): ChartTheme {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  if (!mounted) return darkTheme;
  return resolvedTheme === "dark" ? darkTheme : lightTheme;
}

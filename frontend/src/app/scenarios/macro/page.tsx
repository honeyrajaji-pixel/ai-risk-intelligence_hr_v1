"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  Database,
  ExternalLink,
  Eye,
  GitBranch,
  GitCompare,
  History,
  MessageSquare,
  Network,
  Play,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Target,
  TrendingUp,
  X,
  Zap,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import Card, { CardHeader } from "@/components/shared/Card";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import PageHeader from "@/components/shared/PageHeader";
import Badge from "@/components/shared/Badge";
import { GovernanceDrawerTrigger } from "@/components/governance/GovernanceDrawer";
import { cn } from "@/lib/utils";
import {
  useMacroShockStore,
  type InsuranceMicroVariable,
  type MacroVariable,
  type NarrativeBlock,
  type PeriodPoint,
  type SankeyData,
  type ShockScenario,
} from "@/stores/useMacroShockStore";

const KRI_COLOURS: Record<string, string> = {
  green: "bg-emerald-500/15 text-emerald-600 border-emerald-500/30",
  amber: "bg-amber-500/15 text-amber-600 border-amber-500/30",
  red: "bg-red-500/15 text-red-600 border-red-500/30",
  unknown: "bg-muted text-muted-foreground border-border",
};

const CATEGORY_LABELS: Record<string, string> = {
  short_term_motor: "Short-term · Motor",
  short_term_property: "Short-term · Property",
  life: "Life",
  investments: "Investments",
  cross_cutting: "Cross-cutting",
};

const HORIZONS = [3, 6, 12, 24];

function fmtNumber(n: number, decimals = 2): string {
  if (n == null || Number.isNaN(n)) return "—";
  if (Math.abs(n) >= 1000) {
    return n.toLocaleString(undefined, { maximumFractionDigits: 0 });
  }
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

function fmtDelta(n: number): string {
  if (Math.abs(n) < 0.01) return "0.00%";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}%`;
}

function deltaTone(n: number): string {
  if (Math.abs(n) < 0.05) return "text-muted-foreground";
  return n > 0 ? "text-red-500" : "text-emerald-500";
}

function shortLabel(name: string): string {
  return name
    .replace(/\(Caldara-Iacoviello\)/, "")
    .replace(/Global Reinsurance Pricing Index \(Guy Carpenter Rate-on-Line\)/, "Global Reins. Pricing")
    .replace(/Geopolitical Risk Index/, "GPR Index")
    .replace(/USD \/ ZAR Exchange Rate/, "USD/ZAR")
    .trim();
}

// ---------------------------------------------------------------------------
// Active-shocks chip
// ---------------------------------------------------------------------------

function ActiveShocksChip() {
  const { shocks, variables, clearShock, horizonMonths } = useMacroShockStore();
  const codes = Object.keys(shocks);
  if (codes.length === 0) return null;
  const byCode: Record<string, MacroVariable> = {};
  variables.forEach((v) => (byCode[v.code] = v));

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/[0.04] px-3 py-2 ring-1 ring-inset ring-primary/10">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
        Active shocks · {horizonMonths}M horizon
      </span>
      {codes.map((c) => {
        const dp = shocks[c];
        return (
          <span
            key={c}
            className="group inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2 py-0.5 text-xs shadow-[0_1px_2px_0_rgb(0_0_0/0.03)]"
          >
            <span className="font-medium text-foreground/80">
              {shortLabel(byCode[c]?.name ?? c)}
            </span>
            <span className={cn("font-semibold tabular-nums", deltaTone(dp))}>
              {fmtDelta(dp)}
            </span>
            <button
              onClick={() => clearShock(c)}
              className="rounded-full p-0.5 text-muted-foreground/70 transition-colors hover:bg-muted hover:text-foreground"
              aria-label={`remove ${c}`}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shock control panel (sticky)
// ---------------------------------------------------------------------------

function ShockControlPanel({ onSave }: { onSave: () => void }) {
  const {
    variables,
    scenarios,
    shocks,
    horizonMonths,
    running,
    setShock,
    clearShock,
    setHorizon,
    applyTemplate,
    runShock,
  } = useMacroShockStore();

  const shockable = variables.filter((v) => v.is_user_shockable);
  const hasShocks = Object.keys(shocks).length > 0;

  const resetAll = () => {
    Object.keys(shocks).forEach((c) => clearShock(c));
  };

  return (
    <Card className="space-y-5 sticky top-4" padding="md">
      {/* Header: title + horizon selector */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/10 ring-1 ring-primary/15">
            <Sliders className="h-3.5 w-3.5 text-primary" />
          </div>
          <h2 className="text-sm font-semibold text-foreground">Shock control</h2>
        </div>
        <div className="inline-flex rounded-md border border-border bg-background p-0.5">
          {HORIZONS.map((h) => (
            <button
              key={h}
              onClick={() => setHorizon(h)}
              className={cn(
                "rounded px-2 py-0.5 text-[11px] font-semibold tabular-nums transition-colors",
                horizonMonths === h
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {h === 3 ? "3M" : h === 6 ? "6M" : h === 12 ? "1Y" : "2Y"}
            </button>
          ))}
        </div>
      </div>

      {/* Curated template selector */}
      <div>
        <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Curated scenario
        </label>
        <select
          className="w-full cursor-pointer rounded-md border border-border bg-background px-2.5 py-2 text-sm text-foreground transition-colors hover:border-border focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/15"
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) {
              applyTemplate(e.target.value);
              e.currentTarget.value = "";
            }
          }}
        >
          <option value="">— Select a scenario —</option>
          {scenarios.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {/* Driver sliders */}
      <div className="space-y-3.5">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Drivers
        </p>
        {shockable.map((v) => {
          const value = shocks[v.code] ?? 0;
          const isShocked = v.code in shocks;
          return (
            <div key={v.code}>
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <span
                  className="truncate text-xs font-medium text-foreground"
                  title={v.name}
                >
                  {shortLabel(v.name)}
                </span>
                <span className="whitespace-nowrap text-[10px] tabular-nums text-muted-foreground">
                  {v.latest_value != null ? fmtNumber(v.latest_value) : "—"} {v.unit}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={-50}
                  max={100}
                  step={1}
                  value={value}
                  onChange={(e) => setShock(v.code, Number(e.target.value))}
                  className="flex-1 accent-primary"
                />
                <span
                  className={cn(
                    "min-w-[58px] text-right text-xs font-semibold tabular-nums transition-colors",
                    isShocked ? deltaTone(value) : "text-muted-foreground/50"
                  )}
                >
                  {isShocked ? fmtDelta(value) : "—"}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <p className="rounded-md bg-muted/50 px-2.5 py-2 text-[10px] leading-relaxed text-muted-foreground">
        Shocks decay <span className="font-semibold text-foreground/70">5%</span> per quarter to model mean-reversion of geopolitical premia.
      </p>

      {/* Actions */}
      <div className="space-y-2">
        <button
          onClick={runShock}
          disabled={running || !hasShocks}
          className={cn(
            "flex w-full items-center justify-center gap-2 rounded-md px-3 py-2.5 text-sm font-semibold transition-all duration-150",
            running || !hasShocks
              ? "cursor-not-allowed bg-muted text-muted-foreground"
              : "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 hover:shadow-md active:translate-y-px"
          )}
        >
          <Play className="h-4 w-4" />
          {running ? "Running…" : hasShocks ? "Run shock" : "Set a shock to run →"}
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={resetAll}
            disabled={!hasShocks}
            className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-card px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" /> Reset
          </button>
          <button
            onClick={onSave}
            disabled={!hasShocks}
            className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-card px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Save className="h-3 w-3" /> Save
          </button>
        </div>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Empty state — baseline KRI grid + template cards
// ---------------------------------------------------------------------------

function BaselineKRIPanel() {
  const micros = useMacroShockStore((s) => s.micros);
  const grouped: Record<string, InsuranceMicroVariable[]> = {};
  micros.forEach((m) => {
    const cat = m.category ?? "other";
    grouped[cat] = grouped[cat] ?? [];
    grouped[cat].push(m);
  });

  const tally = { green: 0, amber: 0, red: 0, unknown: 0 } as Record<string, number>;
  micros.forEach((m) => {
    const k = m.kri_status_now ?? "unknown";
    tally[k] = (tally[k] ?? 0) + 1;
  });

  return (
    <Card padding="md">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-muted-foreground" />
            Current KRI baseline
          </span>
        }
        subtitle="Pre-shock. Reflects latest observed values from seeded baselines."
        action={
          <div className="flex items-center gap-1.5 text-[11px]">
            <KRITallyPill tone="emerald" count={tally.green ?? 0} label="green" />
            <KRITallyPill tone="amber" count={tally.amber ?? 0} label="amber" />
            <KRITallyPill tone="red" count={tally.red ?? 0} label="red" />
          </div>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries(grouped).map(([category, rows]) => (
          <div key={category}>
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {CATEGORY_LABELS[category] ?? category}
            </div>
            <ul className="space-y-1">
              {rows.map((m) => (
                <li
                  key={m.slug}
                  className="group flex items-center justify-between gap-2 rounded-lg border border-border bg-background/60 px-2.5 py-1.5 transition-colors hover:bg-accent/40"
                >
                  <span className="min-w-0 truncate text-xs text-foreground/80" title={m.name}>
                    {m.name}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="tabular-nums text-xs font-semibold text-foreground">
                      {m.baseline_value != null ? fmtNumber(m.baseline_value) : "—"}
                    </span>
                    <KRIDot status={m.kri_status_now ?? "unknown"} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Card>
  );
}

function KRITallyPill({
  tone,
  count,
  label,
}: {
  tone: "emerald" | "amber" | "red";
  count: number;
  label: string;
}) {
  const styles = {
    emerald: "bg-emerald-500/10 text-emerald-600 ring-emerald-500/20 dark:text-emerald-400",
    amber: "bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-400",
    red: "bg-red-500/10 text-red-600 ring-red-500/20 dark:text-red-400",
  }[tone];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ring-1 ring-inset tabular-nums", styles)}>
      <span className="font-semibold">{count}</span>
      <span className="opacity-80">{label}</span>
    </span>
  );
}

const KRI_DOT_STYLES: Record<string, string> = {
  green:   "bg-emerald-500 ring-emerald-500/30",
  amber:   "bg-amber-500 ring-amber-500/30",
  red:     "bg-red-500 ring-red-500/30",
  unknown: "bg-muted-foreground/40 ring-border",
};

function KRIDot({ status }: { status: string }) {
  return (
    <span
      title={status}
      aria-label={`KRI status: ${status}`}
      className={cn("inline-block h-2 w-2 rounded-full ring-2 ring-offset-0", KRI_DOT_STYLES[status] ?? KRI_DOT_STYLES.unknown)}
    />
  );
}

function TemplateQuickPick() {
  const { scenarios, applyTemplate } = useMacroShockStore();
  return (
    <Card padding="md">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-muted-foreground" />
            Curated scenario templates
          </span>
        }
        subtitle="Pre-built stress tests sourced from internal risk research."
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {scenarios.map((s) => (
          <button
            key={s.id}
            onClick={() => applyTemplate(s.id)}
            className="group relative overflow-hidden rounded-xl border border-border bg-card p-3.5 text-left transition-all duration-150 hover:-translate-y-[1px] hover:border-primary/30 hover:shadow-[0_4px_14px_-6px_rgb(0_0_0/0.08)]"
          >
            {/* Subtle left accent on hover */}
            <span
              aria-hidden
              className="absolute inset-y-0 left-0 w-[2px] bg-primary/0 transition-colors duration-200 group-hover:bg-primary/50"
            />
            <div className="text-sm font-semibold text-foreground">{s.name}</div>
            {s.description && (
              <div className="mt-1 text-xs leading-relaxed text-muted-foreground line-clamp-2">
                {s.description}
              </div>
            )}
            <div className="mt-2.5 flex flex-wrap gap-1">
              {Object.entries(s.shocks_json).map(([code, spec]) => {
                const dp = spec.delta_pct;
                return (
                  <span
                    key={code}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-1.5 py-0.5 text-[10px] tabular-nums"
                  >
                    <span className="text-foreground/70">{code}</span>
                    <span
                      className={cn(
                        "font-semibold",
                        dp != null ? deltaTone(dp) : "text-muted-foreground"
                      )}
                    >
                      {dp != null ? fmtDelta(dp) : "abs"}
                    </span>
                  </span>
                );
              })}
            </div>
          </button>
        ))}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Result panels (post-shock)
// ---------------------------------------------------------------------------

function HeadlineCards() {
  const result = useMacroShockStore((s) => s.result);
  if (!result) return null;
  const headlines = result.summary_json.headlines;
  const breachCount = result.summary_json.breach_count;
  const headlineKeys = Object.keys(headlines);

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Card padding="md">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          KRI breaches · T+{result.horizon_months}M
        </div>
        <div className="mt-2 flex items-baseline gap-3">
          <span className="text-3xl font-semibold tabular-nums tracking-tight text-red-500">
            {breachCount.red ?? 0}
          </span>
          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] font-medium tabular-nums text-amber-600 dark:text-amber-400">
              {breachCount.amber ?? 0} amber
            </span>
            <span className="text-[11px] font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
              {breachCount.green ?? 0} green
            </span>
          </div>
        </div>
      </Card>
      {headlineKeys.slice(0, 3).map((slug) => {
        const row = headlines[slug];
        return (
          <Card key={slug} padding="md">
            <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {slug.replace(/_/g, " ")}
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-semibold tabular-nums tracking-tight text-foreground">
                {fmtNumber(row.v)}
              </span>
              <span className={cn("text-xs font-semibold tabular-nums", deltaTone(row.delta_pct))}>
                {fmtDelta(row.delta_pct)}
              </span>
              <span className="ml-auto">
                <KRIDot status={row.kri_status ?? "unknown"} />
              </span>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function MultiPeriodGrid() {
  const result = useMacroShockStore((s) => s.result);
  const micros = useMacroShockStore((s) => s.micros);
  const slugMeta = useMemo(() => {
    const m: Record<string, InsuranceMicroVariable> = {};
    micros.forEach((mi) => (m[mi.slug] = mi));
    return m;
  }, [micros]);
  if (!result) return null;

  const grouped: Record<string, [string, PeriodPoint[]][]> = {};
  Object.entries(result.micro_results_json).forEach(([slug, rows]) => {
    const cat = rows[0]?.category ?? "uncategorised";
    grouped[cat] = grouped[cat] ?? [];
    grouped[cat].push([slug, rows]);
  });

  const periods =
    result.macro_results_json[Object.keys(result.macro_results_json)[0]]?.map((r) => r.t) ?? [];

  return (
    <Card padding="md">
      <CardHeader>Insurance micro-variables — projected through horizon</CardHeader>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th className="py-2 pr-4 text-left font-medium">Variable</th>
              <th className="py-2 pr-2 text-right font-medium">Baseline</th>
              {periods.map((t) => (
                <th key={t} className="py-2 px-2 text-right font-medium">
                  T+{t}M
                </th>
              ))}
              <th className="py-2 pl-2 text-center font-medium">KRI @ horizon</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(grouped).flatMap(([category, rows]) => [
              <tr key={`cat-${category}`} className="bg-muted/30">
                <td
                  colSpan={periods.length + 3}
                  className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  {CATEGORY_LABELS[category] ?? category.replace(/_/g, " ")}
                </td>
              </tr>,
              ...rows.map(([slug, points]) => {
                const last = points[points.length - 1];
                const meta = slugMeta[slug];
                return (
                  <tr key={slug} className="border-b border-border/40">
                    <td className="py-1.5 pr-4 max-w-[280px]">
                      <div className="font-medium truncate" title={meta?.name ?? slug}>
                        {meta?.name ?? slug}
                      </div>
                      {meta?.source_doc && (
                        <a
                          href={meta.source_url ?? "#"}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground truncate"
                          title={meta.source_doc}
                        >
                          <Database className="h-2.5 w-2.5 flex-shrink-0" />
                          <span className="truncate">{meta.source_doc}</span>
                          {meta.source_url && (
                            <ExternalLink className="h-2.5 w-2.5 flex-shrink-0" />
                          )}
                        </a>
                      )}
                    </td>
                    <td className="py-1.5 pr-2 text-right tabular-nums text-muted-foreground">
                      {fmtNumber(points[0].baseline)}
                    </td>
                    {points.map((p) => {
                      const hasBand =
                        p.v_lo != null &&
                        p.v_hi != null &&
                        Math.abs((p.v_hi ?? 0) - (p.v_lo ?? 0)) > 0.001;
                      return (
                        <td key={p.t} className="px-2 py-1.5 text-right">
                          <div className="tabular-nums">{fmtNumber(p.v)}</div>
                          <div className={cn("text-[10px] tabular-nums", deltaTone(p.delta_pct))}>
                            {fmtDelta(p.delta_pct)}
                          </div>
                          {hasBand && (
                            <div
                              className="text-[9px] tabular-nums text-muted-foreground"
                              title="±1σ band from elasticity uncertainty"
                            >
                              [{fmtNumber(p.v_lo!)}–{fmtNumber(p.v_hi!)}]
                            </div>
                          )}
                        </td>
                      );
                    })}
                    <td className="py-1.5 pl-2 text-center">
                      <span
                        className={cn(
                          "inline-block rounded border px-2 py-0.5 text-[10px] font-semibold uppercase",
                          KRI_COLOURS[last.kri_status ?? "unknown"]
                        )}
                      >
                        {last.kri_status ?? "—"}
                      </span>
                    </td>
                  </tr>
                );
              }),
            ])}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function MacroCascadeTable() {
  const result = useMacroShockStore((s) => s.result);
  const variables = useMacroShockStore((s) => s.variables);
  if (!result) return null;
  const byCode: Record<string, MacroVariable> = {};
  variables.forEach((v) => (byCode[v.code] = v));
  const periods =
    result.macro_results_json[Object.keys(result.macro_results_json)[0]]?.map((r) => r.t) ?? [];

  const orderedCodes = Object.keys(result.macro_results_json).sort((a, b) => {
    const ta = byCode[a]?.tier ?? 99;
    const tb = byCode[b]?.tier ?? 99;
    return ta - tb || a.localeCompare(b);
  });

  return (
    <Card padding="md">
      <CardHeader>Macro cascade — Tier 1 (exogenous) → Tier 2 (SA macro)</CardHeader>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th className="py-2 pr-4 text-left font-medium">Variable</th>
              <th className="py-2 pr-2 text-right font-medium">Baseline</th>
              {periods.map((t) => (
                <th key={t} className="py-2 px-2 text-right font-medium">
                  T+{t}M
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {orderedCodes.map((code) => {
              const points = result.macro_results_json[code];
              const meta = byCode[code];
              return (
                <tr key={code} className="border-b border-border/40">
                  <td className="py-1.5 pr-4">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-muted px-1 py-0.5 text-[10px] font-semibold tabular-nums">
                        T{meta?.tier ?? "?"}
                      </span>
                      <span className="font-medium truncate max-w-[260px]" title={meta?.name}>
                        {shortLabel(meta?.name ?? code)}
                      </span>
                      <span className="text-[11px] text-muted-foreground">{meta?.unit}</span>
                    </div>
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums text-muted-foreground">
                    {fmtNumber(points[0].baseline)}
                  </td>
                  {points.map((p) => (
                    <td key={p.t} className="px-2 py-1.5 text-right">
                      <div className="tabular-nums">{fmtNumber(p.v)}</div>
                      <div className={cn("text-[10px] tabular-nums", deltaTone(p.delta_pct))}>
                        {fmtDelta(p.delta_pct)}
                      </div>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function HistoricalTrendPanel() {
  const { variables, series, fetchSeries } = useMacroShockStore();
  const [code, setCode] = useState<string>("usd_zar");

  useEffect(() => {
    fetchSeries(code);
  }, [code, fetchSeries]);

  const meta = variables.find((v) => v.code === code);
  const data = series.map((p) => ({ date: p.date, value: p.value }));

  return (
    <Card padding="md">
      <div className="mb-3 flex items-center justify-between">
        <CardHeader className="mb-0 flex items-center gap-2">
          <TrendingUp className="h-4 w-4" /> Historical trend (real, sourced)
        </CardHeader>
        <select
          className="rounded-md border border-border bg-background px-2 py-1 text-xs"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        >
          {variables.map((v) => (
            <option key={v.code} value={v.code}>
              {v.name}
            </option>
          ))}
        </select>
      </div>
      <div className="text-[11px] text-muted-foreground mb-2">{meta?.description}</div>
      <div className="h-64 w-full">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
            <XAxis
              dataKey="date"
              tick={{ fontSize: 10 }}
              tickFormatter={(d) => d.slice(0, 7)}
              minTickGap={40}
            />
            <YAxis tick={{ fontSize: 10 }} domain={["auto", "auto"]} />
            <Tooltip contentStyle={{ fontSize: 12 }} formatter={(v: any) => fmtNumber(Number(v), 4)} />
            <Line type="monotone" dataKey="value" stroke="hsl(var(--primary))" dot={false} strokeWidth={1.5} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 text-[10px] text-muted-foreground">
        {data.length} observations · latest: {data[data.length - 1]?.date} ={" "}
        {data[data.length - 1] ? fmtNumber(data[data.length - 1].value, 4) : "—"} {meta?.unit}
      </div>
    </Card>
  );
}

function ElasticityPanel() {
  const links = useMacroShockStore((s) => s.links);
  const [open, setOpen] = useState(false);
  return (
    <Card padding="md">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between text-left"
      >
        <CardHeader className="mb-0">
          Methodology — elasticity matrix (curated vs OLS-fitted)
        </CardHeader>
        {open ? (
          <ChevronUp className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        )}
      </button>
      {open && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-2 pr-3 text-left font-medium">Driver → Target</th>
                <th className="py-2 px-2 text-right font-medium">Curated</th>
                <th className="py-2 px-2 text-right font-medium">Fitted</th>
                <th className="py-2 px-2 text-right font-medium">R²</th>
                <th className="py-2 px-2 text-right font-medium">n</th>
                <th className="py-2 px-2 text-right font-medium">Lag (M)</th>
                <th className="py-2 pl-2 text-left font-medium">Rationale</th>
              </tr>
            </thead>
            <tbody>
              {links.map((l, i) => (
                <tr key={i} className="border-b border-border/40">
                  <td className="py-1.5 pr-3 text-xs">
                    <span className="font-medium">{l.driver_code}</span>
                    <span className="mx-1 text-muted-foreground">→</span>
                    <span>{l.target_code}</span>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {l.elasticity_curated.toFixed(2)}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-muted-foreground">
                    {l.elasticity_fitted != null ? l.elasticity_fitted.toFixed(2) : "—"}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-muted-foreground">
                    {l.fit_r2 != null ? l.fit_r2.toFixed(2) : "—"}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-muted-foreground">
                    {l.fit_sample_n ?? "—"}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{l.lag_months}</td>
                  <td className="py-1.5 pl-2 max-w-md text-[11px] text-muted-foreground">
                    {l.rationale.split("\n")[0]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Phase 2 — LLM Narrative panel
// ---------------------------------------------------------------------------

function NarrativePanel() {
  const result = useMacroShockStore((s) => s.result);
  if (!result?.narrative) return null;
  let parsed: NarrativeBlock | null = null;
  try {
    parsed = JSON.parse(result.narrative);
  } catch {
    return null;
  }
  if (!parsed) return null;

  return (
    <Card padding="md" className="border-l-4 border-l-primary">
      <CardHeader className="flex items-center gap-2">
        <MessageSquare className="h-4 w-4" /> CRO narrative — generated from this run
      </CardHeader>
      <div className="space-y-3 text-sm">
        <p className="text-base font-semibold leading-snug">{parsed.headline}</p>
        {parsed.drivers?.length > 0 && (
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Dominant transmission channels
            </div>
            <ul className="ml-4 list-disc space-y-1 text-sm marker:text-primary">
              {parsed.drivers.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          </div>
        )}
        {parsed.watch?.length > 0 && (
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Watch & monitor
            </div>
            <ul className="ml-4 list-disc space-y-1 text-sm marker:text-amber-500">
              {parsed.watch.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          </div>
        )}
        {parsed.caveats && (
          <div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            <span className="font-semibold">Caveat: </span>
            {parsed.caveats}
          </div>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Phase 2 — Custom 3-column cascade flow (replaces recharts Sankey)
// ---------------------------------------------------------------------------

interface FlowNode {
  key: string;        // unique within the column
  name: string;       // display label
  delta_pct: number | null;
  kri_status: string | null;
  group?: string;     // sub-grouping (insurance category)
}

interface FlowEdge {
  sourceKey: string;
  targetKey: string;
  magnitude: number;  // |contribution|
  elasticity: number;
  lag_months: number;
  rationale?: string | null;
  signPositive: boolean; // direction of source delta — used for colour
}

const MICRO_NAME_MAP: Record<string, string> = {
  motor_combined_ratio: "Motor Combined Ratio",
  motor_claims_severity: "Motor Claims Severity",
  motor_claims_frequency: "Motor Claims Frequency",
  vehicle_theft_loss_ratio: "Vehicle Theft Loss Ratio",
  property_repair_cost_index: "Property Repair Cost",
  reinsurance_cost_passthrough: "Reinsurance Cost",
  property_combined_ratio: "Property Combined Ratio",
  life_solvency_capital_ratio: "Life SCR",
  life_liability_value: "Life Liability (BEL)",
  life_asset_value: "Life Asset MtM",
  life_lapse_rate: "Life Lapse Rate",
  investment_portfolio_yield: "Investment Yield",
  operating_expense_ratio: "OPEX Ratio",
};

const MACRO_NAME_MAP: Record<string, string> = {
  brent_crude: "Brent Crude",
  usd_zar: "USD/ZAR",
  gpr_index: "GPR Index",
  global_reins_index: "Reinsurance Pricing",
  sa_cpi_yoy: "SA CPI YoY",
  sa_repo_rate: "SARB Repo",
  sa_10y_bond_yield: "SA 10Y Yield",
  jse_allshare: "JSE All-Share",
  jse_insurance: "JSE Insurance",
  sa_unemployment: "SA Unemployment",
  sa_fuel_pump_price: "Fuel Pump Price",
};

const CATEGORY_ORDER = [
  "short_term_motor",
  "short_term_property",
  "life",
  "investments",
  "cross_cutting",
];

// Each macro is permanently assigned to one of 4 themed columns.
// This respects the actual causal hierarchy:
//   col 0 = Trigger / apex shock (GPR is the parent of Brent + ZAR + Reins)
//   col 1 = Global Markets
//   col 2 = SA Macro (real economy + financial)
//   col 3 = ABSA Insurance KRIs (grouped by business line within the column)
const MACRO_COLUMN_INDEX: Record<string, number> = {
  gpr_index: 0,
  brent_crude: 1,
  usd_zar: 1,
  global_reins_index: 1,
  sa_fuel_pump_price: 2,
  sa_cpi_yoy: 2,
  sa_unemployment: 2,
  sa_repo_rate: 2,
  sa_10y_bond_yield: 2,
  jse_allshare: 2,
  jse_insurance: 2,
};

const COLUMN_META = [
  { title: "Trigger", hint: "Apex shock" },
  { title: "Global Markets", hint: "Worldwide transmission" },
  { title: "SA Macro", hint: "Real economy + financial" },
  { title: "ABSA Insurance KRIs", hint: "Downstream impact" },
];

// ---------------------------------------------------------------------------
// Phase 2 v3 — Impact Analysis (the "what broke and why" view)
// ---------------------------------------------------------------------------

const KRI_ORDER: Record<string, number> = { red: 0, amber: 1, green: 2, unknown: 3 };

function ImpactAnalysisView() {
  const result = useMacroShockStore((s) => s.result);
  const variables = useMacroShockStore((s) => s.variables);
  const micros = useMacroShockStore((s) => s.micros);
  const [openSlug, setOpenSlug] = useState<string | null>(null);

  const microMeta = useMemo(() => {
    const m: Record<string, InsuranceMicroVariable> = {};
    micros.forEach((mi) => (m[mi.slug] = mi));
    return m;
  }, [micros]);

  const macroMeta = useMemo(() => {
    const m: Record<string, MacroVariable> = {};
    variables.forEach((v) => (m[v.code] = v));
    return m;
  }, [variables]);

  if (!result) return null;

  // Build the breached/affected list, sorted red→amber→green by abs(delta)
  const rows = Object.entries(result.micro_results_json)
    .map(([slug, points]) => {
      const last = points[points.length - 1];
      return { slug, last, meta: microMeta[slug] };
    })
    .sort((a, b) => {
      const ra = KRI_ORDER[a.last.kri_status ?? "unknown"];
      const rb = KRI_ORDER[b.last.kri_status ?? "unknown"];
      if (ra !== rb) return ra - rb;
      return Math.abs(b.last.delta_pct) - Math.abs(a.last.delta_pct);
    });

  // Auto-open the worst KRI on first render after a run
  useEffect(() => {
    if (rows.length > 0 && openSlug === null) {
      const firstWorst = rows.find(
        (r) => r.last.kri_status === "red" || r.last.kri_status === "amber"
      );
      if (firstWorst) setOpenSlug(firstWorst.slug);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result?.id]);

  const breachedCount = rows.filter(
    (r) => r.last.kri_status === "red" || r.last.kri_status === "amber"
  ).length;

  return (
    <div className="space-y-2">
      <div className="text-[11px] text-muted-foreground">
        {breachedCount} affected KRI{breachedCount === 1 ? "" : "s"} — click any to trace its
        cause back to the shocks.
      </div>
      <div className="space-y-1.5">
        {rows.map((r) => (
          <ImpactRow
            key={r.slug}
            slug={r.slug}
            last={r.last}
            meta={r.meta}
            open={openSlug === r.slug}
            onToggle={() => setOpenSlug(openSlug === r.slug ? null : r.slug)}
            macroMeta={macroMeta}
            microMeta={microMeta}
          />
        ))}
      </div>
    </div>
  );
}

function ImpactRow({
  slug,
  last,
  meta,
  open,
  onToggle,
  macroMeta,
  microMeta,
}: {
  slug: string;
  last: PeriodPoint;
  meta?: InsuranceMicroVariable;
  open: boolean;
  onToggle: () => void;
  macroMeta: Record<string, MacroVariable>;
  microMeta: Record<string, InsuranceMicroVariable>;
}) {
  const kri = last.kri_status ?? "unknown";
  const accent =
    kri === "red"
      ? "border-l-red-500"
      : kri === "amber"
      ? "border-l-amber-500"
      : kri === "green"
      ? "border-l-emerald-500"
      : "border-l-muted-foreground/30";

  return (
    <div className={cn("rounded-md border border-l-4 bg-card", accent)}>
      <button
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted/30"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase",
                KRI_COLOURS[kri]
              )}
            >
              {kri}
            </span>
            <span className="truncate text-sm font-medium">{meta?.name ?? slug}</span>
            {meta?.category && (
              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                {CATEGORY_LABELS[meta.category] ?? meta.category}
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-baseline gap-2 text-xs">
          <span className="tabular-nums text-muted-foreground">
            {fmtNumber(last.baseline)} →
          </span>
          <span className="text-base font-bold tabular-nums">{fmtNumber(last.v)}</span>
          <span className={cn("font-semibold tabular-nums", deltaTone(last.delta_pct))}>
            {fmtDelta(last.delta_pct)}
          </span>
          {open ? (
            <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          )}
        </div>
      </button>
      {open && (
        <div className="border-t border-border bg-muted/20 px-3 py-3">
          <TraceMiniGraph
            target={slug}
            macroMeta={macroMeta}
            microMeta={microMeta}
          />
        </div>
      )}
    </div>
  );
}

interface TraceLayer {
  level: number;
  nodes: Array<{
    key: string;
    label: string;
    delta_pct: number | null;
    kri_status: string | null;
    isMacro: boolean;
  }>;
}

function TraceMiniGraph({
  target,
  macroMeta,
  microMeta,
}: {
  target: string;
  macroMeta: Record<string, MacroVariable>;
  microMeta: Record<string, InsuranceMicroVariable>;
}) {
  const fetchTrace = useMacroShockStore((s) => s.fetchTrace);
  const [trace, setTrace] = useState<SankeyData | null>(null);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [edgePaths, setEdgePaths] = useState<
    Array<{ d: string; width: number; color: string; label: string; midX: number; midY: number }>
  >([]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchTrace(target).then((data) => {
      if (!cancelled) {
        setTrace(data);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [target, fetchTrace]);

  // Compute layered layout from the trace subgraph
  const layers: TraceLayer[] = useMemo(() => {
    if (!trace) return [];
    const targetIdx = trace.nodes.findIndex((n) => n.name === target);
    if (targetIdx < 0) return [];

    // BFS backwards to assign levels (target = max level)
    const incomingByIdx = new Map<number, number[]>();
    trace.links.forEach((l) => {
      const arr = incomingByIdx.get(l.target) ?? [];
      arr.push(l.source);
      incomingByIdx.set(l.target, arr);
    });

    const level = new Map<number, number>();
    level.set(targetIdx, 0);
    const queue = [targetIdx];
    while (queue.length) {
      const cur = queue.shift()!;
      const curLvl = level.get(cur)!;
      (incomingByIdx.get(cur) ?? []).forEach((parent) => {
        const newLvl = curLvl + 1;
        if (!level.has(parent) || level.get(parent)! < newLvl) {
          level.set(parent, newLvl);
          queue.push(parent);
        }
      });
    }

    // Group by level (target is rightmost = level 0; roots are leftmost = max level)
    const maxLvl = Math.max(...Array.from(level.values()));
    const out: TraceLayer[] = [];
    for (let l = maxLvl; l >= 0; l--) {
      const nodesAtLevel = Array.from(level.entries())
        .filter(([_, v]) => v === l)
        .map(([idx]) => {
          const n = trace.nodes[idx];
          const isMacro = n.tier !== 3;
          const label = isMacro
            ? MACRO_NAME_MAP[n.name] ?? n.name
            : MICRO_NAME_MAP[n.name] ?? n.name;
          return {
            key: n.name,
            label,
            delta_pct: n.delta_pct,
            kri_status: n.kri_status,
            isMacro,
          };
        })
        .sort((a, b) => Math.abs(b.delta_pct ?? 0) - Math.abs(a.delta_pct ?? 0));
      if (nodesAtLevel.length > 0) out.push({ level: maxLvl - l, nodes: nodesAtLevel });
    }
    return out;
  }, [trace, target]);

  useLayoutEffect(() => {
    if (!trace || layers.length === 0) return;
    const container = containerRef.current;
    if (!container) return;

    const compute = () => {
      const containerBox = container.getBoundingClientRect();
      const paths: typeof edgePaths = [];
      trace.links.forEach((l) => {
        const sName = trace.nodes[l.source]?.name;
        const tName = trace.nodes[l.target]?.name;
        if (!sName || !tName) return;
        const sEl = cardRefs.current.get(sName);
        const tEl = cardRefs.current.get(tName);
        if (!sEl || !tEl) return;
        const sb = sEl.getBoundingClientRect();
        const tb = tEl.getBoundingClientRect();
        const x1 = sb.right - containerBox.left;
        const y1 = sb.top + sb.height / 2 - containerBox.top;
        const x2 = tb.left - containerBox.left;
        const y2 = tb.top + tb.height / 2 - containerBox.top;
        const cx = (x1 + x2) / 2;
        const d = `M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2},${y2}`;
        const width = 1.5 + Math.min(l.value / 5, 6);
        // determine sign: source delta * elasticity
        const srcDelta = trace.nodes[l.source]?.delta_pct ?? 0;
        const positive = srcDelta * l.elasticity > 0;
        paths.push({
          d,
          width,
          color: positive ? "#ef4444" : "#10b981",
          label: `×${l.elasticity}${l.lag_months > 0 ? ` lag ${l.lag_months}M` : ""}`,
          midX: cx,
          midY: (y1 + y2) / 2,
        });
      });
      setEdgePaths(paths);
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(container);
    return () => ro.disconnect();
  }, [trace, layers]);

  if (loading) {
    return <div className="text-xs text-muted-foreground">Loading trace…</div>;
  }
  if (!trace || layers.length === 0) {
    return (
      <div className="text-xs text-muted-foreground">
        No upstream cause traced (no shock material enough to flow to this KRI).
      </div>
    );
  }

  const targetMeta = microMeta[target];

  // Compute top-2 direct contributors for the summary line
  const targetIdx = trace.nodes.findIndex((n) => n.name === target);
  const directContribs = trace.links
    .filter((l) => l.target === targetIdx)
    .map((l) => ({
      sourceName: trace.nodes[l.source].name,
      contribution: l.value,
      elasticity: l.elasticity,
    }))
    .sort((a, b) => b.contribution - a.contribution);
  const totalContrib = directContribs.reduce((sum, c) => sum + c.contribution, 0);

  return (
    <div ref={containerRef} className="relative">
      {/* SVG overlay for arrows */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full" style={{ zIndex: 0 }}>
        <defs>
          <marker
            id={`arrow-red-${target}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M0,0 L10,5 L0,10 z" fill="#ef4444" />
          </marker>
          <marker
            id={`arrow-green-${target}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M0,0 L10,5 L0,10 z" fill="#10b981" />
          </marker>
        </defs>
        {edgePaths.map((p, i) => (
          <g key={i}>
            <path
              d={p.d}
              stroke={p.color}
              strokeWidth={p.width}
              strokeOpacity={0.85}
              fill="none"
              markerEnd={`url(#${
                p.color === "#ef4444" ? `arrow-red-${target}` : `arrow-green-${target}`
              })`}
            />
            <rect
              x={p.midX - 32}
              y={p.midY - 9}
              width={64}
              height={14}
              rx={3}
              fill="hsl(var(--card))"
              fillOpacity={0.95}
              stroke="hsl(var(--border))"
              strokeWidth={0.5}
            />
            <text
              x={p.midX}
              y={p.midY + 1}
              fontSize={9}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="hsl(var(--muted-foreground))"
            >
              {p.label}
            </text>
          </g>
        ))}
      </svg>

      <div
        className="relative z-10 grid gap-x-6 gap-y-2"
        style={{ gridTemplateColumns: `repeat(${layers.length}, minmax(0, 1fr))` }}
      >
        {layers.map((layer, li) => (
          <div key={li}>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {li === 0
                ? "Root cause"
                : li === layers.length - 1
                ? "Outcome"
                : `Step ${li}`}
            </div>
            <div className="space-y-1.5">
              {layer.nodes.map((n) => (
                <div
                  key={n.key}
                  ref={(el) => {
                    if (el) cardRefs.current.set(n.key, el);
                    else cardRefs.current.delete(n.key);
                  }}
                  className={cn(
                    "rounded border bg-background px-2 py-1 text-xs",
                    n.kri_status === "red" && "border-red-500/40 bg-red-500/5",
                    n.kri_status === "amber" && "border-amber-500/40 bg-amber-500/5",
                    n.kri_status === "green" && "border-emerald-500/40 bg-emerald-500/5",
                    !n.kri_status && "border-border"
                  )}
                >
                  <div className="truncate font-medium" title={n.label}>
                    {n.label}
                  </div>
                  {n.delta_pct != null && (
                    <div
                      className={cn(
                        "text-[11px] font-semibold tabular-nums",
                        deltaTone(n.delta_pct)
                      )}
                    >
                      {fmtDelta(n.delta_pct)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Summary line */}
      {directContribs.length > 0 && totalContrib > 0 && (
        <div className="mt-3 rounded-md border border-border bg-card px-3 py-2 text-[11px]">
          <span className="font-semibold">Top driver: </span>
          {directContribs.slice(0, 2).map((c, i) => {
            const pct = ((c.contribution / totalContrib) * 100).toFixed(0);
            const name =
              MACRO_NAME_MAP[c.sourceName] ??
              MICRO_NAME_MAP[c.sourceName] ??
              c.sourceName;
            return (
              <span key={i}>
                <span className="font-medium">{name}</span>{" "}
                <span className="text-muted-foreground">
                  ({c.contribution.toFixed(2)}pp · {pct}%)
                </span>
                {i < Math.min(directContribs.length, 2) - 1 ? ", then " : "."}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Wrapper that toggles between Impact Analysis and Cascade Flow
// ---------------------------------------------------------------------------

function CascadeViewPanel() {
  const [mode, setMode] = useState<"impact" | "flow">("impact");
  const result = useMacroShockStore((s) => s.result);
  if (!result) return null;

  return (
    <Card padding="md">
      <div className="mb-3 flex items-center justify-between">
        <CardHeader className="mb-0 flex items-center gap-2">
          {mode === "impact" ? (
            <>
              <Target className="h-4 w-4" /> Impact analysis — what broke and why
            </>
          ) : (
            <>
              <Network className="h-4 w-4" /> Cascade flow — full causal graph
            </>
          )}
        </CardHeader>
        <div className="flex rounded-md border border-border overflow-hidden">
          <button
            onClick={() => setMode("impact")}
            className={cn(
              "flex items-center gap-1 px-2.5 py-1 text-xs font-medium",
              mode === "impact"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Target className="h-3 w-3" /> Impact
          </button>
          <button
            onClick={() => setMode("flow")}
            className={cn(
              "flex items-center gap-1 px-2.5 py-1 text-xs font-medium",
              mode === "flow"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <GitBranch className="h-3 w-3" /> Flow graph
          </button>
        </div>
      </div>
      {mode === "impact" ? <ImpactAnalysisView /> : <CascadeFlowChartBody />}
    </Card>
  );
}

function CascadeFlowChartBody() {
  const sankey = useMacroShockStore((s) => s.sankey);
  const micros = useMacroShockStore((s) => s.micros);
  const containerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [edgePaths, setEdgePaths] = useState<
    Array<{ d: string; width: number; opacity: number; positive: boolean; edge: FlowEdge }>
  >([]);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [hoverEdge, setHoverEdge] = useState<FlowEdge | null>(null);

  const { columns, edges, maxMagnitude, descendantsByKey } = useMemo(() => {
    if (!sankey) {
      return {
        columns: [[], [], [], []] as FlowNode[][],
        edges: [] as FlowEdge[],
        maxMagnitude: 0,
        descendantsByKey: new Map<string, Set<string>>(),
      };
    }

    const microCatBySlug = new Map<string, string>();
    micros.forEach((m) => microCatBySlug.set(m.slug, m.category ?? "cross_cutting"));

    // Bucket every node into one of 4 themed columns
    const cols: FlowNode[][] = [[], [], [], []];
    sankey.nodes.forEach((n) => {
      const node: FlowNode = {
        key: n.name,
        name: n.tier === 3 ? MICRO_NAME_MAP[n.name] ?? n.name : MACRO_NAME_MAP[n.name] ?? n.name,
        delta_pct: n.delta_pct,
        kri_status: n.kri_status,
      };
      if (n.tier === 3) {
        node.group = microCatBySlug.get(n.name) ?? "cross_cutting";
        cols[3].push(node);
      } else {
        const idx = MACRO_COLUMN_INDEX[n.name] ?? 1;
        cols[idx].push(node);
      }
    });

    const sortByMag = (a: FlowNode, b: FlowNode) =>
      Math.abs(b.delta_pct ?? 0) - Math.abs(a.delta_pct ?? 0);
    cols.forEach((c) => c.sort(sortByMag));

    // Build edges (key-based)
    const flowEdges: FlowEdge[] = sankey.links.map((l) => {
      const src = sankey.nodes[l.source];
      const tgt = sankey.nodes[l.target];
      const driverDelta = src?.delta_pct ?? 0;
      const sign = driverDelta * l.elasticity > 0;
      return {
        sourceKey: src.name,
        targetKey: tgt.name,
        magnitude: l.value,
        elasticity: l.elasticity,
        lag_months: l.lag_months,
        rationale: l.rationale,
        signPositive: sign,
      };
    });
    const maxMag = Math.max(0.01, ...flowEdges.map((e) => e.magnitude));

    // Forward adjacency for BFS-descendants on click
    const adj = new Map<string, string[]>();
    flowEdges.forEach((e) => {
      const arr = adj.get(e.sourceKey) ?? [];
      arr.push(e.targetKey);
      adj.set(e.sourceKey, arr);
    });

    const descendants = new Map<string, Set<string>>();
    sankey.nodes.forEach((n) => {
      const visited = new Set<string>([n.name]);
      const queue = [n.name];
      while (queue.length) {
        const k = queue.shift()!;
        (adj.get(k) ?? []).forEach((child) => {
          if (!visited.has(child)) {
            visited.add(child);
            queue.push(child);
          }
        });
      }
      descendants.set(n.name, visited);
    });

    return { columns: cols, edges: flowEdges, maxMagnitude: maxMag, descendantsByKey: descendants };
  }, [sankey, micros]);

  // Recompute SVG paths after layout
  useLayoutEffect(() => {
    if (!sankey) return;
    const container = containerRef.current;
    if (!container) return;

    const compute = () => {
      const containerBox = container.getBoundingClientRect();
      const paths: typeof edgePaths = [];

      edges.forEach((edge) => {
        const sourceEl = cardRefs.current.get(edge.sourceKey);
        const targetEl = cardRefs.current.get(edge.targetKey);
        if (!sourceEl || !targetEl) return;
        const sb = sourceEl.getBoundingClientRect();
        const tb = targetEl.getBoundingClientRect();
        const x1 = sb.right - containerBox.left;
        const y1 = sb.top + sb.height / 2 - containerBox.top;
        const x2 = tb.left - containerBox.left;
        const y2 = tb.top + tb.height / 2 - containerBox.top;
        const cx = (x1 + x2) / 2;
        const d = `M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2},${y2}`;
        const width = 1 + (edge.magnitude / maxMagnitude) * 8;
        const opacity = 0.25 + (edge.magnitude / maxMagnitude) * 0.55;
        paths.push({ d, width, opacity, positive: edge.signPositive, edge });
      });

      setEdgePaths(paths);
    };

    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(container);
    window.addEventListener("scroll", compute, true);
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", compute, true);
    };
  }, [sankey, edges, maxMagnitude]);

  // ESC key clears focus — hook must be called unconditionally
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFocusKey(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Hide empty columns from layout
  const visibleCols = columns
    .map((nodes, i) => ({ nodes, meta: COLUMN_META[i], idx: i }))
    .filter((c) => c.nodes.length > 0);

  if (!sankey || visibleCols.length === 0) return null;

  // Focus subset = focused node + its descendants (BFS through real edges)
  const focusSet = focusKey ? descendantsByKey.get(focusKey) ?? null : null;

  const isInFocus = (k: string) => {
    if (!focusSet) return true;
    return focusSet.has(k);
  };

  const isEdgeInFocus = (e: FlowEdge) => {
    if (!focusSet) return true;
    return focusSet.has(e.sourceKey) && focusSet.has(e.targetKey);
  };

  const onCardClick = (k: string) => {
    setFocusKey((cur) => (cur === k ? null : k));
  };

  const focusedNodeName = focusKey
    ? MACRO_NAME_MAP[focusKey] ?? MICRO_NAME_MAP[focusKey] ?? focusKey
    : null;

  return (
    <div>
      {focusedNodeName && (
        <div className="mb-2 flex justify-end">
          <button
            onClick={() => setFocusKey(null)}
            className="flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-xs text-primary hover:bg-primary/15"
          >
            Following: <strong>{focusedNodeName}</strong>
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
      <div className="text-[11px] text-muted-foreground mb-3">
        Curve thickness = contribution at horizon · colour:{" "}
        <span className="text-red-500">red = harmful</span> /{" "}
        <span className="text-emerald-500">green = favourable</span> · click a card to
        highlight only its downstream descendants · ESC or click again to reset.
      </div>

      <div
        ref={containerRef}
        className="relative"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("[data-flow-card]") == null) {
            setFocusKey(null);
          }
        }}
      >
        {/* SVG overlay for edges */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          style={{ zIndex: 0 }}
        >
          {edgePaths.map((p, i) => {
            const inFocus = isEdgeInFocus(p.edge);
            const eff = focusSet
              ? inFocus
                ? Math.max(p.opacity, 0.7)
                : 0.04
              : p.opacity * 0.55;
            return (
              <path
                key={i}
                d={p.d}
                stroke={p.positive ? "#ef4444" : "#10b981"}
                strokeWidth={p.width}
                strokeOpacity={eff}
                fill="none"
                style={{ pointerEvents: "stroke", transition: "stroke-opacity 0.2s" }}
                onMouseEnter={() => setHoverEdge(p.edge)}
                onMouseLeave={() => setHoverEdge(null)}
              />
            );
          })}
        </svg>

        <div
          className="relative z-10 grid gap-x-10 gap-y-4"
          style={{ gridTemplateColumns: `repeat(${visibleCols.length}, minmax(0, 1fr))` }}
        >
          {visibleCols.map((col) => (
            <ColumnHeader key={`hdr-${col.idx}`} label={col.meta.title} hint={col.meta.hint} />
          ))}
          {visibleCols.map((col) => (
            <div key={`col-${col.idx}`} className="space-y-2">
              {col.idx === 3
                ? CATEGORY_ORDER.flatMap((cat) => {
                    const arr = col.nodes.filter((n) => n.group === cat);
                    if (arr.length === 0) return [];
                    return [
                      <div key={`subhdr-${cat}`}>
                        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {CATEGORY_LABELS[cat] ?? cat}
                        </div>
                        <div className="space-y-2">
                          {arr.map((n) => (
                            <FlowCard
                              key={n.key}
                              node={n}
                              refSetter={(el) => {
                                if (el) cardRefs.current.set(n.key, el);
                                else cardRefs.current.delete(n.key);
                              }}
                              onClick={onCardClick}
                              dimmed={!isInFocus(n.key)}
                              focused={focusKey === n.key}
                              tier={3}
                            />
                          ))}
                        </div>
                      </div>,
                    ];
                  })
                : col.nodes.map((n) => (
                    <FlowCard
                      key={n.key}
                      node={n}
                      refSetter={(el) => {
                        if (el) cardRefs.current.set(n.key, el);
                        else cardRefs.current.delete(n.key);
                      }}
                      onClick={onCardClick}
                      dimmed={!isInFocus(n.key)}
                      focused={focusKey === n.key}
                      tier={col.idx === 0 ? 0 : col.idx === 1 ? 1 : 2}
                    />
                  ))}
            </div>
          ))}
        </div>

        {/* Edge tooltip */}
        {hoverEdge && (
          <div className="pointer-events-none absolute right-0 top-0 z-20 max-w-sm rounded-md border border-border bg-card p-2 text-[11px] shadow-lg">
            <div className="font-semibold">
              {MACRO_NAME_MAP[hoverEdge.sourceKey] ??
                MICRO_NAME_MAP[hoverEdge.sourceKey] ??
                hoverEdge.sourceKey}
              {" → "}
              {MACRO_NAME_MAP[hoverEdge.targetKey] ??
                MICRO_NAME_MAP[hoverEdge.targetKey] ??
                hoverEdge.targetKey}
            </div>
            <div className="mt-0.5 tabular-nums text-muted-foreground">
              elasticity {hoverEdge.elasticity.toFixed(2)} · lag {hoverEdge.lag_months}M ·
              contribution {hoverEdge.magnitude.toFixed(2)}%
            </div>
            {hoverEdge.rationale && (
              <div className="mt-1 text-muted-foreground italic line-clamp-3">
                {hoverEdge.rationale.split("\n")[0]}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ColumnHeader({ label, hint }: { label: string; hint: string }) {
  return (
    <div className="border-b border-border pb-1">
      <div className="text-xs font-semibold">{label}</div>
      <div className="text-[10px] text-muted-foreground">{hint}</div>
    </div>
  );
}

function FlowCard({
  node,
  refSetter,
  onClick,
  dimmed,
  focused,
  tier,
}: {
  node: FlowNode;
  refSetter: (el: HTMLDivElement | null) => void;
  onClick: (k: string) => void;
  dimmed: boolean;
  focused: boolean;
  tier: number;
}) {
  const tone = node.delta_pct == null ? "" : deltaTone(node.delta_pct);
  const accent =
    node.kri_status === "red"
      ? "border-l-red-500"
      : node.kri_status === "amber"
      ? "border-l-amber-500"
      : node.kri_status === "green"
      ? "border-l-emerald-500"
      : tier === 0
      ? "border-l-primary"
      : tier === 1
      ? "border-l-indigo-400"
      : tier === 2
      ? "border-l-purple-400"
      : "border-l-muted-foreground/40";

  return (
    <div
      ref={refSetter}
      data-flow-card
      onClick={(e) => {
        e.stopPropagation();
        onClick(node.key);
      }}
      className={cn(
        "cursor-pointer rounded-md border border-l-4 bg-card px-2.5 py-1.5 text-xs transition-all hover:shadow-sm",
        accent,
        dimmed && "opacity-25",
        focused && "ring-2 ring-primary ring-offset-1 ring-offset-background"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-medium" title={node.name}>
          {node.name}
        </span>
        {node.kri_status && (
          <span
            className={cn(
              "shrink-0 rounded border px-1 py-0.5 text-[9px] font-semibold uppercase",
              KRI_COLOURS[node.kri_status]
            )}
          >
            {node.kri_status}
          </span>
        )}
      </div>
      {node.delta_pct != null && Math.abs(node.delta_pct) >= 0.05 && (
        <div className={cn("mt-0.5 text-[11px] font-semibold tabular-nums", tone)}>
          {fmtDelta(node.delta_pct)}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Phase 2 — Run history panel
// ---------------------------------------------------------------------------

function RunHistoryPanel() {
  const {
    runs,
    fetchRuns,
    loadRun,
    compareSelection,
    toggleCompareSelection,
    fetchCompare,
  } = useMacroShockStore();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    fetchRuns();
  }, [fetchRuns]);

  return (
    <Card padding="md">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between group"
      >
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-semibold text-foreground">Run history</span>
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
            {runs.length}
          </span>
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-muted-foreground transition-transform duration-200",
            open && "rotate-180"
          )}
        />
      </button>
      {open && (
        <div className="mt-4 space-y-3">
          {compareSelection.length === 2 && (
            <div className="flex items-center justify-between rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
              <span className="text-foreground">
                <span className="font-medium">2 runs selected</span> · ready to compare
              </span>
              <button
                onClick={fetchCompare}
                className="rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
              >
                Compare →
              </button>
            </div>
          )}
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/40">
                <tr className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <th className="w-8 px-2 py-2 text-left"></th>
                  <th className="px-2 py-2 text-left">Run at</th>
                  <th className="px-2 py-2 text-right">Horizon</th>
                  <th className="px-2 py-2 text-right">Shocks</th>
                  <th className="px-2 py-2 text-right">R · A · G</th>
                  <th className="px-2 py-2 text-right">Motor CR</th>
                  <th className="px-2 py-2 text-right">SCR</th>
                  <th className="px-2 py-2 text-right"></th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => {
                  const checked = compareSelection.includes(r.id);
                  return (
                    <tr
                      key={r.id}
                      className="border-t border-border/60 transition-colors hover:bg-accent/30"
                    >
                      <td className="px-2 py-1.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCompareSelection(r.id)}
                          className="accent-primary"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-foreground/80" title={r.run_at}>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-muted-foreground/70" />
                          {new Date(r.run_at).toLocaleString(undefined, {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 text-right font-medium tabular-nums">{r.horizon_months}M</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{r.shock_count}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        <span className="font-semibold text-red-500">{r.breach_red}</span>
                        <span className="text-muted-foreground/40"> · </span>
                        <span className="font-medium text-amber-600 dark:text-amber-400">{r.breach_amber}</span>
                        <span className="text-muted-foreground/40"> · </span>
                        <span className="text-emerald-600 dark:text-emerald-400">{r.breach_green}</span>
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {r.headline_motor_combined != null
                          ? fmtNumber(r.headline_motor_combined)
                          : "—"}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {r.headline_scr != null ? fmtNumber(r.headline_scr) : "—"}
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <button
                          onClick={() => loadRun(r.id)}
                          className="rounded-md px-2 py-0.5 text-[11px] font-medium text-primary transition-colors hover:bg-primary/10"
                        >
                          Load
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
  );
}

function CompareModal() {
  const { compare, clearCompare } = useMacroShockStore();
  if (!compare) return null;

  const microKeys = Object.keys(compare.micro_diff).sort((a, b) => {
    const ad = compare.micro_diff[a].delta_v ?? 0;
    const bd = compare.micro_diff[b].delta_v ?? 0;
    return Math.abs(bd) - Math.abs(ad);
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={clearCompare}
    >
      <div
        className="max-h-[85vh] w-full max-w-4xl overflow-y-auto rounded-lg border border-border bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-semibold flex items-center gap-2">
            <GitCompare className="h-4 w-4" /> Compare runs
          </h3>
          <button onClick={clearCompare} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-4 text-xs mb-4">
          <div className="rounded-md border border-border p-3">
            <div className="font-semibold text-sm mb-1">Run A</div>
            <div className="text-muted-foreground">
              {new Date(compare.run_a.run_at).toLocaleString()} · horizon{" "}
              {compare.run_a.horizon_months}M
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              {Object.entries(compare.run_a.shocks_json).map(([k, v]) => (
                <span key={k} className="rounded-full bg-muted px-1.5 py-0.5 tabular-nums">
                  {k} {v.delta_pct != null ? fmtDelta(v.delta_pct) : "abs"}
                </span>
              ))}
            </div>
          </div>
          <div className="rounded-md border border-border p-3">
            <div className="font-semibold text-sm mb-1">Run B</div>
            <div className="text-muted-foreground">
              {new Date(compare.run_b.run_at).toLocaleString()} · horizon{" "}
              {compare.run_b.horizon_months}M
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              {Object.entries(compare.run_b.shocks_json).map(([k, v]) => (
                <span key={k} className="rounded-full bg-muted px-1.5 py-0.5 tabular-nums">
                  {k} {v.delta_pct != null ? fmtDelta(v.delta_pct) : "abs"}
                </span>
              ))}
            </div>
          </div>
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="py-1.5 pr-2 text-left font-medium">Variable</th>
              <th className="py-1.5 px-2 text-right font-medium">A @ H</th>
              <th className="py-1.5 px-2 text-right font-medium">B @ H</th>
              <th className="py-1.5 px-2 text-right font-medium">Δ (B − A)</th>
              <th className="py-1.5 px-2 text-center font-medium">A KRI</th>
              <th className="py-1.5 px-2 text-center font-medium">B KRI</th>
            </tr>
          </thead>
          <tbody>
            {microKeys.map((k) => {
              const d = compare.micro_diff[k];
              const dv = d.delta_v ?? 0;
              return (
                <tr key={k} className="border-b border-border/30">
                  <td className="py-1 pr-2">{k.replace(/_/g, " ")}</td>
                  <td className="px-2 py-1 text-right tabular-nums">
                    {d.a_v != null ? fmtNumber(d.a_v) : "—"}
                  </td>
                  <td className="px-2 py-1 text-right tabular-nums">
                    {d.b_v != null ? fmtNumber(d.b_v) : "—"}
                  </td>
                  <td className={cn("px-2 py-1 text-right tabular-nums font-semibold", deltaTone(dv))}>
                    {dv > 0 ? "+" : ""}
                    {dv.toFixed(2)}
                  </td>
                  <td className="px-2 py-1 text-center">
                    <span
                      className={cn(
                        "inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase",
                        KRI_COLOURS[d.a_kri ?? "unknown"]
                      )}
                    >
                      {d.a_kri ?? "—"}
                    </span>
                  </td>
                  <td className="px-2 py-1 text-center">
                    <span
                      className={cn(
                        "inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase",
                        KRI_COLOURS[d.b_kri ?? "unknown"]
                      )}
                    >
                      {d.b_kri ?? "—"}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Save scenario modal (inline)
// ---------------------------------------------------------------------------

function SaveScenarioModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { shocks, horizonMonths } = useMacroShockStore();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleSave = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const body = {
        name: name.trim(),
        description: description.trim() || undefined,
        horizon_months: horizonMonths,
        shocks: Object.fromEntries(
          Object.entries(shocks).map(([code, dp]) => [code, { delta_pct: dp }])
        ),
      };
      await api.post("/shock/scenarios", body);
      toast.success(`Saved scenario "${name}"`);
      setName("");
      setDescription("");
      onSaved();
      onClose();
    } catch (e: any) {
      toast.error(e.response?.data?.detail ?? "Failed to save scenario");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-border bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-base font-semibold mb-3">Save current shocks as scenario</h3>
        <div className="space-y-3">
          <div>
            <label className="block text-xs text-muted-foreground mb-1">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Trade war escalation 2026"
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
              autoFocus
            />
          </div>
          <div>
            <label className="block text-xs text-muted-foreground mb-1">Description (optional)</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
            />
          </div>
          <div className="rounded-md border border-border bg-muted/30 p-2 text-xs">
            <div className="font-semibold mb-1">Will save:</div>
            <div className="flex flex-wrap gap-1">
              {Object.entries(shocks).map(([code, dp]) => (
                <span key={code} className="rounded-full bg-background px-1.5 py-0.5 tabular-nums">
                  {code} {fmtDelta(dp)}
                </span>
              ))}
              <span className="rounded-full bg-background px-1.5 py-0.5">
                horizon {horizonMonths}M
              </span>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={onClose}
              className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={!name.trim() || saving}
              className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function MacroShockPage() {
  const {
    fetchCatalogue,
    loading,
    error,
    result,
    variables,
    shocks,
    pendingSource,
    applyPrefill,
    clearPendingSource,
  } = useMacroShockStore();
  const [saveOpen, setSaveOpen] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    fetchCatalogue();
  }, [fetchCatalogue]);

  // Prism hand-off: if we were launched with ?prefill=prism, read the payload
  // from sessionStorage, apply it to the store, then strip the query param so
  // reloads don't re-apply.
  useEffect(() => {
    if (searchParams.get("prefill") !== "prism") return;
    try {
      const raw = sessionStorage.getItem("prism-prefill");
      if (!raw) return;
      const payload = JSON.parse(raw);
      if (payload && typeof payload === "object" && payload.shocks && payload.source) {
        applyPrefill(payload);
      }
      sessionStorage.removeItem("prism-prefill");
    } catch {
      /* malformed payload — silently drop */
    } finally {
      router.replace("/scenarios/macro");
    }
  }, [searchParams, applyPrefill, router]);

  const hasShocks = Object.keys(shocks).length > 0;

  if (loading && variables.length === 0) {
    return <LoadingSpinner size="lg" />;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Macro Shock Simulator"
        subtitle="Stress-test directional sensitivity to macro shocks. All baselines and elasticities trace to a real source — no mock data."
        icon={Sparkles}
        eyebrow="ABSA Insurance"
      />

      {error && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4" /> {error}
        </div>
      )}

      {/* Prism breadcrumb — shown while the pre-fill is pending (before
          the user clicks Run) and after the run completes (from result). */}
      {(() => {
        const src =
          pendingSource ??
          (result?.source_type === "threat_cluster"
            ? {
                type: "threat_cluster" as const,
                title:
                  (result.source_snapshot_json as { title?: string } | null | undefined)
                    ?.title ?? "threat cluster",
                snapshot: result.source_snapshot_json ?? {},
              }
            : null);
        if (!src) return null;
        return (
          <div className="flex items-center justify-between rounded-md border border-primary/30 bg-primary/[0.06] px-3 py-2 text-sm">
            <span className="flex items-center gap-2 text-foreground">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                Prism
              </span>
              <span className="text-muted-foreground">·</span>
              <span>
                Simulated from cluster:{" "}
                <span className="font-medium text-foreground">{src.title}</span>
              </span>
            </span>
            {pendingSource && (
              <button
                onClick={clearPendingSource}
                className="text-xs text-muted-foreground hover:text-foreground"
                title="Detach this run from the source cluster"
              >
                Clear
              </button>
            )}
          </div>
        );
      })()}

      <div className="grid gap-5 lg:grid-cols-[320px_1fr] items-start">
        <ShockControlPanel onSave={() => setSaveOpen(true)} />
        <div className="space-y-5 min-w-0">
          {hasShocks && <ActiveShocksChip />}

          {result ? (
            <>
              <div className="flex items-center justify-end">
                <GovernanceDrawerTrigger kind="shock" id={result.id} label="Shock governance" />
              </div>
              <HeadlineCards />
              <NarrativePanel />
              <CascadeViewPanel />
              <MacroCascadeTable />
              <MultiPeriodGrid />
            </>
          ) : (
            <>
              <BaselineKRIPanel />
              <TemplateQuickPick />
            </>
          )}
        </div>
      </div>

      <RunHistoryPanel />
      <HistoricalTrendPanel />
      <ElasticityPanel />

      <SaveScenarioModal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        onSaved={() => fetchCatalogue()}
      />
      <CompareModal />
    </div>
  );
}

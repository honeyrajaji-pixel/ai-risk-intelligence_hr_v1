"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ComposedChart,
  Area,
  ReferenceLine,
} from "recharts"
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  Eye,
  GitBranch,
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
} from "lucide-react"
import toast from "react-hot-toast"
import api from "@/lib/api"
import Card, { CardHeader } from "@/components/shared/Card"
import LoadingSpinner from "@/components/shared/LoadingSpinner"
import PageHeader from "@/components/shared/PageHeader"
import SectionMarker from "@/components/shared/SectionMarker"
import Badge from "@/components/shared/Badge"
import { CompareModal } from "../_shared"
import { GovernanceDrawerTrigger } from "@/components/governance/GovernanceDrawer"
import { cn } from "@/lib/utils"
import { useContextStore } from "@/stores/useContextStore"
import {
  useMacroShockStore,
  type InsuranceMicroVariable,
  type MacroVariable,
  type NarrativeBlock,
  type PeriodPoint,
  type SankeyData,
  type ShockScenario,
} from "@/stores/useMacroShockStore"
import { useRetailKPIStore } from "@/stores/useRetailKPIStore"

const KRI_COLOURS: Record<string, string> = {
  green: "bg-emerald-500/15 text-emerald-600 border-emerald-500/30",
  amber: "bg-amber-500/15 text-amber-600 border-amber-500/30",
  red: "bg-red-500/15 text-red-600 border-red-500/30",
  unknown: "bg-muted text-muted-foreground border-border",
}

const CATEGORY_LABELS: Record<string, string> = {
  // Insurance
  short_term_motor: "Short-term · Motor",
  short_term_property: "Short-term · Property",
  life: "Life",
  investments: "Investments",
  cross_cutting: "Cross-cutting",
  // Retail banking
  mortgage: "Mortgage",
  vehicle: "Vehicle Finance",
  unsecured: "Unsecured / Personal",
  card: "Credit Card",
}

const HORIZONS = [3, 6, 12, 24]

function fmtNumber(n: number, decimals = 2): string {
  if (n == null || Number.isNaN(n)) return "—"
  if (Math.abs(n) >= 1000) {
    return n.toLocaleString(undefined, { maximumFractionDigits: 0 })
  }
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  })
}

function fmtDelta(n: number): string {
  if (Math.abs(n) < 0.01) return "0.00%"
  const sign = n > 0 ? "+" : ""
  return `${sign}${n.toFixed(2)}%`
}

function deltaTone(n: number): string {
  if (Math.abs(n) < 0.05) return "text-muted-foreground"
  return n > 0 ? "text-red-500" : "text-emerald-500"
}

// Macros don't carry a `direction` field in the data model, but most have an
// intuitive harmful direction (e.g. unemployment up = bad, JSE up = good).
// This map encodes the convention used across the cascade visuals so a
// "+50bps SA Repo" reads as harmful and "+5% JSE All-Share" reads as
// favourable. Unknown macros fall back to `higher_is_worse`.
const MACRO_DIRECTION_MAP: Record<string, "higher_is_better" | "higher_is_worse"> = {
  // Risk / cost macros — higher = worse
  gpr_index: "higher_is_worse",
  brent_crude: "higher_is_worse",
  usd_zar: "higher_is_worse",
  global_reins_index: "higher_is_worse",
  sa_cpi_yoy: "higher_is_worse",
  sa_repo_rate: "higher_is_worse",
  sarb_repo: "higher_is_worse",
  sa_10y_bond_yield: "higher_is_worse",
  sa_unemployment: "higher_is_worse",
  sa_fuel_pump_price: "higher_is_worse",
  // Asset / wealth macros — higher = better (favourable for the book)
  sa_house_price_index: "higher_is_better",
  jse_allshare: "higher_is_better",
  jse_insurance: "higher_is_better",
}

// Normalize the two conventions used in the codebase:
//   KRI direction: "higher_is_better" | "higher_is_worse"
//   KPI direction: "higher_is_better" | "lower_is_better"
// All other values (null, undefined, anything stray) default to higher_is_worse
// since that's the dominant convention for risk metrics.
function normalizeDirection(d: string | null | undefined): "higher_is_better" | "higher_is_worse" {
  if (d === "higher_is_better") return "higher_is_better"
  return "higher_is_worse"
}

// A move is "harmful" if the metric drifted in its bad direction.
function isHarmfulMove(delta: number, direction: string | null | undefined): boolean {
  if (Math.abs(delta) < 1e-9) return false
  return normalizeDirection(direction) === "higher_is_better" ? delta < 0 : delta > 0
}

// Direction-aware version of deltaTone. Falls back to higher_is_worse when
// direction is unknown (legacy behaviour).
function deltaToneDir(n: number, direction: string | null | undefined): string {
  if (Math.abs(n) < 0.05) return "text-muted-foreground"
  return isHarmfulMove(n, direction) ? "text-red-500" : "text-emerald-500"
}

// Resolve direction for any node in the cascade given its slug/code and
// whether it's a macro. Used by edge-colouring + card-tone logic.
function directionForKey(
  key: string,
  isMacro: boolean,
  microDirBySlug: Map<string, string | null | undefined>
): "higher_is_better" | "higher_is_worse" {
  if (isMacro) {
    return MACRO_DIRECTION_MAP[key] ?? "higher_is_worse"
  }
  return normalizeDirection(microDirBySlug.get(key))
}

function shortLabel(name: string): string {
  return name
    .replace(/\(Caldara-Iacoviello\)/, "")
    .replace(/Global Reinsurance Pricing Index \(Guy Carpenter Rate-on-Line\)/, "Global Reins. Pricing")
    .replace(/Geopolitical Risk Index/, "GPR Index")
    .replace(/USD \/ ZAR Exchange Rate/, "USD/ZAR")
    .trim()
}

// ---------------------------------------------------------------------------
// Active-shocks chip
// ---------------------------------------------------------------------------

function ActiveShocksChip() {
  const { shocks, variables, clearShock, horizonMonths } = useMacroShockStore()
  const codes = Object.keys(shocks)
  if (codes.length === 0) return null
  const byCode: Record<string, MacroVariable> = {}
  variables.forEach((v) => (byCode[v.code] = v))

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/[0.04] px-3 py-2 ring-1 ring-inset ring-primary/10">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
        Active shocks · {horizonMonths}M horizon
      </span>
      {codes.map((c) => {
        const dp = shocks[c]
        return (
          <span
            key={c}
            className="group inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2 py-0.5 text-xs shadow-[0_1px_2px_0_rgb(0_0_0/0.03)]"
          >
            <span className="font-medium text-foreground/80">
              {shortLabel(byCode[c]?.name ?? c)}
            </span>
            <span
              className={cn(
                "font-semibold tabular-nums",
                deltaToneDir(dp, MACRO_DIRECTION_MAP[c])
              )}
            >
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
        )
      })}
    </div>
  )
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
    elasticityMode,
    running,
    setShock,
    clearShock,
    setHorizon,
    setElasticityMode,
    applyTemplate,
    runShock,
  } = useMacroShockStore()

  const shockable = variables.filter((v) => v.is_user_shockable)
  const hasShocks = Object.keys(shocks).length > 0

  const resetAll = () => {
    Object.keys(shocks).forEach((c) => clearShock(c))
  }

  return (
    <Card className="space-y-5 sticky top-4" padding="md">
      {/* Header: title + horizon selector */}
      <div className="flex items-center justify-between gap-3">
        <SectionMarker
          number="S1"
          title="Shock Controls"
          icon={<Sliders className="h-3.5 w-3.5" />}
        />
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

      {/* Phase 7 — Curated vs Fitted elasticity toggle. Default 'auto'
          uses the per-edge blend_weight_curated as configured in the
          seed; 'curated' forces the cascade to use hand-set
          elasticities only; 'fitted' forces regression-derived
          elasticities (with curated fall-back where fitted is NULL). */}
      <div className="rounded-md border border-border/60 bg-muted/30 px-2.5 py-2">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Elasticity mode
          </span>
          <span
            className="text-[9px] uppercase tracking-wider text-muted-foreground/70"
            title="auto = seed weights | curated = hand-set | fitted = regression-derived"
          >
            ?
          </span>
        </div>
        <div className="inline-flex w-full rounded-md border border-border bg-background p-0.5">
          {(["auto", "curated", "fitted"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setElasticityMode(m)}
              className={cn(
                "flex-1 rounded px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider transition-colors",
                elasticityMode === m
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
              title={
                m === "auto"
                  ? "Use per-edge seed weight (blend_weight_curated)"
                  : m === "curated"
                    ? "Force curated elasticities only (hand-set)"
                    : "Force fitted regression coefficients (fall back to curated when null)"
              }
            >
              {m}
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
              applyTemplate(e.target.value)
              e.currentTarget.value = ""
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
          const value = shocks[v.code] ?? 0
          const isShocked = v.code in shocks
          return (
            <div key={v.code}>
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <span
                  className="flex min-w-0 items-baseline gap-1.5 text-xs font-medium text-foreground"
                  title={v.name}
                >
                  <span className="truncate">{shortLabel(v.name)}</span>
                  {/* Phase 8 — Global / Local scope chip. Orthogonal to
                      the existing tier badge: tier says "primary visible"
                      vs "computed", scope says "global driver" vs "SA-local
                      response". A tier-1 driver can be either. */}
                  {v.scope === "global" && (
                    <span
                      className="shrink-0 rounded bg-indigo-500/15 px-1 py-0.5 text-[8px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-300"
                      title="Global macro — exogenous to South Africa"
                    >
                      GLOBAL
                    </span>
                  )}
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
                    isShocked
                      ? deltaToneDir(value, MACRO_DIRECTION_MAP[v.code])
                      : "text-muted-foreground/50"
                  )}
                >
                  {isShocked ? fmtDelta(value) : "—"}
                </span>
              </div>
            </div>
          )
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
  )
}

// ---------------------------------------------------------------------------
// Empty state — baseline KRI grid + template cards
// ---------------------------------------------------------------------------

function BaselineKRIPanel() {
  const micros = useMacroShockStore((s) => s.micros)
  const grouped: Record<string, InsuranceMicroVariable[]> = {}
  micros.forEach((m) => {
    const cat = m.category ?? "other"
    grouped[cat] = grouped[cat] ?? []
    grouped[cat].push(m)
  })

  const tally = { green: 0, amber: 0, red: 0, unknown: 0 } as Record<string, number>
  micros.forEach((m) => {
    const k = m.kri_status_now ?? "unknown"
    tally[k] = (tally[k] ?? 0) + 1
  })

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
  )
}

function KRITallyPill({
  tone,
  count,
  label,
}: {
  tone: "emerald" | "amber" | "red"
  count: number
  label: string
}) {
  const styles = {
    emerald: "bg-emerald-500/10 text-emerald-600 ring-emerald-500/20 dark:text-emerald-400",
    amber: "bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-400",
    red: "bg-red-500/10 text-red-600 ring-red-500/20 dark:text-red-400",
  }[tone]
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ring-1 ring-inset tabular-nums", styles)}>
      <span className="font-semibold">{count}</span>
      <span className="opacity-80">{label}</span>
    </span>
  )
}

const KRI_DOT_STYLES: Record<string, string> = {
  green: "bg-emerald-500 ring-emerald-500/30",
  amber: "bg-amber-500 ring-amber-500/30",
  red: "bg-red-500 ring-red-500/30",
  unknown: "bg-muted-foreground/40 ring-border",
}

function KRIDot({ status }: { status: string }) {
  return (
    <span
      title={status}
      aria-label={`KRI status: ${status}`}
      className={cn("inline-block h-2 w-2 rounded-full ring-2 ring-offset-0", KRI_DOT_STYLES[status] ?? KRI_DOT_STYLES.unknown)}
    />
  )
}

function TemplateQuickPick() {
  const { scenarios, applyTemplate } = useMacroShockStore()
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
                const dp = spec.delta_pct
                return (
                  <span
                    key={code}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-1.5 py-0.5 text-[10px] tabular-nums"
                  >
                    <span className="text-foreground/70">{code}</span>
                    <span
                      className={cn(
                        "font-semibold",
                        dp != null
                          ? deltaToneDir(dp, MACRO_DIRECTION_MAP[code])
                          : "text-muted-foreground"
                      )}
                    >
                      {dp != null ? fmtDelta(dp) : "abs"}
                    </span>
                  </span>
                )
              })}
            </div>
          </button>
        ))}
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Result panels (post-shock)
// ---------------------------------------------------------------------------

function HeadlineCards() {
  const result = useMacroShockStore((s) => s.result)
  const micros = useMacroShockStore((s) => s.micros)
  if (!result) return null
  const headlines = result.summary_json.headlines
  const breachCount = result.summary_json.breach_count
  const headlineKeys = Object.keys(headlines)
  // Headlines key on micro slug — look up direction so tone respects whether
  // the metric is higher_is_better (approval/ECL) vs higher_is_worse (NPL/arrears).
  const dirBySlug = new Map<string, string | null | undefined>()
  micros.forEach((m) => dirBySlug.set(m.slug, m.kri_direction))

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
        const row = headlines[slug]
        return (
          <Card key={slug} padding="md">
            <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {slug.replace(/_/g, " ")}
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-semibold tabular-nums tracking-tight text-foreground">
                {fmtNumber(row.v)}
              </span>
              <span
                className={cn(
                  "text-xs font-semibold tabular-nums",
                  deltaToneDir(row.delta_pct, dirBySlug.get(slug))
                )}
              >
                {fmtDelta(row.delta_pct)}
              </span>
              <span className="ml-auto">
                <KRIDot status={row.kri_status ?? "unknown"} />
              </span>
            </div>
          </Card>
        )
      })}
    </div>
  )
}

function MultiPeriodGrid() {
  const result = useMacroShockStore((s) => s.result)
  const micros = useMacroShockStore((s) => s.micros)
  const slugMeta = useMemo(() => {
    const m: Record<string, InsuranceMicroVariable> = {}
    micros.forEach((mi) => (m[mi.slug] = mi))
    return m
  }, [micros])
  if (!result) return null

  const grouped: Record<string, [string, PeriodPoint[]][]> = {}
  Object.entries(result.micro_results_json).forEach(([slug, rows]) => {
    const cat = rows[0]?.category ?? "uncategorised"
    grouped[cat] = grouped[cat] ?? []
    grouped[cat].push([slug, rows])
  })

  const periods =
    result.macro_results_json[Object.keys(result.macro_results_json)[0]]?.map((r) => r.t) ?? []

  return (
    <Card padding="md">
      <CardHeader>
        <SectionMarker
          number="S4.2"
          title="Overtime Impact & Decay"
        />
      </CardHeader>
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
                const last = points[points.length - 1]
                const meta = slugMeta[slug]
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
                        Math.abs((p.v_hi ?? 0) - (p.v_lo ?? 0)) > 0.001
                      return (
                        <td key={p.t} className="px-2 py-1.5 text-right">
                          <div className="tabular-nums">{fmtNumber(p.v)}</div>
                          <div
                            className={cn(
                              "text-[10px] tabular-nums",
                              deltaToneDir(p.delta_pct, meta?.kri_direction)
                            )}
                          >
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
                      )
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
                )
              }),
            ])}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function MacroCascadeTable() {
  const result = useMacroShockStore((s) => s.result)
  const variables = useMacroShockStore((s) => s.variables)
  if (!result) return null
  const byCode: Record<string, MacroVariable> = {}
  variables.forEach((v) => (byCode[v.code] = v))
  const periods =
    result.macro_results_json[Object.keys(result.macro_results_json)[0]]?.map((r) => r.t) ?? []

  const orderedCodes = Object.keys(result.macro_results_json).sort((a, b) => {
    const ta = byCode[a]?.tier ?? 99
    const tb = byCode[b]?.tier ?? 99
    return ta - tb || a.localeCompare(b)
  })

  return (
    <Card padding="md">
      <CardHeader>
        <SectionMarker
          number="S3"
          title="Macro Cascade  "
        />
      </CardHeader>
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
              const points = result.macro_results_json[code]
              const meta = byCode[code]
              return (
                <tr key={code} className="border-b border-border/40">
                  <td className="py-1.5 pr-4">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "rounded px-1 py-0.5 text-[10px] font-semibold tabular-nums",
                          meta?.tier === 1
                            ? "bg-primary/15 text-primary"
                            : meta?.tier === 2
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                              : "bg-muted text-muted-foreground"
                        )}
                        title={
                          meta?.tier === 1
                            ? "Global · exogenous, user-shockable"
                            : meta?.tier === 2
                              ? "Local · derived SA macro"
                              : undefined
                        }
                      >
                        {meta?.tier === 1 ? "G" : meta?.tier === 2 ? "L" : "?"}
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
                      <div
                        className={cn(
                          "text-[10px] tabular-nums",
                          deltaToneDir(p.delta_pct, MACRO_DIRECTION_MAP[code])
                        )}
                      >
                        {fmtDelta(p.delta_pct)}
                      </div>
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function HistoricalTrendPanel() {
  const {
    variables,
    micros,
    series,
    microSeries,
    fetchSeries,
    fetchMicroSeries,
  } = useMacroShockStore()
  const selectedVertical = useContextStore((s) => s.selectedVertical)

  // KPI catalogue + per-slug observation series come from useRetailKPIStore.
  // We only need the read-side here; the unified /risk-appetite page is where
  // segments are picked. Whatever segment is set there flows through to the
  // KPI series shown in SD1 — single source of truth.
  const kpiCatalogue = useRetailKPIStore((s) => s.catalogue)
  const kpiObservations = useRetailKPIStore((s) => s.observations)
  const kpiSegment = useRetailKPIStore((s) => s.segment)
  const fetchKpiCatalogue = useRetailKPIStore((s) => s.fetchCatalogue)
  const fetchKpiSeries = useRetailKPIStore((s) => s.fetchSeries)

  const [code, setCode] = useState<string>("usd_zar")
  const [metricSource, setMetricSource] = useState<"kri" | "kpi">("kri")
  const [microSlug, setMicroSlug] = useState<string>("")
  const [kpiSlug, setKpiSlug] = useState<string>("")
  const [indexed, setIndexed] = useState<boolean>(false)

  // KPIs only exist for retail; if the user is on another vertical, force KRI
  // mode and hide the toggle.
  const kpiAvailable =
    selectedVertical === "retail_banking" && (kpiCatalogue?.kpis.length ?? 0) > 0

  // Lazy-load the KPI catalogue when the retail vertical is active — once it
  // arrives the toggle becomes available without re-mounting the panel.
  useEffect(() => {
    if (selectedVertical === "retail_banking") fetchKpiCatalogue()
  }, [selectedVertical, fetchKpiCatalogue])

  // Pick a sensible default micro once the catalogue is loaded for the
  // active vertical. Insurance → motor_claims_severity, retail → mortgage_npl_ratio.
  useEffect(() => {
    if (microSlug || micros.length === 0) return
    const fallback =
      selectedVertical === "retail_banking"
        ? micros.find((m) => m.slug === "mortgage_npl_ratio")
        : micros.find((m) => m.slug === "motor_claims_severity")
    setMicroSlug((fallback ?? micros[0]).slug)
  }, [micros, selectedVertical, microSlug])

  // Default KPI selection: first KPI in the catalogue when retail mode loads.
  useEffect(() => {
    if (kpiSlug || !kpiAvailable) return
    const first = kpiCatalogue?.kpis[0]
    if (first) setKpiSlug(first.slug)
  }, [kpiAvailable, kpiCatalogue, kpiSlug])

  // Reset both selections + metric source when the vertical switches so the
  // chart doesn't stay pinned to a retail metric after switching to insurance.
  useEffect(() => {
    setMicroSlug("")
    setKpiSlug("")
    if (selectedVertical !== "retail_banking") setMetricSource("kri")
  }, [selectedVertical])

  useEffect(() => {
    fetchSeries(code)
  }, [code, fetchSeries])

  useEffect(() => {
    if (metricSource !== "kri" || !microSlug) return
    fetchMicroSeries(microSlug, selectedVertical)
  }, [metricSource, microSlug, selectedVertical, fetchMicroSeries])

  useEffect(() => {
    if (metricSource !== "kpi" || !kpiSlug) return
    fetchKpiSeries(kpiSlug)
  }, [metricSource, kpiSlug, kpiSegment, fetchKpiSeries])

  const macroMeta = variables.find((v) => v.code === code)
  const microMeta = micros.find((m) => m.slug === microSlug)
  const kpiMeta = kpiCatalogue?.kpis.find((k) => k.slug === kpiSlug)

  // The "secondary line" — KRI or KPI series, depending on metricSource.
  // Both shapes carry {date, value}, so the chart code below stays uniform.
  const secondarySeries = useMemo(() => {
    if (metricSource === "kpi") {
      const obs = kpiObservations[kpiSlug] ?? []
      return obs.map((p) => ({ date: p.date, value: p.value }))
    }
    return microSeries.map((p) => ({ date: p.date, value: p.value }))
  }, [metricSource, kpiObservations, kpiSlug, microSeries])

  // Merge macro + secondary into a single dataset keyed on YYYY-MM (decimated
  // server-side to one point per month). For "indexed to 100" mode, divide
  // every observation by its series' first observation × 100, so both lines
  // share the [100, …] starting point and visual co-movement is honest.
  const data = useMemo(() => {
    const byMonth = new Map<
      string,
      { date: string; macro?: number; micro?: number }
    >()
    const macroBase = series[0]?.value
    const secondaryBase = secondarySeries[0]?.value
    series.forEach((p) => {
      const key = p.date.slice(0, 7)
      const v = indexed && macroBase ? (p.value / macroBase) * 100 : p.value
      byMonth.set(key, { ...(byMonth.get(key) ?? { date: p.date }), macro: v })
    })
    secondarySeries.forEach((p) => {
      const key = p.date.slice(0, 7)
      const v = indexed && secondaryBase ? (p.value / secondaryBase) * 100 : p.value
      byMonth.set(key, { ...(byMonth.get(key) ?? { date: p.date }), micro: v })
    })
    return Array.from(byMonth.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    )
  }, [series, secondarySeries, indexed])

  const macroLast = series[series.length - 1]
  const secondaryLast = secondarySeries[secondarySeries.length - 1]
  const anchorCode = microSeries[0]?.anchor_code
  const activeSegmentCount = Object.values(kpiSegment).filter(Boolean).length

  return (
    <Card padding="md">
      <div className="mb-3 flex items-center justify-between gap-3">
        <SectionMarker
          number="SD1"
          title="Historic Trends — Macro × Micro (real + synthetic-anchored)"
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <input
              type="checkbox"
              className="h-3 w-3"
              checked={indexed}
              onChange={(e) => setIndexed(e.target.checked)}
            />
            Indexed to 100
          </label>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2 w-3 rounded-sm" style={{ background: "hsl(var(--primary))" }} />
          <span className="text-muted-foreground">Macro</span>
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
        <div className="flex items-center gap-2">
          <span className="inline-block h-2 w-3 rounded-sm bg-amber-500" />
          {/* KPI ↔ KRI source toggle (retail vertical only). KPIs carry richer
              segmented observations and a stronger parent-level signal; KRIs
              are per-product. Either way, the second line on the chart is the
              metric the user picked here. */}
          {kpiAvailable ? (
            <div className="inline-flex rounded-md border border-border overflow-hidden">
              <button
                onClick={() => setMetricSource("kri")}
                className={cn(
                  "px-2 py-1 text-[10px] font-semibold",
                  metricSource === "kri"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                KRI
              </button>
              <button
                onClick={() => setMetricSource("kpi")}
                className={cn(
                  "px-2 py-1 text-[10px] font-semibold",
                  metricSource === "kpi"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                KPI
              </button>
            </div>
          ) : (
            <span className="text-muted-foreground">Micro</span>
          )}
          {metricSource === "kpi" ? (
            <select
              className="rounded-md border border-border bg-background px-2 py-1 text-xs"
              value={kpiSlug}
              onChange={(e) => setKpiSlug(e.target.value)}
            >
              {(kpiCatalogue?.kpis ?? []).map((k) => (
                <option key={k.slug} value={k.slug}>
                  {k.name}
                </option>
              ))}
            </select>
          ) : (
            <select
              className="rounded-md border border-border bg-background px-2 py-1 text-xs"
              value={microSlug}
              onChange={(e) => setMicroSlug(e.target.value)}
            >
              {micros.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
            <XAxis
              dataKey="date"
              tick={{ fontSize: 10 }}
              tickFormatter={(d) => d.slice(0, 7)}
              minTickGap={40}
            />
            <YAxis
              yAxisId="left"
              tick={{ fontSize: 10, fill: "hsl(var(--primary))" }}
              domain={["auto", "auto"]}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={{ fontSize: 10, fill: "rgb(245, 158, 11)" }}
              domain={["auto", "auto"]}
            />
            <Tooltip
              contentStyle={{ fontSize: 12 }}
              formatter={(v: any, name: string) => [
                fmtNumber(Number(v), 4),
                name === "macro"
                  ? macroMeta?.name
                  : metricSource === "kpi"
                    ? kpiMeta?.name ?? "KPI"
                    : microMeta?.name ?? "Micro",
              ]}
            />
            <Line
              yAxisId="left"
              type="monotone"
              dataKey="macro"
              stroke="hsl(var(--primary))"
              dot={false}
              strokeWidth={1.5}
              connectNulls
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="micro"
              stroke="rgb(245, 158, 11)"
              dot={false}
              strokeWidth={1.5}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-2 grid grid-cols-1 gap-1 text-[10px] text-muted-foreground sm:grid-cols-2">
        <div>
          <span className="font-medium text-foreground/80">Macro:</span>{" "}
          {series.length} obs · latest {macroLast?.date} ={" "}
          {macroLast ? fmtNumber(macroLast.value, 4) : "—"} {macroMeta?.unit}
        </div>
        <div>
          <span className="font-medium text-foreground/80">
            {metricSource === "kpi" ? "KPI" : "Micro"}:
          </span>{" "}
          {secondarySeries.length > 0 ? (
            <>
              {secondarySeries.length} obs · latest {secondaryLast?.date} ={" "}
              {secondaryLast ? fmtNumber(secondaryLast.value, 4) : "—"}{" "}
              {metricSource === "kpi"
                ? kpiMeta?.unit === "percent"
                  ? "%"
                  : kpiMeta?.unit ?? ""
                : microMeta?.baseline_unit}
              {metricSource === "kri" && anchorCode && (
                <span className="ml-1 italic">· synthetic-anchored to {anchorCode}</span>
              )}
              {metricSource === "kpi" && activeSegmentCount > 0 && (
                <span className="ml-1 italic">
                  · segment: {activeSegmentCount} dim
                  {activeSegmentCount === 1 ? "" : "s"} active
                </span>
              )}
              {metricSource === "kpi" && activeSegmentCount === 0 && (
                <span className="ml-1 italic">· book-level aggregate</span>
              )}
            </>
          ) : (
            <span className="italic">
              {metricSource === "kpi"
                ? "no observations for this segment"
                : "no series available (anchor not persisted — see SD2.2 driver chain)"}
            </span>
          )}
        </div>
      </div>
      {macroMeta?.description && (
        <div className="mt-2 text-[11px] text-muted-foreground/80">{macroMeta.description}</div>
      )}
    </Card>
  )
}

// ---------------------------------------------------------------------------
// S2 — Macro Forecast & Shock Trajectory
// Shows, for one macro at a time (SD1 pattern):
//   • Solid line — observed history (last 24 months)
//   • Dotted line — baseline forecast (12M, from /macro/variables/{code}/forecast)
//   • Muted area  — 80% confidence band around the central forecast
//   • Colored dotted line — shocked trajectory, lifted directly from
//     result.macro_results_json[code] when a shock has been run. No
//     simulator-extension needed; the existing run already emits per-month
//     macro values.
// Source attribution chip names the model (e.g. ARIMA(1,1,1) v1, SARIMA, RWD)
// so the user can judge credibility at a glance.
// ---------------------------------------------------------------------------

function MacroForecastPanel() {
  const variables = useMacroShockStore((s) => s.variables)
  const forecasts = useMacroShockStore((s) => s.forecasts)
  const fetchForecast = useMacroShockStore((s) => s.fetchForecast)
  const result = useMacroShockStore((s) => s.result)
  const shocks = useMacroShockStore((s) => s.shocks)

  // Default the selector to whatever the user has shocked first (most
  // relevant), otherwise fall back to usd_zar (universal benchmark).
  const firstShocked = Object.keys(shocks)[0] ?? null
  const [code, setCode] = useState<string>(firstShocked ?? "usd_zar")

  // When the user sets a new shock, jump the panel to that macro — they
  // probably want to see its trajectory immediately.
  useEffect(() => {
    if (firstShocked && !shocks[code]) {
      setCode(firstShocked)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstShocked])

  useEffect(() => {
    if (code) fetchForecast(code)
  }, [code, fetchForecast])

  const fc = forecasts[code]
  const varMeta = variables.find((v) => v.code === code)
  const shockedPoints = result?.macro_results_json?.[code] ?? null
  const shockApplied = shocks[code]

  // Merge history + baseline-forecast + shocked-trajectory into one
  // dataset keyed by date string. Recharts will skip missing series
  // automatically because we `connectNulls={false}`.
  const data = useMemo(() => {
    if (!fc) return []
    type Row = {
      date: string
      hist?: number
      // Nowcast bridges last_obs → today (dashed grey, no CI band).
      nowcast?: number
      // Baseline forecast: today → today + horizon (dotted + CI band).
      central?: number
      lo?: number
      hi?: number
      shocked?: number
    }
    const byDate = new Map<string, Row>()
    // History
    fc.history.forEach((p) => {
      byDate.set(p.date, { date: p.date, hist: p.value })
    })
    // Nowcast — model-fitted bridge from last_obs+1 to today.
    fc.nowcast?.forEach((p) => {
      const existing = byDate.get(p.horizon_month) ?? { date: p.horizon_month }
      byDate.set(p.horizon_month, {
        ...existing,
        nowcast: p.central,
      })
    })
    // Baseline forecast — today + 1 onward.
    fc.baseline_forecast.forEach((p) => {
      const existing = byDate.get(p.horizon_month) ?? { date: p.horizon_month }
      byDate.set(p.horizon_month, {
        ...existing,
        central: p.central,
        lo: p.lo_80,
        hi: p.hi_80,
      })
    })
    // Visual continuity — let the nowcast line start at the last
    // observed value (so it picks up where the solid line ends), and
    // let the forecast line start at the LAST point we have before
    // "today" (the last nowcast point if any, else the last history
    // value). This keeps the three segments visually connected.
    const lastHist = fc.history[fc.history.length - 1]
    if (lastHist && (fc.nowcast?.length ?? 0) > 0) {
      const anchor = byDate.get(lastHist.date) ?? { date: lastHist.date, hist: lastHist.value }
      byDate.set(lastHist.date, { ...anchor, nowcast: lastHist.value })
    }
    const lastNowcast = fc.nowcast?.[fc.nowcast.length - 1]
    const bridgeAnchor = lastNowcast
      ? { date: lastNowcast.horizon_month, value: lastNowcast.central }
      : lastHist
        ? { date: lastHist.date, value: lastHist.value }
        : null
    if (bridgeAnchor) {
      const anchor = byDate.get(bridgeAnchor.date) ?? { date: bridgeAnchor.date }
      byDate.set(bridgeAnchor.date, {
        ...anchor,
        central: bridgeAnchor.value,
        lo: bridgeAnchor.value,
        hi: bridgeAnchor.value,
        shocked: bridgeAnchor.value,
      })
    }
    // Shocked trajectory — 12 monthly anchor dates from the API.
    const anchors = fc.monthly_anchors ?? []
    if (shockedPoints && anchors.length > 0) {
      shockedPoints.forEach((sp, i) => {
        const horizonDate = anchors[i]
        if (!horizonDate) return
        const existing = byDate.get(horizonDate) ?? { date: horizonDate }
        byDate.set(horizonDate, { ...existing, shocked: sp.v })
      })
    }

    // Linearly interpolate central/lo/hi at every row that falls INSIDE
    // the forecast horizon but isn't itself a forecast point. Without
    // this, quarterly-cadence forecasts (only 4 points spread across 9
    // months) produce a band that breaks at every monthly anchor or
    // shock date in between, leaving the CI band invisible. Daily
    // forecasts (252 points) already have enough density that this
    // loop is a near no-op.
    const fcSorted = [...fc.baseline_forecast].sort((a, b) =>
      a.horizon_month.localeCompare(b.horizon_month)
    )
    if (fcSorted.length > 0) {
      // Build a list of "knots" — known {date, central, lo, hi} points
      // used as interpolation endpoints. The bridge anchor (last hist /
      // nowcast value) is included so the band starts cleanly at the
      // boundary with zero width and grows toward the first forecast.
      type Knot = { date: string; central: number; lo: number; hi: number }
      const knots: Knot[] = []
      if (bridgeAnchor) {
        knots.push({
          date: bridgeAnchor.date,
          central: bridgeAnchor.value,
          lo: bridgeAnchor.value,
          hi: bridgeAnchor.value,
        })
      }
      fcSorted.forEach((p) =>
        knots.push({
          date: p.horizon_month,
          central: p.central,
          lo: p.lo_80,
          hi: p.hi_80,
        })
      )
      knots.sort((a, b) => a.date.localeCompare(b.date))

      const firstKnot = knots[0].date
      const lastKnot = knots[knots.length - 1].date

      byDate.forEach((row, dateStr) => {
        if (dateStr < firstKnot || dateStr > lastKnot) return
        if (row.central != null) return
        // Find the surrounding knots
        let left: Knot | null = null
        let right: Knot | null = null
        for (const k of knots) {
          if (k.date <= dateStr) left = k
          else {
            right = k
            break
          }
        }
        if (!left || !right) return
        const lt = new Date(left.date).getTime()
        const rt = new Date(right.date).getTime()
        const t = rt === lt ? 0 : (new Date(dateStr).getTime() - lt) / (rt - lt)
        row.central = left.central + t * (right.central - left.central)
        row.lo = left.lo + t * (right.lo - left.lo)
        row.hi = left.hi + t * (right.hi - left.hi)
      })
    }

    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date))
  }, [fc, shockedPoints])

  // Anchor for the "today" reference line — calendar today, NOT the last
  // history point. Quarterly / stale macros have a real gap between
  // their last observation and "right now"; the reference line should
  // sit at the wall-clock date so the visual story is honest.
  const todayAnchor = new Date().toISOString().slice(0, 10)

  // Days since the most recent observation. Used to surface a "data is
  // N months old" chip when the last observed point is materially stale
  // relative to today.
  const lastHistDate = fc?.history[fc.history.length - 1]?.date ?? null
  const stalenessDays = useMemo(() => {
    if (!lastHistDate) return null
    const last = new Date(lastHistDate)
    const today = new Date()
    return Math.round((today.getTime() - last.getTime()) / 86_400_000)
  }, [lastHistDate])

  // Shocked vs baseline delta at the +12M horizon. With variable cadence
  // we can't just take data[last]; we explicitly pick the last monthly
  // anchor's shocked value and the closest baseline_forecast central.
  const lastAnchor = fc?.monthly_anchors?.[fc.monthly_anchors.length - 1] ?? null
  const horizonShocked = lastAnchor
    ? data.find((r) => r.date === lastAnchor)?.shocked ?? null
    : null
  const horizonCentral = (() => {
    if (!fc || fc.baseline_forecast.length === 0) return null
    // The baseline central path covers the forecast horizon at its own
    // cadence; pick the central value at or closest-before the last
    // monthly anchor so the headline reflects the same horizon as the
    // shocked trajectory.
    const target = lastAnchor
    if (!target) return fc.baseline_forecast[fc.baseline_forecast.length - 1].central
    let best = fc.baseline_forecast[0]
    for (const p of fc.baseline_forecast) {
      if (p.horizon_month <= target) best = p
      else break
    }
    return best.central
  })()
  const horizonDelta =
    horizonShocked != null && horizonCentral != null
      ? horizonShocked - horizonCentral
      : null
  const horizonDeltaPct =
    horizonDelta != null && horizonCentral
      ? (horizonDelta / horizonCentral) * 100
      : null
  // Direction colouring uses the same MACRO_DIRECTION_MAP we built for
  // the Impact Analysis viz so the semantics line up.
  const direction = MACRO_DIRECTION_MAP[code] ?? "higher_is_worse"
  const harmful =
    horizonDeltaPct != null ? isHarmfulMove(horizonDeltaPct, direction) : null

  return (
    <Card padding="md">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <SectionMarker
          number="S2"
          title="Macro Forecast & Shock Trajectory"
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <div className="flex items-center gap-2 text-[11px]">
          <span className="text-muted-foreground">Macro</span>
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
      </div>

      {/* Headline strip — current → +12M forecast → shock impact */}
      {fc && fc.baseline_forecast.length > 0 && (
        <div className="mb-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 rounded-md border border-border bg-muted/20 px-3 py-2 text-xs">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Current</span>{" "}
            <span className="font-semibold tabular-nums">
              {fmtNumber(fc.history[fc.history.length - 1]?.value ?? 0, 3)}
            </span>{" "}
            <span className="text-[10px] text-muted-foreground">{fc.unit}</span>
            {/* Surface a staleness chip when the latest observation is
                materially older than today. Threshold is generous (45d)
                so daily macros — where weekend gaps + occasional non-
                trading days are normal — don't trigger needlessly. */}
            {stalenessDays != null && stalenessDays > 45 && (
              <span
                className="ml-2 inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-medium text-amber-700 dark:text-amber-400 align-middle"
                title={`Latest observation: ${lastHistDate ?? "—"}`}
              >
                data {Math.round(stalenessDays / 30)}mo old
              </span>
            )}
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">+12M forecast</span>{" "}
            <span className="font-semibold tabular-nums">
              {horizonCentral != null ? fmtNumber(horizonCentral, 3) : "—"}
            </span>{" "}
            {fc.baseline_forecast.length > 0 && (
              <span className="text-[10px] text-muted-foreground">
                ±{fmtNumber(
                  (fc.baseline_forecast[fc.baseline_forecast.length - 1].hi_80 -
                    fc.baseline_forecast[fc.baseline_forecast.length - 1].lo_80) /
                    2,
                  2,
                )}{" "}
                (80% CI)
              </span>
            )}
          </div>
          {shockApplied != null && horizonDelta != null && (
            <div>
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Shock impact at +12M</span>{" "}
              <span
                className={cn(
                  "font-semibold tabular-nums",
                  harmful === null
                    ? "text-foreground"
                    : harmful
                      ? "text-red-500"
                      : "text-emerald-500",
                )}
              >
                {horizonDelta > 0 ? "+" : ""}
                {fmtNumber(horizonDelta, 3)}
              </span>{" "}
              {horizonDeltaPct != null && (
                <span className="text-[10px] text-muted-foreground">
                  ({horizonDeltaPct > 0 ? "+" : ""}
                  {horizonDeltaPct.toFixed(1)}%)
                </span>
              )}
            </div>
          )}
          {fc.source_ref && (
            <div className="ml-auto">
              <span
                className="rounded-full border border-border bg-card px-2 py-0.5 text-[10px] text-muted-foreground"
                title={`Forecast generated ${fc.forecast_generated_at ?? "—"}`}
              >
                {fc.source_ref}
              </span>
            </div>
          )}
        </div>
      )}

      <div className="h-72 w-full">
        {!fc ? (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
            Loading forecast…
          </div>
        ) : fc.baseline_forecast.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
            No forecast available for {fc.name}. Run{" "}
            <code className="mx-1 rounded bg-muted px-1 py-0.5 text-[10px]">
              python -m app.scripts.regenerate_forecasts
            </code>{" "}
            to populate.
          </div>
        ) : (
          <ResponsiveContainer>
            <ComposedChart data={data} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
              <XAxis
                dataKey="date"
                tick={{ fontSize: 10 }}
                tickFormatter={(d) => d.slice(0, 7)}
                minTickGap={40}
              />
              <YAxis tick={{ fontSize: 10 }} domain={["auto", "auto"]} />
              <Tooltip
                contentStyle={{ fontSize: 12 }}
                formatter={(v: any, name: string) => {
                  if (v == null) return ["—", name]
                  const label =
                    name === "hist"
                      ? "Observed"
                      : name === "nowcast"
                        ? "Nowcast (model)"
                        : name === "central"
                          ? "Forecast (central)"
                          : name === "shocked"
                            ? "Shocked"
                            : name === "hi"
                              ? "Forecast hi (80%)"
                              : name === "lo"
                                ? "Forecast lo (80%)"
                                : name
                  return [fmtNumber(Number(v), 3), label]
                }}
              />
              {todayAnchor && (
                <ReferenceLine
                  x={todayAnchor}
                  stroke="hsl(var(--muted-foreground))"
                  strokeDasharray="2 3"
                  strokeOpacity={0.45}
                  label={{
                    value: "today",
                    position: "top",
                    fontSize: 9,
                    fill: "hsl(var(--muted-foreground))",
                  }}
                />
              )}
              {/* 80% CI band — faint, de-emphasised, so it informs without
                  dominating. Area filled between lo and hi by stacking. */}
              <Area
                type="monotone"
                dataKey="lo"
                stroke="none"
                fill="hsl(var(--primary))"
                fillOpacity={0.0}
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="hi"
                stroke="none"
                fill="hsl(var(--primary))"
                fillOpacity={0.08}
                isAnimationActive={false}
              />
              {/* Solid history */}
              <Line
                type="monotone"
                dataKey="hist"
                stroke="hsl(var(--primary))"
                strokeWidth={1.75}
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
              {/* Nowcast — model-fitted bridge from last_obs to today.
                  Dashed grey, no CI band — visually distinct from
                  observed history (solid) and forecast (dotted primary
                  with CI). */}
              <Line
                type="monotone"
                dataKey="nowcast"
                stroke="hsl(var(--muted-foreground))"
                strokeWidth={1.5}
                strokeDasharray="3 4"
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
              {/* Dotted baseline forecast central */}
              <Line
                type="monotone"
                dataKey="central"
                stroke="hsl(var(--primary))"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
              {/* Shocked trajectory — only renders when a shock is active.
                  Dots on each monthly anchor are essential: for macros where
                  the shock barely propagates (apex-of-cascade macros like
                  Brent, or low-elasticity targets), the line overlaps the
                  baseline almost exactly. The dots make the model's
                  computed values visible even in that case. */}
              {shockedPoints && (
                <Line
                  type="monotone"
                  dataKey="shocked"
                  stroke={harmful ? "#ef4444" : "#10b981"}
                  strokeWidth={1.75}
                  strokeDasharray="5 2"
                  dot={{
                    r: 2.5,
                    fill: harmful ? "#ef4444" : "#10b981",
                    stroke: "none",
                  }}
                  activeDot={{ r: 4 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Legend + caveat strip */}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span
            className="inline-block h-0.5 w-4 rounded-sm"
            style={{ background: "hsl(var(--primary))" }}
          />
          History
        </span>
        {(fc?.nowcast?.length ?? 0) > 0 && (
          <span className="inline-flex items-center gap-1">
            <span
              className="inline-block h-0.5 w-4 rounded-sm"
              style={{
                background:
                  "linear-gradient(to right, hsl(var(--muted-foreground)) 50%, transparent 50%)",
                backgroundSize: "5px 100%",
              }}
            />
            Nowcast (model bridge to today)
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <span
            className="inline-block h-0.5 w-4 rounded-sm"
            style={{
              background:
                "linear-gradient(to right, hsl(var(--primary)) 50%, transparent 50%)",
              backgroundSize: "6px 100%",
            }}
          />
          Baseline forecast (central + 80% CI band)
        </span>
        {shockedPoints && (
          <span className="inline-flex items-center gap-1">
            <span
              className="inline-block h-0.5 w-4 rounded-sm"
              style={{
                background: harmful
                  ? "linear-gradient(to right, #ef4444 50%, transparent 50%)"
                  : "linear-gradient(to right, #10b981 50%, transparent 50%)",
                backgroundSize: "7px 100%",
              }}
            />
            Shocked trajectory ({harmful ? "harmful" : "favourable"})
          </span>
        )}
        {fc?.source_ref && (
          <span className="ml-auto italic">
            Forecasts are model-based and meant to anchor scenario thinking, not
            replace official projections.
          </span>
        )}
      </div>

      {varMeta?.description && (
        <div className="mt-2 text-[11px] text-muted-foreground/80">{varMeta.description}</div>
      )}
    </Card>
  )
}

function ElasticityPanel() {
  const links = useMacroShockStore((s) => s.links)
  const [open, setOpen] = useState(false)
  return (
    <Card padding="md">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between text-left"
      >
        <SectionMarker
          number="SD2.1"
          title="Methodology — Macro Elasticity Matrix (curated vs OLS-fitted)"
        />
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
  )
}

// ---------------------------------------------------------------------------
// SD2.2 — Macro to Micro Elasticity Matrix.
// Mirrors ElasticityPanel but the target is a domain micro-variable.
// ---------------------------------------------------------------------------

function MicroElasticityPanel() {
  const microLinks = useMacroShockStore((s) => s.microLinks)
  const [open, setOpen] = useState(false)

  // Sort by business_line then driver_code for a tidy read.
  const sorted = [...microLinks].sort((a, b) => {
    const byBl = (a.business_line ?? "").localeCompare(b.business_line ?? "")
    if (byBl !== 0) return byBl
    return a.driver_code.localeCompare(b.driver_code)
  })

  return (
    <Card padding="md">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between text-left"
      >
        <SectionMarker
          number="SD2.2"
          title="Methodology — Macro to Business Impact Matrix (curated vs OLS-fitted)"
        />
        {open ? (
          <ChevronUp className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        )}
      </button>
      {open && sorted.length === 0 && (
        <div className="mt-4 rounded-md border border-dashed border-border bg-muted/30 px-4 py-6 text-center text-xs text-muted-foreground">
          No macro→micro links available. Confirm <code>/macro/micro-links</code> is reachable
          and the seed migration has populated <code>macro_micro_links</code>.
        </div>
      )}
      {open && sorted.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-2 pr-3 text-left font-medium">Macro → Micro</th>
                <th className="py-2 px-2 text-left font-medium">Business line</th>
                <th className="py-2 px-2 text-right font-medium">Curated</th>
                <th className="py-2 px-2 text-right font-medium">Fitted</th>
                <th className="py-2 px-2 text-right font-medium">R²</th>
                <th className="py-2 px-2 text-right font-medium">n</th>
                <th className="py-2 px-2 text-right font-medium">Lag (M)</th>
                <th className="py-2 pl-2 text-left font-medium">Rationale</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((l, i) => (
                <tr key={i} className="border-b border-border/40">
                  <td className="py-1.5 pr-3 text-xs">
                    <span className="font-medium">{l.driver_code}</span>
                    <span className="mx-1 text-muted-foreground">→</span>
                    <span title={l.micro_name}>{l.micro_slug}</span>
                  </td>
                  <td className="px-2 py-1.5 text-[11px] text-muted-foreground">
                    {l.business_line ?? "—"}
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
  )
}

// ---------------------------------------------------------------------------
// Phase 2 — LLM Narrative panel
// ---------------------------------------------------------------------------

function NarrativePanel() {
  const result = useMacroShockStore((s) => s.result)
  if (!result?.narrative) return null
  let parsed: NarrativeBlock | null = null
  try {
    parsed = JSON.parse(result.narrative)
  } catch {
    return null
  }
  if (!parsed) return null

  return (
    <Card padding="md" className="border-l-4 border-l-primary">
      <CardHeader>
        <SectionMarker
          number="S6"
          title="CRO Narrative — generated from this run"
          icon={<MessageSquare className="h-4 w-4" />}
        />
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
  )
}

// ---------------------------------------------------------------------------
// Phase 2 — Custom 3-column cascade flow (replaces recharts Sankey)
// ---------------------------------------------------------------------------

interface FlowNode {
  key: string        // unique within the column
  name: string       // display label
  delta_pct: number | null
  kri_status: string | null
  group?: string     // sub-grouping (insurance category)
  direction: "higher_is_better" | "higher_is_worse"
}

interface FlowEdge {
  sourceKey: string
  targetKey: string
  magnitude: number  // |contribution|
  elasticity: number
  lag_months: number
  rationale?: string | null
  signPositive: boolean // direction of source delta — kept for legacy
  // True iff the contribution drags the TARGET in its harmful direction.
  // This is what edge colour and label tone should key off, not signPositive.
  harmful: boolean
}

const MICRO_NAME_MAP: Record<string, string> = {
  // Insurance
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
  // Retail banking — mortgage
  mortgage_npl_ratio: "Mortgage NPL",
  mortgage_arrears_90d: "Mortgage 90d Arrears",
  mortgage_ltv_migration: "Mortgage LTV>90% Share",
  mortgage_ecl_coverage: "Mortgage ECL Coverage",
  mortgage_approval_rate: "Mortgage Approval Rate",
  mortgage_pti: "Mortgage PTI",
  // Retail banking — vehicle
  vehicle_npl_ratio: "Vehicle NPL",
  vehicle_arrears_30d: "Vehicle 30d Arrears",
  vehicle_write_off_ratio: "Vehicle Write-off",
  vehicle_approval_rate: "Vehicle Approval Rate",
  // Retail banking — unsecured
  unsecured_npl_ratio: "Unsecured NPL",
  unsecured_dsti: "DSTI",
  unsecured_balance_growth: "Unsecured Balance Growth",
  unsecured_approval_rate: "Personal Loan Approval",
  // Retail banking — card
  card_npl_ratio: "Card NPL",
  card_revolver_rate: "Card Revolver Rate",
  card_spend_velocity: "Card Spend Velocity",
  card_approval_rate: "Card Approval Rate",
}

const MACRO_NAME_MAP: Record<string, string> = {
  // Shared / global
  brent_crude: "Brent Crude",
  usd_zar: "USD/ZAR",
  gpr_index: "GPR Index",
  global_reins_index: "Reinsurance Pricing",
  // SA macro
  sa_cpi_yoy: "SA CPI YoY",
  sa_repo_rate: "SARB Repo",
  sarb_repo: "SARB Repo",
  sa_10y_bond_yield: "SA 10Y Yield",
  jse_allshare: "JSE All-Share",
  jse_insurance: "JSE Insurance",
  sa_unemployment: "SA Unemployment",
  sa_fuel_pump_price: "Fuel Pump Price",
  sa_house_price_index: "SA House Prices",
}

const CATEGORY_ORDER = [
  // Insurance
  "short_term_motor",
  "short_term_property",
  "life",
  "investments",
  "cross_cutting",
  // Retail banking
  "mortgage",
  "vehicle",
  "unsecured",
  "card",
]

// Each macro is permanently assigned to one of 4 themed columns.
// This respects the actual causal hierarchy:
//   col 0 = Trigger / apex shock (GPR is the parent of Brent + ZAR + Reins)
//   col 1 = Global Markets
//   col 2 = SA Macro (real economy + financial)
//   col 3 = ABSA Insurance KRIs (grouped by business line within the column)
const MACRO_COLUMN_INDEX: Record<string, number> = {
  // Apex / global trigger
  gpr_index: 0,
  // Global markets
  brent_crude: 1,
  usd_zar: 1,
  global_reins_index: 1,
  // SA macro — insurance
  sa_fuel_pump_price: 2,
  sa_cpi_yoy: 2,
  sa_unemployment: 2,
  sa_repo_rate: 2,
  sa_10y_bond_yield: 2,
  jse_allshare: 2,
  jse_insurance: 2,
  // SA macro — retail banking
  sarb_repo: 2,
  sa_house_price_index: 2,
}

const COLUMN_META = [
  { title: "Trigger", hint: "Apex shock" },
  { title: "Global Markets", hint: "Worldwide transmission" },
  { title: "SA Macro", hint: "Real economy + financial" },
  { title: "Downstream KRIs", hint: "Downstream impact" },
]

// ---------------------------------------------------------------------------
// Phase 2 v3 — Impact Analysis (col 3 = Downstream KRIs grouped by business line)
// ---------------------------------------------------------------------------

const KRI_ORDER: Record<string, number> = { red: 0, amber: 1, green: 2, unknown: 3 }

function ImpactAnalysisView() {
  const result = useMacroShockStore((s) => s.result)
  const variables = useMacroShockStore((s) => s.variables)
  const micros = useMacroShockStore((s) => s.micros)
  const [openSlug, setOpenSlug] = useState<string | null>(null)

  const microMeta = useMemo(() => {
    const m: Record<string, InsuranceMicroVariable> = {}
    micros.forEach((mi) => (m[mi.slug] = mi))
    return m
  }, [micros])

  const macroMeta = useMemo(() => {
    const m: Record<string, MacroVariable> = {}
    variables.forEach((v) => (m[v.code] = v))
    return m
  }, [variables])

  if (!result) return null

  // Build the breached/affected list, sorted red→amber→green by abs(delta)
  const rows = Object.entries(result.micro_results_json)
    .map(([slug, points]) => {
      const last = points[points.length - 1]
      return { slug, last, meta: microMeta[slug] }
    })
    .sort((a, b) => {
      const ra = KRI_ORDER[a.last.kri_status ?? "unknown"]
      const rb = KRI_ORDER[b.last.kri_status ?? "unknown"]
      if (ra !== rb) return ra - rb
      return Math.abs(b.last.delta_pct) - Math.abs(a.last.delta_pct)
    })

  // Auto-open the worst KRI on first render after a run
  useEffect(() => {
    if (rows.length > 0 && openSlug === null) {
      const firstWorst = rows.find(
        (r) => r.last.kri_status === "red" || r.last.kri_status === "amber"
      )
      if (firstWorst) setOpenSlug(firstWorst.slug)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result?.id])

  const breachedCount = rows.filter(
    (r) => r.last.kri_status === "red" || r.last.kri_status === "amber"
  ).length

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
  )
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
  slug: string
  last: PeriodPoint
  meta?: InsuranceMicroVariable
  open: boolean
  onToggle: () => void
  macroMeta: Record<string, MacroVariable>
  microMeta: Record<string, InsuranceMicroVariable>
}) {
  const kri = last.kri_status ?? "unknown"
  const accent =
    kri === "red"
      ? "border-l-red-500"
      : kri === "amber"
        ? "border-l-amber-500"
        : kri === "green"
          ? "border-l-emerald-500"
          : "border-l-muted-foreground/30"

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
          <span
            className={cn(
              "font-semibold tabular-nums",
              deltaToneDir(last.delta_pct, meta?.kri_direction)
            )}
          >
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
  )
}

interface TraceLayer {
  level: number
  nodes: Array<{
    key: string
    label: string
    delta_pct: number | null
    kri_status: string | null
    isMacro: boolean
    direction: "higher_is_better" | "higher_is_worse"
  }>
}

function TraceMiniGraph({
  target,
  macroMeta,
  microMeta,
}: {
  target: string
  macroMeta: Record<string, MacroVariable>
  microMeta: Record<string, InsuranceMicroVariable>
}) {
  const fetchTrace = useMacroShockStore((s) => s.fetchTrace)
  const result = useMacroShockStore((s) => s.result)
  const [trace, setTrace] = useState<SankeyData | null>(null)
  const [loading, setLoading] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const [edgePaths, setEdgePaths] = useState<
    Array<{ d: string; width: number; color: string; label: string; midX: number; midY: number }>
  >([])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetchTrace(target).then((data) => {
      if (!cancelled) {
        setTrace(data)
        setLoading(false)
      }
    })
    return () => {
      cancelled = true
    }
  }, [target, fetchTrace])

  // Compute layered layout from the trace subgraph
  const layers: TraceLayer[] = useMemo(() => {
    if (!trace) return []
    const targetIdx = trace.nodes.findIndex((n) => n.name === target)
    if (targetIdx < 0) return []

    // BFS backwards to assign levels (target = max level)
    const incomingByIdx = new Map<number, number[]>()
    trace.links.forEach((l) => {
      const arr = incomingByIdx.get(l.target) ?? []
      arr.push(l.source)
      incomingByIdx.set(l.target, arr)
    })

    const level = new Map<number, number>()
    level.set(targetIdx, 0)
    const queue = [targetIdx]
    while (queue.length) {
      const cur = queue.shift()!
      const curLvl = level.get(cur)!;
      (incomingByIdx.get(cur) ?? []).forEach((parent) => {
        const newLvl = curLvl + 1
        if (!level.has(parent) || level.get(parent)! < newLvl) {
          level.set(parent, newLvl)
          queue.push(parent)
        }
      })
    }

    // Group by level (target is rightmost = level 0; roots are leftmost = max level)
    const maxLvl = Math.max(...Array.from(level.values()))
    const out: TraceLayer[] = []
    for (let l = maxLvl; l >= 0; l--) {
      const nodesAtLevel = Array.from(level.entries())
        .filter(([_, v]) => v === l)
        .map(([idx]) => {
          const n = trace.nodes[idx]
          const isMacro = n.tier !== 3
          const label = isMacro
            ? MACRO_NAME_MAP[n.name] ?? n.name
            : MICRO_NAME_MAP[n.name] ?? n.name
          const direction: "higher_is_better" | "higher_is_worse" = isMacro
            ? MACRO_DIRECTION_MAP[n.name] ?? "higher_is_worse"
            : normalizeDirection(microMeta[n.name]?.kri_direction)
          return {
            key: n.name,
            label,
            delta_pct: n.delta_pct,
            kri_status: n.kri_status,
            isMacro,
            direction,
          }
        })
        .sort((a, b) => Math.abs(b.delta_pct ?? 0) - Math.abs(a.delta_pct ?? 0))
      if (nodesAtLevel.length > 0) out.push({ level: maxLvl - l, nodes: nodesAtLevel })
    }
    return out
  }, [trace, target, microMeta])

  // Stable per-node short identifiers (M1, M2... for macros; K1, K2... for
  // micros). Used as compact references in the Drivers list so we don't have
  // to repeat long names inside each downstream card. Outcome card (rightmost
  // layer) gets no ID — it IS the focus of the view.
  const nodeIds = useMemo(() => {
    const ids = new Map<string, string>()
    if (layers.length === 0) return ids
    const outcomeLayerIdx = layers.length - 1
    let mCounter = 0
    let kCounter = 0
    layers.forEach((layer, li) => {
      if (li === outcomeLayerIdx) return
      layer.nodes.forEach((n) => {
        if (n.isMacro) {
          mCounter += 1
          ids.set(n.key, `M${mCounter}`)
        } else {
          kCounter += 1
          ids.set(n.key, `K${kCounter}`)
        }
      })
    })
    return ids
  }, [layers])

  // Pre-compute incoming-edge attribution per node: which drivers fed into
  // each target with what elasticity / lag / signed contribution. Rendered
  // inside each target card so labels never crowd the arrows.
  const incomingByTarget = useMemo(() => {
    const map = new Map<string, Array<{
      sourceKey: string
      sourceLabel: string
      elasticity: number
      lag_months: number
      contribution: number
    }>>()
    if (!trace) return map
    trace.links.forEach((l) => {
      const sName = trace.nodes[l.source]?.name
      const tName = trace.nodes[l.target]?.name
      if (!sName || !tName) return
      const srcDelta = trace.nodes[l.source]?.delta_pct ?? 0
      const contribution = srcDelta * l.elasticity
      const arr = map.get(tName) ?? []
      arr.push({
        sourceKey: sName,
        sourceLabel: MACRO_NAME_MAP[sName] ?? MICRO_NAME_MAP[sName] ?? sName,
        elasticity: l.elasticity,
        lag_months: l.lag_months,
        contribution,
      })
      // largest absolute contribution first
      arr.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
      map.set(tName, arr)
    })
    return map
  }, [trace])

  // Which source→target edges are the DOMINANT driver of their target?
  // Used to highlight the primary cascade path with a thicker, fully-opaque arrow.
  const dominantEdgeKeys = useMemo(() => {
    const set = new Set<string>()
    incomingByTarget.forEach((drivers, target) => {
      const top = drivers[0]
      if (top) set.add(`${top.sourceKey}→${target}`)
    })
    return set
  }, [incomingByTarget])

  useLayoutEffect(() => {
    if (!trace || layers.length === 0) return
    const container = containerRef.current
    if (!container) return

    const compute = () => {
      const containerBox = container.getBoundingClientRect()
      const paths: typeof edgePaths = []
      trace.links.forEach((l) => {
        const sName = trace.nodes[l.source]?.name
        const tName = trace.nodes[l.target]?.name
        if (!sName || !tName) return
        const sEl = cardRefs.current.get(sName)
        const tEl = cardRefs.current.get(tName)
        if (!sEl || !tEl) return
        const sb = sEl.getBoundingClientRect()
        const tb = tEl.getBoundingClientRect()
        const x1 = sb.right - containerBox.left
        const y1 = sb.top + sb.height / 2 - containerBox.top
        const x2 = tb.left - containerBox.left
        const y2 = tb.top + tb.height / 2 - containerBox.top
        const cx = (x1 + x2) / 2
        const d = `M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2},${y2}`
        const srcDelta = trace.nodes[l.source]?.delta_pct ?? 0
        const contribution = srcDelta * l.elasticity
        const magnitude = Math.abs(contribution)
        const isDominant = dominantEdgeKeys.has(`${sName}→${tName}`)
        // Direction-aware colouring: red iff this contribution drags the
        // target in its harmful direction. `contribution` is in target-space,
        // so we just ask "is this delta harmful for the target's direction?".
        const targetNode = trace.nodes[l.target]
        const targetIsMacro = targetNode?.tier !== 3
        const targetDirection = targetIsMacro
          ? MACRO_DIRECTION_MAP[tName] ?? "higher_is_worse"
          : normalizeDirection(microMeta[tName]?.kri_direction)
        const harmful = isHarmfulMove(contribution, targetDirection)
        // Arrows are now purely visual flow cues. Width still encodes
        // magnitude, but no on-arrow label competes with card content.
        const width = isDominant ? Math.max(2.5, 1.5 + Math.min(magnitude / 2, 5)) : 1.5
        paths.push({
          d,
          width,
          color: harmful ? "#ef4444" : "#10b981",
          label: "",  // labels now live in the target card's "Drivers" list
          midX: cx,
          midY: (y1 + y2) / 2,
        })
      })
      setEdgePaths(paths)
    }
    compute()
    const ro = new ResizeObserver(compute)
    ro.observe(container)
    return () => ro.disconnect()
  }, [trace, layers, dominantEdgeKeys])

  if (loading) {
    return <div className="text-xs text-muted-foreground">Loading trace…</div>
  }
  if (!trace || layers.length === 0) {
    return (
      <div className="text-xs text-muted-foreground">
        No upstream cause traced (no shock material enough to flow to this KRI).
      </div>
    )
  }

  const targetMeta = microMeta[target]

  // Compute top-2 direct contributors for the summary line
  const targetIdx = trace.nodes.findIndex((n) => n.name === target)
  const directContribs = trace.links
    .filter((l) => l.target === targetIdx)
    .map((l) => ({
      sourceName: trace.nodes[l.source].name,
      contribution: l.value,
      elasticity: l.elasticity,
    }))
    .sort((a, b) => b.contribution - a.contribution)
  const totalContrib = directContribs.reduce((sum, c) => sum + c.contribution, 0)

  return (
    <div ref={containerRef} className="relative overflow-x-auto">
      {/* SVG overlay for arrows */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        style={{ zIndex: 0 }}
      >
        {/* Pure visual flow cues — no arrowheads, no labels. Thin lines with
            rounded caps + opacity-encoded importance. The card content carries
            all numeric attribution; arrows only serve to trace the eye from
            one card to the next. */}
        {edgePaths.map((p, i) => {
          const isDominant = p.width >= 2.5
          // Subtle, rather than dominant. Even the "thick" dominant edge tops
          // out at 1.75px — the line is a hint, not a billboard.
          const w = isDominant ? 1.75 : 1
          const op = isDominant ? 0.65 : 0.25
          return (
            <path
              key={i}
              d={p.d}
              stroke={p.color}
              strokeWidth={w}
              strokeOpacity={op}
              strokeLinecap="round"
              fill="none"
            />
          )
        })}
        {/* Tiny terminator dot at the target end of each edge — softer than an
            arrowhead, still gives a sense of direction. Drawn only for dominant
            edges so the non-dominant connections stay quiet. */}
        {edgePaths.map((p, i) => {
          const isDominant = p.width >= 2.5
          if (!isDominant) return null
          // Extract end coordinates from the path's last "C…,Xend,Yend" segment.
          // Path format produced above: `M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2},${y2}`
          const m = p.d.match(/([-\d.]+),([-\d.]+)\s*$/)
          if (!m) return null
          const ex = parseFloat(m[1])
          const ey = parseFloat(m[2])
          return (
            <circle
              key={`dot-${i}`}
              cx={ex}
              cy={ey}
              r={2.5}
              fill={p.color}
              fillOpacity={0.65}
            />
          )
        })}
      </svg>

      <div
        className="relative z-10 grid gap-x-6 gap-y-2"
        style={{
          // Each layer gets at least 150px so values and deltas don't get
          // clipped on busy cascades. When the cascade has many layers the
          // outer wrapper scrolls horizontally rather than truncating content.
          gridTemplateColumns: `repeat(${layers.length}, minmax(150px, 1fr))`,
        }}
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
            <div className="space-y-2">
              {layer.nodes.map((n) => {
                const macroSeries = result?.macro_results_json?.[n.key]
                const microSeries = result?.micro_results_json?.[n.key]
                const series = macroSeries ?? microSeries ?? null
                const lastPoint = series && series.length > 0 ? series[series.length - 1] : null
                const baseline = lastPoint?.baseline ?? null
                const projected = lastPoint?.v ?? null
                const isOutcome = li === layers.length - 1
                const drivers = incomingByTarget.get(n.key) ?? []
                return (
                  <div
                    key={n.key}
                    ref={(el) => {
                      if (el) cardRefs.current.set(n.key, el)
                      else cardRefs.current.delete(n.key)
                    }}
                    className={cn(
                      "rounded-md border bg-background text-xs overflow-hidden",
                      isOutcome && "shadow-sm",
                      n.kri_status === "red" && "border-red-500/50 bg-red-500/5",
                      n.kri_status === "amber" && "border-amber-500/50 bg-amber-500/5",
                      n.kri_status === "green" && "border-emerald-500/50 bg-emerald-500/5",
                      !n.kri_status && "border-border"
                    )}
                  >
                    {/* Header — id badge + name + baseline → projected + delta */}
                    <div className={cn("px-2.5", isOutcome ? "py-2" : "py-1.5")}>
                      <div className="flex items-start gap-1.5">
                        {nodeIds.get(n.key) && (
                          <span
                            className={cn(
                              "mt-px shrink-0 rounded border px-1 py-px font-mono text-[9px] font-bold tracking-wider tabular-nums",
                              n.isMacro
                                ? "border-primary/30 bg-primary/10 text-primary"
                                : "border-indigo-400/30 bg-indigo-400/10 text-indigo-500 dark:text-indigo-300"
                            )}
                            aria-label={`identifier ${nodeIds.get(n.key)}`}
                          >
                            {nodeIds.get(n.key)}
                          </span>
                        )}
                        <div
                          className="min-w-0 flex-1 break-words font-medium leading-tight line-clamp-2"
                          title={n.label}
                        >
                          {n.label}
                        </div>
                      </div>
                      {baseline != null && projected != null ? (
                        <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                          <span className="text-[10px] text-muted-foreground tabular-nums">
                            {fmtNumber(baseline)}
                          </span>
                          <span className="text-[9px] text-muted-foreground">→</span>
                          <span
                            className={cn(
                              "tabular-nums font-bold",
                              isOutcome ? "text-base" : "text-xs",
                            )}
                          >
                            {fmtNumber(projected)}
                          </span>
                          {n.delta_pct != null && (
                            <span
                              className={cn(
                                // basis-full forces the delta onto its own line
                                // when the card is narrow, so values never get
                                // clipped. On wider cards `ml-auto` still pulls
                                // it to the right edge of the same row.
                                "ml-auto whitespace-nowrap text-[10px] font-semibold tabular-nums",
                                deltaToneDir(n.delta_pct, n.direction)
                              )}
                            >
                              {fmtDelta(n.delta_pct)}
                            </span>
                          )}
                        </div>
                      ) : (
                        n.delta_pct != null && (
                          <div
                            className={cn(
                              "text-[11px] font-semibold tabular-nums",
                              deltaToneDir(n.delta_pct, n.direction)
                            )}
                          >
                            {fmtDelta(n.delta_pct)}
                          </div>
                        )
                      )}
                    </div>

                    {/* Drivers — replaces the on-arrow labels. Lists every
                        upstream contributor for this card with its signed
                        contribution at horizon. */}
                    {drivers.length > 0 && (
                      <div className="border-t border-border/60 bg-muted/30 px-2.5 py-1.5">
                        <div className="mb-1 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Drivers
                        </div>
                        <ul className="space-y-0.5">
                          {drivers.map((d, i) => {
                            const isDom = i === 0 && drivers.length > 1
                            const sign = d.contribution > 0 ? "+" : ""
                            const driverId = nodeIds.get(d.sourceKey)
                            const isMacroDriver = !!(MACRO_NAME_MAP[d.sourceKey])
                            return (
                              <li
                                key={`${d.sourceKey}-${i}`}
                                className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px]"
                              >
                                {isDom ? (
                                  <span
                                    aria-label="dominant driver"
                                    className="text-[8px] leading-none text-amber-500"
                                  >
                                    ★
                                  </span>
                                ) : (
                                  <span className="w-2" aria-hidden="true" />
                                )}
                                {driverId ? (
                                  <span
                                    className={cn(
                                      "shrink-0 rounded border px-1 py-px font-mono text-[9px] font-bold tracking-wider tabular-nums",
                                      isMacroDriver
                                        ? "border-primary/30 bg-primary/10 text-primary"
                                        : "border-indigo-400/30 bg-indigo-400/10 text-indigo-500 dark:text-indigo-300"
                                    )}
                                    title={d.sourceLabel}
                                  >
                                    {driverId}
                                  </span>
                                ) : (
                                  <span
                                    className="min-w-0 flex-1 truncate text-foreground/80"
                                    title={d.sourceLabel}
                                  >
                                    {d.sourceLabel}
                                  </span>
                                )}
                                <span className="shrink-0 whitespace-nowrap tabular-nums text-muted-foreground text-[9px]">
                                  ×{d.elasticity}
                                  {d.lag_months ? ` · ${d.lag_months}M` : ""}
                                </span>
                                <span
                                  className={cn(
                                    // ml-auto keeps the pp value pinned to the
                                    // right edge of whichever line it ends up
                                    // on after wrapping.
                                    "ml-auto shrink-0 whitespace-nowrap tabular-nums font-semibold",
                                    // contribution is in TARGET-space (this card's metric).
                                    // Harmfulness is governed by the target's direction.
                                    deltaToneDir(d.contribution, n.direction)
                                  )}
                                >
                                  {sign}{d.contribution.toFixed(2)}pp
                                </span>
                              </li>
                            )
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Summary line */}
      {directContribs.length > 0 && totalContrib > 0 && (
        <div className="mt-3 rounded-md border border-border bg-card px-3 py-2 text-[11px]">
          <span className="font-semibold">Top driver: </span>
          {directContribs.slice(0, 2).map((c, i) => {
            const pct = ((c.contribution / totalContrib) * 100).toFixed(0)
            const name =
              MACRO_NAME_MAP[c.sourceName] ??
              MICRO_NAME_MAP[c.sourceName] ??
              c.sourceName
            return (
              <span key={i}>
                <span className="font-medium">{name}</span>{" "}
                <span className="text-muted-foreground">
                  ({c.contribution.toFixed(2)}pp · {pct}%)
                </span>
                {i < Math.min(directContribs.length, 2) - 1 ? ", then " : "."}
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Wrapper that toggles between Impact Analysis and Cascade Flow
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// S5 — Projected Portfolio KPIs (retail only) [renumbered from S4 in Phase G]
// Cascades macro deltas through `macro_kpi_links` and shows each KPI's
// projected value at horizon, classified against its acceptable band.
// Independent of S3 micro cascade — KPIs are portfolio-aggregate, micros
// are per-product. Both views coexist; this is the higher-level one.
// ---------------------------------------------------------------------------

const KPI_CATEGORY_ORDER = [
  "Acquisition",
  "Performance",
  "Arrears",
  "NPL",
  "Recovery",
  "Profitability",
] as const

const KPI_BAND_CELL_STYLES: Record<"green" | "amber" | "red", string> = {
  green: "bg-emerald-500/10 text-emerald-700 border-emerald-500/30 dark:text-emerald-400",
  amber: "bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-400",
  red: "bg-red-500/10 text-red-600 border-red-500/30 dark:text-red-400",
}

function fmtKpiValue(v: number, unit: string): string {
  if (unit === "count") {
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`
    if (v >= 1_000) return `${(v / 1_000).toFixed(1)}k`
    return v.toFixed(0)
  }
  if (Math.abs(v) >= 100) return v.toFixed(1)
  return v.toFixed(2)
}

function ProjectedKPIPanel() {
  const result = useMacroShockStore((s) => s.result)
  if (!result) return null
  const kpiResults = result.kpi_results_json
  if (!kpiResults || Object.keys(kpiResults).length === 0) return null
  const horizon = result.horizon_months

  // Group rows by category_group, preserving the category display order
  const groupedRows: Record<string, Array<[string, any[]]>> = {}
  for (const [slug, rows] of Object.entries(kpiResults)) {
    const cat = (rows as any[])[0]?.category_group ?? "Other"
    groupedRows[cat] = groupedRows[cat] ?? []
    groupedRows[cat].push([slug, rows as any[]])
  }

  const firstSlug = Object.keys(kpiResults)[0]
  const periods: number[] = ((kpiResults[firstSlug] as any[]) ?? []).map((r) => r.t)

  const tally = { green: 0, amber: 0, red: 0 }
  Object.values(kpiResults).forEach((rows) => {
    const r = (rows as any[]).find((x) => x.t === horizon) ?? (rows as any[]).slice(-1)[0]
    if (r?.band) tally[r.band as keyof typeof tally] += 1
  })

  return (
    <Card padding="md">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionMarker
            number="S5"
            title="Portfolio KPIs — projected at horizon"
          />
          <div className="flex items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-emerald-700 ring-1 ring-inset ring-emerald-500/30 dark:text-emerald-400 tabular-nums">
              <strong>{tally.green}</strong><span>green</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-amber-700 ring-1 ring-inset ring-amber-500/30 dark:text-amber-400 tabular-nums">
              <strong>{tally.amber}</strong><span>amber</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 text-red-600 ring-1 ring-inset ring-red-500/30 dark:text-red-400 tabular-nums">
              <strong>{tally.red}</strong><span>red</span>
            </span>
          </div>
        </div>
      </CardHeader>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th className="py-2 pr-4 text-left font-medium">KPI</th>
              <th className="py-2 pr-2 text-right font-medium">Baseline</th>
              {periods.map((t) => (
                <th key={t} className="py-2 px-2 text-right font-medium">T+{t}M</th>
              ))}
              <th className="py-2 pl-2 text-center font-medium">Status @ horizon</th>
            </tr>
          </thead>
          <tbody>
            {KPI_CATEGORY_ORDER.flatMap((category) => {
              const rows = groupedRows[category]
              if (!rows || rows.length === 0) return []
              return [
                <tr key={`cat-${category}`} className="bg-muted/30">
                  <td
                    colSpan={periods.length + 3}
                    className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
                  >
                    {category}
                  </td>
                </tr>,
                ...rows.map(([slug, points]) => {
                  const horizonRow = points.find((p) => p.t === horizon) ?? points[points.length - 1]
                  const band = (horizonRow?.band ?? "amber") as "green" | "amber" | "red"
                  const unit = horizonRow?.unit ?? "percent"
                  const unitSuffix = unit === "percent" ? "%" : ""
                  const direction = horizonRow?.direction ?? "lower_is_better"
                  return (
                    <tr key={slug} className="border-b border-border/40">
                      <td className="py-1.5 pr-4 max-w-[280px]">
                        <div className="flex items-center gap-1.5">
                          <div className="font-medium truncate" title={horizonRow?.name ?? slug}>
                            {horizonRow?.name ?? slug}
                          </div>
                          {horizonRow?.composition_kind === "aggregate_of_micros" && (
                            <span
                              className="shrink-0 rounded-full bg-violet-500/10 px-1.5 py-0 text-[9px] font-semibold text-violet-700 dark:text-violet-400 ring-1 ring-inset ring-violet-500/30"
                              title="Aggregate of per-product KRIs (see retail dashboard for product drill-down)"
                            >
                              agg
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-muted-foreground tabular-nums">
                          band {fmtKpiValue(horizonRow?.min_acceptable ?? 0, unit)}–
                          {fmtKpiValue(horizonRow?.max_acceptable ?? 0, unit)}{unitSuffix}
                          {" · "}{direction === "higher_is_better" ? "higher better" : "lower better"}
                        </div>
                      </td>
                      <td className="py-1.5 pr-2 text-right tabular-nums text-muted-foreground">
                        {fmtKpiValue(horizonRow?.baseline ?? 0, unit)}{unitSuffix}
                      </td>
                      {points.map((p) => {
                        const isBad =
                          (direction === "higher_is_better" && p.delta_pp < 0) ||
                          (direction === "lower_is_better" && p.delta_pp > 0)
                        const tone =
                          p.delta_pp === 0
                            ? "text-muted-foreground"
                            : isBad
                              ? "text-red-600 dark:text-red-400"
                              : "text-emerald-600 dark:text-emerald-400"
                        const sign = p.delta_pp > 0 ? "+" : ""
                        return (
                          <td key={p.t} className="px-2 py-1.5 text-right">
                            <div className="tabular-nums">
                              {fmtKpiValue(p.v, unit)}
                              <span className="text-muted-foreground text-[10px] ml-0.5">{unitSuffix}</span>
                            </div>
                            <div className={cn("text-[10px] tabular-nums", tone)}>
                              {sign}{p.delta_pp.toFixed(2)}{unit === "percent" ? "pp" : "%"}
                            </div>
                          </td>
                        )
                      })}
                      <td className="py-1.5 pl-2 text-center">
                        <span
                          className={cn(
                            "inline-block rounded border px-2 py-0.5 text-[10px] font-semibold uppercase",
                            KPI_BAND_CELL_STYLES[band],
                          )}
                        >
                          {band}
                        </span>
                      </td>
                    </tr>
                  )
                }),
              ]
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[10px] text-muted-foreground">
        Cascaded from the macro shock above via <code>macro_kpi_links</code> (75 curated elasticities,
        see SD2.3 below). Baseline shown is the mid-band of the KPI&apos;s acceptable range;
        status classifies the projected value at horizon.
      </p>
    </Card>
  )
}



// ---------------------------------------------------------------------------
// SD2.3 — Methodology: Macro to Business KPIs Matrix
// Collapsible table of all macro_kpi_links rows, mirroring SD2.1 + SD2.2.
// ---------------------------------------------------------------------------

function KPIElasticityPanel() {
  const kpiLinks = useMacroShockStore((s) => s.kpiLinks)
  const [open, setOpen] = useState(false)

  // KPI category order, then KPI name, then macro code — mirrors S5 grouping
  const catRank: Record<string, number> = Object.fromEntries(
    KPI_CATEGORY_ORDER.map((c, i) => [c, i])
  )
  const sorted = [...kpiLinks].sort((a, b) => {
    const ra = catRank[a.kpi_category] ?? 99
    const rb = catRank[b.kpi_category] ?? 99
    if (ra !== rb) return ra - rb
    if (a.kpi_name !== b.kpi_name) return a.kpi_name.localeCompare(b.kpi_name)
    return a.macro_code.localeCompare(b.macro_code)
  })

  return (
    <Card padding="md">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between text-left"
      >
        <SectionMarker
          number="SD2.3"
          title="Methodology — Macro to Business KPIs Matrix (curated vs OLS-fitted)"
        />
        {open ? (
          <ChevronUp className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        )}
      </button>
      {open && sorted.length === 0 && (
        <div className="mt-4 rounded-md border border-dashed border-border bg-muted/30 px-4 py-6 text-center text-xs text-muted-foreground">
          No macro→KPI elasticities available. Confirm <code>/retail-kpi/elasticities</code> is
          reachable and the seed migration has populated <code>macro_kpi_links</code>.
        </div>
      )}
      {open && sorted.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-2 pr-3 text-left font-medium">Macro → KPI</th>
                <th className="py-2 px-2 text-left font-medium">Category</th>
                <th className="py-2 px-2 text-right font-medium">Curated</th>
                <th className="py-2 px-2 text-right font-medium">Fitted</th>
                <th className="py-2 px-2 text-right font-medium">R²</th>
                <th className="py-2 px-2 text-right font-medium">n</th>
                <th className="py-2 px-2 text-right font-medium">Lag (M)</th>
                <th className="py-2 pl-2 text-left font-medium">Rationale</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((l, i) => (
                <tr key={`${l.macro_code}-${l.kpi_slug}-${i}`} className="border-b border-border/40">
                  <td className="py-1.5 pr-3 text-xs">
                    <span className="font-medium">{l.macro_code}</span>
                    <span className="mx-1 text-muted-foreground">→</span>
                    <span title={l.kpi_name}>{l.kpi_slug}</span>
                  </td>
                  <td className="px-2 py-1.5 text-[11px] text-muted-foreground">
                    {l.kpi_category}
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
  )
}


function CascadeViewPanel() {
  const [mode, setMode] = useState<"impact" | "flow">("impact")
  const result = useMacroShockStore((s) => s.result)
  if (!result) return null

  return (
    <Card padding="md">
      <div className="mb-3 flex items-center justify-between">
        <SectionMarker
          number="S4.1"
          title={
            mode === "impact"
              ? "Impact Analysis"
              : "Impact Analysis — Cascade Flow"
          }
          icon={
            mode === "impact" ? (
              <Target className="h-4 w-4" />
            ) : (
              <Network className="h-4 w-4" />
            )
          }
        />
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
  )
}

function CascadeFlowChartBody() {
  const sankey = useMacroShockStore((s) => s.sankey)
  const micros = useMacroShockStore((s) => s.micros)
  const containerRef = useRef<HTMLDivElement>(null)
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const [edgePaths, setEdgePaths] = useState<
    Array<{
      d: string
      width: number
      opacity: number
      harmful: boolean  // direction-aware: target pulled in its bad direction
      edge: FlowEdge
    }>
  >([])
  const [focusKey, setFocusKey] = useState<string | null>(null)
  const [hoverEdge, setHoverEdge] = useState<FlowEdge | null>(null)

  const { columns, edges, maxMagnitude, descendantsByKey } = useMemo(() => {
    if (!sankey) {
      return {
        columns: [[], [], [], []] as FlowNode[][],
        edges: [] as FlowEdge[],
        maxMagnitude: 0,
        descendantsByKey: new Map<string, Set<string>>(),
      }
    }

    const microCatBySlug = new Map<string, string>()
    const microDirBySlug = new Map<string, string | null | undefined>()
    micros.forEach((m) => {
      microCatBySlug.set(m.slug, m.category ?? "cross_cutting")
      microDirBySlug.set(m.slug, m.kri_direction)
    })

    // Resolve direction for any sankey node (macro or micro).
    const dirFor = (name: string, isMacro: boolean): "higher_is_better" | "higher_is_worse" =>
      isMacro
        ? MACRO_DIRECTION_MAP[name] ?? "higher_is_worse"
        : normalizeDirection(microDirBySlug.get(name))

    // Bucket every node into one of 4 themed columns
    const cols: FlowNode[][] = [[], [], [], []]
    sankey.nodes.forEach((n) => {
      const isMacro = n.tier !== 3
      const node: FlowNode = {
        key: n.name,
        name: isMacro ? MACRO_NAME_MAP[n.name] ?? n.name : MICRO_NAME_MAP[n.name] ?? n.name,
        delta_pct: n.delta_pct,
        kri_status: n.kri_status,
        direction: dirFor(n.name, isMacro),
      }
      if (n.tier === 3) {
        node.group = microCatBySlug.get(n.name) ?? "cross_cutting"
        cols[3].push(node)
      } else {
        const idx = MACRO_COLUMN_INDEX[n.name] ?? 1
        cols[idx].push(node)
      }
    })

    const sortByMag = (a: FlowNode, b: FlowNode) =>
      Math.abs(b.delta_pct ?? 0) - Math.abs(a.delta_pct ?? 0)
    cols.forEach((c) => c.sort(sortByMag))

    // Build edges (key-based)
    const flowEdges: FlowEdge[] = sankey.links.map((l) => {
      const src = sankey.nodes[l.source]
      const tgt = sankey.nodes[l.target]
      const driverDelta = src?.delta_pct ?? 0
      const contribution = driverDelta * l.elasticity
      const sign = contribution > 0
      // Harmfulness is governed by the TARGET's direction — a contribution
      // pulling the target into its bad direction colours red, regardless of
      // whether the raw value went up or down.
      const tgtIsMacro = tgt?.tier !== 3
      const tgtDirection = dirFor(tgt?.name ?? "", tgtIsMacro)
      const harmful = isHarmfulMove(contribution, tgtDirection)
      return {
        sourceKey: src.name,
        targetKey: tgt.name,
        magnitude: l.value,
        elasticity: l.elasticity,
        lag_months: l.lag_months,
        rationale: l.rationale,
        signPositive: sign,
        harmful,
      }
    })
    const maxMag = Math.max(0.01, ...flowEdges.map((e) => e.magnitude))

    // Forward adjacency for BFS-descendants on click
    const adj = new Map<string, string[]>()
    flowEdges.forEach((e) => {
      const arr = adj.get(e.sourceKey) ?? []
      arr.push(e.targetKey)
      adj.set(e.sourceKey, arr)
    })

    const descendants = new Map<string, Set<string>>()
    sankey.nodes.forEach((n) => {
      const visited = new Set<string>([n.name])
      const queue = [n.name]
      while (queue.length) {
        const k = queue.shift()!;
        (adj.get(k) ?? []).forEach((child) => {
          if (!visited.has(child)) {
            visited.add(child)
            queue.push(child)
          }
        })
      }
      descendants.set(n.name, visited)
    })

    return { columns: cols, edges: flowEdges, maxMagnitude: maxMag, descendantsByKey: descendants }
  }, [sankey, micros])

  // Recompute SVG paths after layout
  useLayoutEffect(() => {
    if (!sankey) return
    const container = containerRef.current
    if (!container) return

    const compute = () => {
      const containerBox = container.getBoundingClientRect()
      const raw: Array<{
        d: string
        width: number
        opacity: number
        harmful: boolean
        edge: FlowEdge
      }> = []

      edges.forEach((edge) => {
        const sourceEl = cardRefs.current.get(edge.sourceKey)
        const targetEl = cardRefs.current.get(edge.targetKey)
        if (!sourceEl || !targetEl) return
        const sb = sourceEl.getBoundingClientRect()
        const tb = targetEl.getBoundingClientRect()
        const x1 = sb.right - containerBox.left
        const y1 = sb.top + sb.height / 2 - containerBox.top
        const x2 = tb.left - containerBox.left
        const y2 = tb.top + tb.height / 2 - containerBox.top
        const cx = (x1 + x2) / 2
        const d = `M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2},${y2}`
        // Subtle stroke: width tops out at ~2.25px (was 9px) and opacity at
        // ~0.7 (was 0.8). Magnitude still rides width + opacity, but the line
        // is a flow cue, not a billboard.
        const width = 0.75 + (edge.magnitude / maxMagnitude) * 1.5
        const opacity = 0.18 + (edge.magnitude / maxMagnitude) * 0.5
        raw.push({
          d,
          width,
          opacity,
          harmful: edge.harmful,
          edge,
        })
      })

      setEdgePaths(raw)
    }

    compute()
    const ro = new ResizeObserver(compute)
    ro.observe(container)
    window.addEventListener("scroll", compute, true)
    return () => {
      ro.disconnect()
      window.removeEventListener("scroll", compute, true)
    }
  }, [sankey, edges, maxMagnitude, focusKey])

  // ESC key clears focus — hook must be called unconditionally
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFocusKey(null)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // Hide empty columns from layout
  const visibleCols = columns
    .map((nodes, i) => ({ nodes, meta: COLUMN_META[i], idx: i }))
    .filter((c) => c.nodes.length > 0)

  if (!sankey || visibleCols.length === 0) return null

  // Focus subset = focused node + its descendants (BFS through real edges)
  const focusSet = focusKey ? descendantsByKey.get(focusKey) ?? null : null

  const isInFocus = (k: string) => {
    if (!focusSet) return true
    return focusSet.has(k)
  }

  const isEdgeInFocus = (e: FlowEdge) => {
    if (!focusSet) return true
    return focusSet.has(e.sourceKey) && focusSet.has(e.targetKey)
  }

  const onCardClick = (k: string) => {
    setFocusKey((cur) => (cur === k ? null : k))
  }

  const focusedNodeName = focusKey
    ? MACRO_NAME_MAP[focusKey] ?? MICRO_NAME_MAP[focusKey] ?? focusKey
    : null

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
        <span className="text-emerald-500">green = favourable</span> · hover an edge for elasticity, lag and rationale ·
        click a card to isolate its downstream · ESC or click again to reset.
      </div>

      <div
        ref={containerRef}
        className="relative"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("[data-flow-card]") == null) {
            setFocusKey(null)
          }
        }}
      >
        {/* SVG overlay for edges */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          style={{ zIndex: 0 }}
        >
          {edgePaths.map((p, i) => {
            const inFocus = isEdgeInFocus(p.edge)
            const eff = focusSet
              ? inFocus
                ? Math.max(p.opacity, 0.6)
                : 0.04
              : p.opacity * 0.5
            return (
              <path
                key={i}
                d={p.d}
                stroke={p.harmful ? "#ef4444" : "#10b981"}
                strokeWidth={p.width}
                strokeOpacity={eff}
                strokeLinecap="round"
                fill="none"
                style={{ pointerEvents: "stroke", transition: "stroke-opacity 0.2s" }}
                onMouseEnter={() => setHoverEdge(p.edge)}
                onMouseLeave={() => setHoverEdge(null)}
              />
            )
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
                ? (() => {
                  // Render known categories in CATEGORY_ORDER first, then append
                  // any categories present in data but missing from the order list
                  // (defensive — keeps the column populated for new verticals).
                  const knownCats = new Set(CATEGORY_ORDER)
                  const extraCats = Array.from(
                    new Set(
                      col.nodes
                        .map((n) => n.group ?? "cross_cutting")
                        .filter((c) => !knownCats.has(c))
                    )
                  )
                  const orderedCats = [...CATEGORY_ORDER, ...extraCats]
                  return orderedCats.flatMap((cat) => {
                    const arr = col.nodes.filter(
                      (n) => (n.group ?? "cross_cutting") === cat
                    )
                    if (arr.length === 0) return []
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
                                if (el) cardRefs.current.set(n.key, el)
                                else cardRefs.current.delete(n.key)
                              }}
                              onClick={onCardClick}
                              dimmed={!isInFocus(n.key)}
                              focused={focusKey === n.key}
                              tier={3}
                            />
                          ))}
                        </div>
                      </div>,
                    ]
                  })
                })()
                : col.nodes.map((n) => (
                  <FlowCard
                    key={n.key}
                    node={n}
                    refSetter={(el) => {
                      if (el) cardRefs.current.set(n.key, el)
                      else cardRefs.current.delete(n.key)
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
  )
}

function ColumnHeader({ label, hint }: { label: string; hint: string }) {
  return (
    <div className="border-b border-border pb-1">
      <div className="text-xs font-semibold">{label}</div>
      <div className="text-[10px] text-muted-foreground">{hint}</div>
    </div>
  )
}

function FlowCard({
  node,
  refSetter,
  onClick,
  dimmed,
  focused,
  tier,
}: {
  node: FlowNode
  refSetter: (el: HTMLDivElement | null) => void
  onClick: (k: string) => void
  dimmed: boolean
  focused: boolean
  tier: number
}) {
  const tone = node.delta_pct == null ? "" : deltaToneDir(node.delta_pct, node.direction)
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
                : "border-l-muted-foreground/40"

  return (
    <div
      ref={refSetter}
      data-flow-card
      onClick={(e) => {
        e.stopPropagation()
        onClick(node.key)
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
  )
}


// ---------------------------------------------------------------------------
// Save scenario modal (inline)
// ---------------------------------------------------------------------------

function SaveScenarioModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const { shocks, horizonMonths } = useMacroShockStore()
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [saving, setSaving] = useState(false)

  if (!open) return null

  const handleSave = async () => {
    if (!name.trim()) return
    setSaving(true)
    try {
      const body = {
        name: name.trim(),
        description: description.trim() || undefined,
        horizon_months: horizonMonths,
        shocks: Object.fromEntries(
          Object.entries(shocks).map(([code, dp]) => [code, { delta_pct: dp }])
        ),
      }
      await api.post("/shock/scenarios", body)
      toast.success(`Saved scenario "${name}"`)
      setName("")
      setDescription("")
      onSaved()
      onClose()
    } catch (e: any) {
      toast.error(e.response?.data?.detail ?? "Failed to save scenario")
    } finally {
      setSaving(false)
    }
  }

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
  )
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
  } = useMacroShockStore()
  const setVertical = useContextStore((s) => s.setVertical)
  const selectedVertical = useContextStore((s) => s.selectedVertical)
  const [saveOpen, setSaveOpen] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()

  useEffect(() => {
    fetchCatalogue(selectedVertical)
  }, [selectedVertical, fetchCatalogue])

  // Prism hand-off: if we were launched with ?prefill=prism, read the payload
  // from sessionStorage, apply it to the store, then strip the query param so
  // reloads don't re-apply.
  useEffect(() => {
    if (searchParams.get("prefill") !== "prism") return
    try {
      const raw = sessionStorage.getItem("prism-prefill")
      if (!raw) return
      const payload = JSON.parse(raw)
      if (payload && typeof payload === "object" && payload.shocks && payload.source) {
        applyPrefill(payload)
        if (payload.vertical_id) {
          setVertical(payload.vertical_id)
        }
      }
      sessionStorage.removeItem("prism-prefill")
    } catch {
      /* malformed payload — silently drop */
    } finally {
      router.replace("/scenarios/macro")
    }
  }, [searchParams, applyPrefill, setVertical, router])

  const hasShocks = Object.keys(shocks).length > 0

  if (loading && variables.length === 0) {
    return <LoadingSpinner size="lg" />
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Macro Shock Simulator"
        subtitle="Stress-test directional sensitivity to macro shocks. Every baseline and elasticity traces to a real source — no mock data."
        icon={Sparkles}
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
            : null)
        if (!src) return null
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
        )
      })()}

      <div className="grid gap-5 lg:grid-cols-[320px_1fr] items-start">
        <ShockControlPanel onSave={() => setSaveOpen(true)} />
        <div className="space-y-5 min-w-0">
          {hasShocks && <ActiveShocksChip />}

          {/* S2 — Macro Forecast & Shock Trajectory.
              Always rendered: shows baseline forecast at idle time, overlays
              the shocked trajectory when result.macro_results_json is populated. */}
          <MacroForecastPanel />

          {result ? (
            <>
              <div className="flex items-center justify-end">
                <GovernanceDrawerTrigger kind="shock" id={result.id} label="Shock governance" />
              </div>
              <MacroCascadeTable />
              <CascadeViewPanel />
              <MultiPeriodGrid />
              <ProjectedKPIPanel />
              <NarrativePanel />
            </>
          ) : (
            <>
              <BaselineKRIPanel />
              <TemplateQuickPick />
            </>
          )}
        </div>
      </div>

      <HistoricalTrendPanel />
      <ElasticityPanel />
      <MicroElasticityPanel />
      <KPIElasticityPanel />

      <SaveScenarioModal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        onSaved={() => fetchCatalogue()}
      />
      <CompareModal />
    </div>
  )
}

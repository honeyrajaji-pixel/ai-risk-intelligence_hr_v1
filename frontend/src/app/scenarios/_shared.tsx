"use client";

/**
 * Shared bits for the Scenarios route group.
 *
 * Both /scenarios/macro and /scenarios/runs render the same RunHistoryPanel
 * + CompareModal — they live here so the page files stay clean (Next.js App
 * Router complains about non-whitelisted named exports from page.tsx).
 *
 * This file is private to the route group — Next.js ignores the `_` prefix
 * when building the route tree.
 */

import { useEffect, useState } from "react";
import {
  ChevronDown,
  Clock,
  GitCompare,
  History,
  X,
} from "lucide-react";
import { useMacroShockStore } from "@/stores/useMacroShockStore";
import Card from "@/components/shared/Card";
import { cn } from "@/lib/utils";

// ─── Formatting helpers (local copies, intentionally not imported from
//     the macro page to keep this file independent of `page.tsx` shape) ──

const KRI_COLOURS: Record<string, string> = {
  green: "bg-emerald-500/15 text-emerald-600 border-emerald-500/30",
  amber: "bg-amber-500/15 text-amber-600 border-amber-500/30",
  red: "bg-red-500/15 text-red-600 border-red-500/30",
  unknown: "bg-muted text-muted-foreground border-border",
};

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

// ─── Run History panel ──────────────────────────────────────────────

export function RunHistoryPanel({
  onLoad,
}: {
  /** Called after a historic run is loaded into the store. Hosts on routes
   *  that don't render the macro result (e.g. /scenarios/runs) should push
   *  the user to /scenarios/macro from here. */
  onLoad?: (runId: string) => void;
} = {}) {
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
          <span className="text-sm font-semibold text-foreground">Past Scenario Runs</span>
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
                          onClick={async () => {
                            await loadRun(r.id);
                            onLoad?.(r.id);
                          }}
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

// ─── Compare Modal ──────────────────────────────────────────────────

export function CompareModal() {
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

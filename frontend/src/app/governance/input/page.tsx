"use client";

import { useEffect, useMemo } from "react";
import {
  Inbox,
  Globe,
  Rss,
  Radio,
  Upload as UploadIcon,
  AlertCircle,
  Clock,
  MapPin,
} from "lucide-react";
import { useGovernanceStore, type SourceRow, type MacroSourceRow } from "@/stores/useGovernanceStore";
import Card, { CardHeader } from "@/components/shared/Card";
import PageHeader from "@/components/shared/PageHeader";
import Badge from "@/components/shared/Badge";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import { cn } from "@/lib/utils";

/* ── Helpers ──────────────────────────────────────────────────────── */

const TRUST_TIERS: Record<number, { label: string; tone: string }> = {
  1: { label: "Tier 1 · Official", tone: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-400" },
  2: { label: "Tier 2 · Publication", tone: "bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-400" },
  3: { label: "Tier 3 · Aggregator", tone: "bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-400" },
};

const KIND_ICONS: Record<string, any> = {
  rss: Rss,
  newsapi: Radio,
  upload: UploadIcon,
  manual: UploadIcon,
};

function fmtTimeAgo(iso: string | null): string {
  if (!iso) return "never";
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.floor(ms / 60_000);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/* ── Source inventory ─────────────────────────────────────────────── */

function SourceInventory({ sources }: { sources: SourceRow[] }) {
  const grouped = useMemo(() => {
    const m: Record<number, SourceRow[]> = { 1: [], 2: [], 3: [] };
    sources.forEach((s) => {
      (m[s.trust_tier] ?? (m[s.trust_tier] = [])).push(s);
    });
    return m;
  }, [sources]);

  return (
    <div className="space-y-4">
      {[1, 2, 3].map((tier) => {
        const rows = grouped[tier];
        if (!rows || rows.length === 0) return null;
        const meta = TRUST_TIERS[tier];
        return (
          <div key={tier}>
            <div className="mb-2 flex items-center gap-2">
              <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset", meta.tone)}>
                {meta.label}
              </span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {rows.length} source{rows.length !== 1 ? "s" : ""}
              </span>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              {rows.map((s) => {
                const Icon = KIND_ICONS[s.kind] ?? Rss;
                return (
                  <div
                    key={s.id}
                    className={cn(
                      "rounded-lg border bg-card p-3 transition-colors",
                      s.enabled ? "border-border" : "border-dashed border-border opacity-70",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <span className="text-sm font-semibold text-foreground truncate">
                            {s.display_name}
                          </span>
                          {!s.enabled && (
                            <Badge variant="default" weight="outline" size="xs">disabled</Badge>
                          )}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                          <span className="font-mono">{s.slug}</span>
                          {s.jurisdiction && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3 w-3" />
                                {s.jurisdiction.replace("_", " ")}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-sm font-semibold tabular-nums text-foreground">
                          {s.signals_30d.toLocaleString()}
                        </div>
                        <div className="text-[10px] text-muted-foreground">signals / 30d</div>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        Last signal {fmtTimeAgo(s.last_signal_at)}
                      </span>
                      {s.url && (
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate max-w-[220px] text-primary hover:underline"
                          title={s.url}
                        >
                          {s.url}
                        </a>
                      )}
                    </div>
                    {s.notes && (
                      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground line-clamp-2">
                        {s.notes}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ── Coverage heatmap ─────────────────────────────────────────────── */

function CoverageHeatmap() {
  const coverage = useGovernanceStore((s) => s.coverage);
  if (!coverage) return null;
  const { regions, categories, cells } = coverage;
  const lookup = useMemo(() => {
    const m: Record<string, number> = {};
    cells.forEach((c) => { m[`${c.region}|${c.category}`] = c.count; });
    return m;
  }, [cells]);
  const maxCount = Math.max(1, ...cells.map((c) => c.count));
  const intensity = (n: number) => {
    if (n === 0) return "bg-muted/40 text-muted-foreground/60";
    const t = Math.min(1, Math.log1p(n) / Math.log1p(maxCount));
    if (t > 0.75) return "bg-primary/40 text-primary-foreground font-semibold";
    if (t > 0.5)  return "bg-primary/25 text-primary font-semibold";
    if (t > 0.25) return "bg-primary/15 text-primary";
    return "bg-primary/5 text-primary/80";
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr>
            <th className="text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2 py-1.5">
              Region ↓ / Category →
            </th>
            {categories.map((c) => (
              <th
                key={c}
                className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2 py-1.5 text-center"
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {regions.map((r) => (
            <tr key={r}>
              <td className="whitespace-nowrap text-xs text-foreground px-2 py-1">{r}</td>
              {categories.map((c) => {
                const n = lookup[`${r}|${c}`] ?? 0;
                return (
                  <td key={`${r}-${c}`} className="p-0.5">
                    <div
                      className={cn(
                        "flex h-7 min-w-[44px] items-center justify-center rounded tabular-nums text-[11px]",
                        intensity(n),
                      )}
                      title={`${r} × ${c}: ${n} risks`}
                    >
                      {n}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── Macro source freshness ───────────────────────────────────────── */

function MacroSources({ rows }: { rows: MacroSourceRow[] }) {
  if (rows.length === 0) {
    return <div className="text-sm text-muted-foreground">No macro variables configured.</div>;
  }
  const freshnessTone = (lag: number | null): string => {
    if (lag == null) return "text-muted-foreground";
    if (lag <= 7) return "text-emerald-600 dark:text-emerald-400";
    if (lag <= 30) return "text-amber-600 dark:text-amber-400";
    return "text-red-600 dark:text-red-400";
  };

  // Group by tier
  const byTier = rows.reduce<Record<number, MacroSourceRow[]>>((acc, r) => {
    (acc[r.tier] ??= []).push(r);
    return acc;
  }, {});

  return (
    <div className="space-y-3">
      {Object.entries(byTier)
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([tier, tierRows]) => (
          <div key={tier}>
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Tier {tier} ({tier === "1" ? "external drivers" : "derived"})
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {tierRows.map((m) => (
                <div key={m.code} className="rounded-lg border border-border bg-background/50 p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-foreground truncate" title={m.name}>
                        {m.name}
                      </div>
                      <div className="font-mono text-[10px] text-muted-foreground">{m.code}</div>
                    </div>
                    <span className={cn("text-[11px] font-semibold tabular-nums shrink-0", freshnessTone(m.lag_days))}>
                      {m.lag_days == null ? "—" : `${m.lag_days}d lag`}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>{m.cadence} · {m.unit}</span>
                    <span className="tabular-nums">{m.observations.toLocaleString()} obs</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
    </div>
  );
}

/* ── Page ─────────────────────────────────────────────────────────── */

export default function InputGovernancePage() {
  const { sources, coverage, macroSources, loading, error, fetchInputPage } = useGovernanceStore();

  useEffect(() => {
    fetchInputPage();
  }, [fetchInputPage]);

  if (loading && sources.length === 0) return <LoadingSpinner size="lg" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Input Governance"
        subtitle="Where signals come from, how fresh they are, and which regions / categories the platform is actually seeing."
        icon={Inbox}
        eyebrow="Governance"
      />

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600">
          <AlertCircle className="h-4 w-4" /> {error}
        </div>
      )}

      {/* ── Source inventory ── */}
      <Card padding="md">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <Rss className="h-4 w-4 text-muted-foreground" />
              Source inventory
            </span>
          }
          subtitle={`${sources.length} configured ingestion source${sources.length !== 1 ? "s" : ""} — ranked by trust tier.`}
        />
        <SourceInventory sources={sources} />
      </Card>

      {/* ── Coverage heatmap ── */}
      <Card padding="md">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-muted-foreground" />
              Coverage map — region × category (30d)
            </span>
          }
          subtitle="Darker cells = more risks. Identifies blind spots; zero counts are genuine gaps."
        />
        {coverage ? <CoverageHeatmap /> : <div className="text-sm text-muted-foreground">Loading…</div>}
      </Card>

      {/* ── Macro source freshness ── */}
      <Card padding="md">
        <CardHeader
          title="Macro data sources — freshness"
          subtitle="Per-variable lag against today. Green ≤ 7d, amber ≤ 30d, red > 30d."
        />
        <MacroSources rows={macroSources} />
      </Card>
    </div>
  );
}

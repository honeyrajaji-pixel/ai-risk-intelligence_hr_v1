"use client";

/**
 * Per-artifact governance drawer. Triggered from a risk detail or a shock
 * result — shows the full lineage: source provenance → agent chain →
 * framework triggers (internal + regulatory) → confidence.
 *
 * Drop the `<GovernanceDrawerTrigger />` button anywhere that has an
 * artifact id; it opens the drawer and owns the fetch.
 */

import { useEffect, useState } from "react";
import {
  ShieldCheck,
  X,
  Rss,
  Shield,
  Clock,
  Bot,
  Cpu,
  CheckCircle2,
  XCircle,
  ExternalLink,
} from "lucide-react";
import api from "@/lib/api";
import Badge from "@/components/shared/Badge";
import { cn } from "@/lib/utils";

// ─────────────────────────────────────────────────────────────────────

type ArtifactKind = "risk" | "shock";

interface RiskLineage {
  risk_item_id: string;
  title: string;
  category: string;
  subcategory?: string | null;
  severity: number;
  confidence?: number | null;
  published_at?: string | null;
  agent_used?: string;
  source?: {
    slug: string;
    display_name: string;
    kind?: string;
    trust_tier?: number | null;
    jurisdiction?: string | null;
    url?: string | null;
  } | null;
  raw_signal?: {
    id?: string | null;
    title?: string | null;
    source_url?: string | null;
    published_at?: string | null;
  } | null;
  internal_refs: Array<{ slug: string; name: string; rule: string; confidence: number }>;
  regulatory_refs: Array<{ code: string; name: string; rule: string; confidence: number; authority?: string | null; jurisdiction?: string | null }>;
  agent_runs: Array<{
    agent_name: string;
    node_name?: string | null;
    model?: string | null;
    duration_ms?: number | null;
    success: boolean;
    started_at?: string | null;
  }>;
}

interface ShockLineage {
  shock_run_id: string;
  run_at: string;
  horizon_months: number;
  shocks: Record<string, { delta_pct?: number; delta_abs?: number }>;
  source_type?: string | null;
  source_snapshot?: Record<string, any> | null;
  narrative_present: boolean;
  elasticity_snapshot_present: boolean;
  agent_runs: RiskLineage["agent_runs"];
}

const TRUST_TIER_STYLES: Record<number, string> = {
  1: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-400",
  2: "bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-400",
  3: "bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-400",
};

function fmtMs(ms?: number | null): string {
  if (ms == null) return "—";
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

// ─────────────────────────────────────────────────────────────────────
// Trigger button — the single entry point callers use
// ─────────────────────────────────────────────────────────────────────

export function GovernanceDrawerTrigger({
  kind,
  id,
  label,
  className,
}: {
  kind: ArtifactKind;
  id: string;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/30 hover:bg-primary/5 hover:text-primary",
          className,
        )}
        title="View governance lineage for this artifact"
      >
        <ShieldCheck className="h-3.5 w-3.5" />
        {label ?? "Governance"}
      </button>
      {open && <GovernanceDrawer kind={kind} id={id} onClose={() => setOpen(false)} />}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Drawer itself
// ─────────────────────────────────────────────────────────────────────

export function GovernanceDrawer({
  kind,
  id,
  onClose,
}: {
  kind: ArtifactKind;
  id: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<RiskLineage | ShockLineage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const path =
          kind === "risk"
            ? `/governance/lineage/risk/${id}`
            : `/governance/lineage/shock/${id}`;
        const { data: payload } = await api.get(path);
        if (!cancelled) setData(payload);
      } catch (e: any) {
        if (!cancelled) setError(e?.response?.data?.detail ?? e.message ?? "Failed to load lineage");
      }
    })();
    return () => { cancelled = true; };
  }, [kind, id]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-end bg-black/40"
      onClick={onClose}
    >
      <div
        className="h-full w-full max-w-xl overflow-y-auto border-l border-border bg-card shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-card/95 px-5 py-3 backdrop-blur">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Governance · {kind}
            </div>
            <h2 className="text-base font-semibold text-foreground">Lineage & provenance</h2>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 p-5">
          {error && (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600">
              {error}
            </div>
          )}
          {!data && !error && (
            <div className="flex items-center justify-center py-16">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-muted border-t-primary" />
            </div>
          )}
          {data && kind === "risk" && <RiskLineageBody data={data as RiskLineage} />}
          {data && kind === "shock" && <ShockLineageBody data={data as ShockLineage} />}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Risk body
// ─────────────────────────────────────────────────────────────────────

function RiskLineageBody({ data }: { data: RiskLineage }) {
  return (
    <>
      <Section icon={Shield} title="Risk identity">
        <div className="space-y-1">
          <div className="text-sm font-medium text-foreground">{data.title}</div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
            <Badge variant="default" weight="soft" size="xs">{data.category}</Badge>
            {data.subcategory && <span>· {data.subcategory}</span>}
            <span>·</span>
            <span className="tabular-nums font-medium text-foreground/70">Severity {data.severity}/10</span>
            {data.confidence != null && (
              <>
                <span>·</span>
                <span className="tabular-nums">Confidence {(data.confidence * 100).toFixed(0)}%</span>
              </>
            )}
          </div>
          {data.agent_used && (
            <div className="text-[11px] text-muted-foreground">
              Agent: <code className="font-mono text-foreground/80">{data.agent_used}</code>
            </div>
          )}
        </div>
      </Section>

      {data.source ? (
        <Section icon={Rss} title="Source provenance">
          <div className="rounded-lg border border-border bg-background/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-foreground">{data.source.display_name}</div>
              {data.source.trust_tier != null && (
                <span className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset",
                  TRUST_TIER_STYLES[data.source.trust_tier] ?? TRUST_TIER_STYLES[3],
                )}>
                  Tier {data.source.trust_tier}
                </span>
              )}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground font-mono">{data.source.slug}</div>
            {data.raw_signal?.source_url && (
              <a
                href={data.raw_signal.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1 text-[11px] text-primary hover:underline truncate"
              >
                <ExternalLink className="h-3 w-3" />
                Original article
              </a>
            )}
            {data.raw_signal?.published_at && (
              <div className="mt-1 text-[11px] text-muted-foreground">
                Published {new Date(data.raw_signal.published_at).toLocaleString()}
              </div>
            )}
          </div>
        </Section>
      ) : (
        <Section icon={Rss} title="Source provenance">
          <div className="text-xs text-muted-foreground italic">
            Source lineage not available. Historic rows may lack a source link.
          </div>
        </Section>
      )}

      <Section icon={Bot} title="Agent chain">
        {data.agent_runs.length === 0 ? (
          <div className="text-xs text-muted-foreground italic">
            No agent telemetry recorded. This risk was processed before Governance instrumentation was enabled.
          </div>
        ) : (
          <ol className="relative space-y-2 border-l border-border pl-4">
            {data.agent_runs.map((r, i) => (
              <li key={i} className="relative">
                <span className={cn(
                  "absolute -left-[22px] top-1.5 flex h-4 w-4 items-center justify-center rounded-full ring-2 ring-background",
                  r.success ? "bg-emerald-500" : "bg-red-500",
                )}>
                  {r.success ? <CheckCircle2 className="h-3 w-3 text-white" /> : <XCircle className="h-3 w-3 text-white" />}
                </span>
                <div className="rounded-md border border-border bg-background/50 px-3 py-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">{r.agent_name}</span>
                    <span className="text-[10px] tabular-nums text-muted-foreground">{fmtMs(r.duration_ms)}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[10px] text-muted-foreground">
                    {r.model && (
                      <span className="inline-flex items-center gap-1">
                        <Cpu className="h-3 w-3" /> {r.model}
                      </span>
                    )}
                    {r.started_at && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {new Date(r.started_at).toLocaleTimeString()}
                      </span>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section icon={ShieldCheck} title={`Internal policies triggered (${data.internal_refs.length})`}>
        <FrameworkRefList refs={data.internal_refs.map(r => ({ id: r.slug, name: r.name, rule: r.rule, confidence: r.confidence }))} />
      </Section>

      <Section icon={ShieldCheck} title={`Regulations triggered (${data.regulatory_refs.length})`}>
        <FrameworkRefList refs={data.regulatory_refs.map(r => ({ id: r.code, name: r.name, rule: r.rule, confidence: r.confidence, extra: r.authority ?? r.jurisdiction }))} />
      </Section>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Shock body
// ─────────────────────────────────────────────────────────────────────

function ShockLineageBody({ data }: { data: ShockLineage }) {
  const shockEntries = Object.entries(data.shocks);
  const title = data.source_snapshot?.title as string | undefined;
  return (
    <>
      <Section icon={Shield} title="Shock run">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <Clock className="h-3 w-3" />
            {new Date(data.run_at).toLocaleString()}
            <span>·</span>
            <span className="tabular-nums">Horizon {data.horizon_months}M</span>
          </div>
          {data.source_type === "threat_cluster" && title && (
            <div className="mt-1 rounded-md border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-xs">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">Prism</span>
              <span className="ml-2">Simulated from cluster: <span className="font-medium text-foreground">{title}</span></span>
            </div>
          )}
        </div>
      </Section>

      <Section icon={ShieldCheck} title={`Applied shocks (${shockEntries.length})`}>
        <div className="flex flex-wrap gap-1.5">
          {shockEntries.map(([code, spec]) => (
            <span key={code} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2 py-0.5 text-xs">
              <span className="font-mono text-muted-foreground">{code}</span>
              <span className="tabular-nums font-semibold text-foreground">
                {spec.delta_pct != null
                  ? `${spec.delta_pct > 0 ? "+" : ""}${spec.delta_pct.toFixed(2)}%`
                  : spec.delta_abs != null
                    ? `${spec.delta_abs.toFixed(2)} abs`
                    : "—"}
              </span>
            </span>
          ))}
        </div>
      </Section>

      <Section icon={Cpu} title="Methodology snapshot">
        <div className="space-y-1 text-xs">
          <EvidenceRow label="Elasticity matrix" present={data.elasticity_snapshot_present}
            hint="Curated + fitted coefficients frozen at run-time so the result is reproducible even if the graph is re-fitted later." />
          <EvidenceRow label="LLM narrative" present={data.narrative_present}
            hint="GPT-4o generated qualitative explanation of the cascade. Source visible on the shock result page." />
        </div>
      </Section>

      <Section icon={Bot} title={`Agent chain (${data.agent_runs.length})`}>
        {data.agent_runs.length === 0 ? (
          <div className="text-xs text-muted-foreground italic">
            No agent telemetry — shock simulator is deterministic; LLM calls (narrator) logged when used.
          </div>
        ) : (
          <ol className="space-y-1">
            {data.agent_runs.map((r, i) => (
              <li key={i} className="flex items-center justify-between gap-2 rounded-md border border-border bg-background/50 px-3 py-1.5 text-xs">
                <span className="font-medium text-foreground">{r.agent_name}</span>
                <span className="text-[10px] tabular-nums text-muted-foreground">
                  {r.model} · {fmtMs(r.duration_ms)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Small helpers
// ─────────────────────────────────────────────────────────────────────

function Section({ icon: Icon, title, children }: { icon: any; title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      </div>
      {children}
    </div>
  );
}

function FrameworkRefList({
  refs,
}: {
  refs: Array<{ id: string; name: string; rule: string; confidence: number; extra?: string | null }>;
}) {
  if (refs.length === 0) {
    return (
      <div className="text-xs text-muted-foreground italic">
        No matches. Either the risk falls outside configured frameworks, or it was processed before the matcher ran.
      </div>
    );
  }
  return (
    <ul className="space-y-1">
      {refs.map((r) => (
        <li key={r.id} className="flex items-start justify-between gap-2 rounded-md border border-border bg-background/50 px-3 py-1.5">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <code className="text-[11px] font-mono font-semibold text-primary">{r.id}</code>
              {r.extra && <span className="text-[10px] text-muted-foreground">{r.extra}</span>}
            </div>
            <div className="text-xs text-foreground truncate">{r.name}</div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-[10px] text-muted-foreground font-mono">{r.rule}</div>
            <div className="text-[10px] tabular-nums text-muted-foreground">
              {(r.confidence * 100).toFixed(0)}%
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function EvidenceRow({ label, present, hint }: { label: string; present: boolean; hint: string }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-border bg-background/50 px-3 py-1.5">
      {present ? (
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      )}
      <div>
        <div className="text-xs font-medium text-foreground">{label}</div>
        <div className="text-[11px] text-muted-foreground leading-snug">{hint}</div>
      </div>
    </div>
  );
}

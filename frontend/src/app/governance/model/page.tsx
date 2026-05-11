"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Workflow,
  Bot,
  ShieldCheck,
  FileCode,
  Sparkles,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  User,
  Calendar,
} from "lucide-react";
import {
  useGovernanceStore,
  type PipelineNode,
  type AgentRow,
} from "@/stores/useGovernanceStore";
import Card, { CardHeader } from "@/components/shared/Card";
import PageHeader from "@/components/shared/PageHeader";
import Badge from "@/components/shared/Badge";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import { cn } from "@/lib/utils";

/* ── Helpers ──────────────────────────────────────────────────────── */

const NODE_KIND_STYLES: Record<string, string> = {
  task: "bg-sky-500/10 text-sky-700 border-sky-500/20 dark:text-sky-300",
  agent: "bg-violet-500/10 text-violet-700 border-violet-500/20 dark:text-violet-300",
  service: "bg-slate-500/10 text-slate-700 border-slate-500/20 dark:text-slate-300",
  model: "bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-300",
  store: "bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-300",
};

function successTone(rate: number | null): string {
  if (rate == null) return "text-muted-foreground";
  if (rate >= 0.98) return "text-emerald-600 dark:text-emerald-400";
  if (rate >= 0.9) return "text-amber-600 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}

function fmtMs(ms: number | null): string {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function fmtTimeAgo(iso: string | null): string {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/* ── Pipeline node card (rendered on the flow canvas) ─────────────── */

function NodeCard({ node, onClick }: { node: PipelineNode; onClick: () => void }) {
  const kindClass = NODE_KIND_STYLES[node.kind] ?? NODE_KIND_STYLES.service;
  const tel = node.telemetry;
  return (
    <button
      onClick={onClick}
      className="group w-full rounded-lg border border-border bg-card p-3 text-left shadow-[0_1px_2px_0_rgb(0_0_0/0.03)] transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-[1px] hover:border-primary/30 hover:shadow-[0_4px_14px_-6px_rgb(0_0_0/0.08)]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-foreground leading-tight truncate">
          {node.label}
        </span>
        <span
          className={cn(
            "shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
            kindClass,
          )}
        >
          {node.kind}
        </span>
      </div>
      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <User className="h-3 w-3" />
        <span className="truncate">{node.owner ?? "Unowned"}</span>
      </div>
      {node.model && (
        <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-muted-foreground">
          <Bot className="h-3 w-3" />
          <span className="tabular-nums">{node.model}</span>
        </div>
      )}
      <div className="mt-2 flex items-center justify-between gap-2 text-[10px]">
        <span className="tabular-nums text-muted-foreground">
          <span className={cn("font-semibold", successTone(tel?.success_rate ?? null))}>
            {tel?.runs_24h ?? 0}
          </span>{" "}
          runs 24h
        </span>
        <span className="tabular-nums text-muted-foreground">
          {fmtMs(tel?.p50_duration_ms ?? null)} p50
        </span>
      </div>
    </button>
  );
}

/* ── Column layout: ingestion → agents → outputs ──────────────────── */

const COLUMN_LAYOUT: { title: string; ids: string[] }[] = [
  { title: "Ingestion", ids: ["rss_ingest", "newsapi_ingest", "manual_upload", "dedup_ingest"] },
  { title: "Classify & Enrich", ids: ["classify_signal", "route_specialists", "aggregate_results", "domain_enrichment", "alert_decision"] },
  { title: "Tag & Persist", ids: ["framework_matcher", "persist_risk", "dedup_risks"] },
  { title: "Cluster & Brief", ids: ["cluster_risks", "prism_implications", "briefing_generator"] },
  { title: "Shock & KRIs", ids: ["shock_simulator", "shock_narrator", "kri_recalc"] },
];

function PipelineMap({ nodes, onSelect }: { nodes: PipelineNode[]; onSelect: (n: PipelineNode) => void }) {
  const byId = useMemo(() => {
    const m: Record<string, PipelineNode> = {};
    nodes.forEach((n) => (m[n.id] = n));
    return m;
  }, [nodes]);

  return (
    <div className="grid gap-4 overflow-x-auto md:grid-cols-5">
      {COLUMN_LAYOUT.map((col) => (
        <div key={col.title} className="space-y-2 min-w-[180px]">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {col.title}
          </h3>
          <div className="space-y-2">
            {col.ids.map((id) => {
              const node = byId[id];
              if (!node) return null;
              return <NodeCard key={id} node={node} onClick={() => onSelect(node)} />;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── Agent inventory table ────────────────────────────────────────── */

function AgentInventory({ agents }: { agents: AgentRow[] }) {
  if (!agents.length) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-muted/30 px-4 py-6 text-center text-sm text-muted-foreground">
        No agent runs recorded in the last 24 hours. Governance telemetry begins with the next processed signal.
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-xs">
        <thead className="bg-muted/40">
          <tr className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <th className="px-3 py-2 text-left">Agent</th>
            <th className="px-3 py-2 text-left">Model</th>
            <th className="px-3 py-2 text-right">Runs (24h)</th>
            <th className="px-3 py-2 text-right">Success</th>
            <th className="px-3 py-2 text-right">Avg latency</th>
            <th className="px-3 py-2 text-right">Tokens in / out</th>
            <th className="px-3 py-2 text-right">Last run</th>
            <th className="px-3 py-2 text-right">Prompt hash</th>
          </tr>
        </thead>
        <tbody>
          {agents.map((a) => (
            <tr key={`${a.agent_name}-${a.model}`} className="border-t border-border/60 transition-colors hover:bg-accent/30">
              <td className="px-3 py-1.5 font-medium text-foreground">{a.agent_name}</td>
              <td className="px-3 py-1.5 text-muted-foreground">{a.model ?? "—"}</td>
              <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{a.runs}</td>
              <td className={cn("px-3 py-1.5 text-right font-semibold tabular-nums", successTone(a.success_rate))}>
                {a.success_rate == null ? "—" : `${(a.success_rate * 100).toFixed(1)}%`}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums">{fmtMs(a.avg_duration_ms)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">
                {a.tokens_in_total.toLocaleString()} / {a.tokens_out_total.toLocaleString()}
              </td>
              <td className="px-3 py-1.5 text-right text-muted-foreground">{fmtTimeAgo(a.last_run_at)}</td>
              <td className="px-3 py-1.5 text-right font-mono text-[10px] text-muted-foreground">
                {a.prompt_hash?.slice(0, 8) ?? "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── Frameworks split panel ───────────────────────────────────────── */

function FrameworksPanel() {
  const frameworks = useGovernanceStore((s) => s.frameworks);
  if (!frameworks) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Internal */}
      <Card padding="md">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-muted-foreground" />
              Internal policies ({frameworks.internal.length})
            </span>
          }
          subtitle="Absa-side. Governed by internal committees; referenced when risks touch these domains."
        />
        <div className="space-y-2">
          {frameworks.internal.map((p) => (
            <div key={p.slug} className="rounded-lg border border-border bg-background/50 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-foreground">{p.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    {p.owner && (
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3 w-3" />
                        {p.owner}
                      </span>
                    )}
                    {p.document_ref && (
                      <span className="inline-flex items-center gap-1 font-mono">
                        <FileCode className="h-3 w-3" />
                        {p.document_ref}
                      </span>
                    )}
                    {p.effective_date && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {p.effective_date}
                      </span>
                    )}
                  </div>
                </div>
                {p.category && (
                  <Badge variant="info" weight="soft" size="xs" className="shrink-0">
                    {p.category}
                  </Badge>
                )}
              </div>
              {p.description && (
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground line-clamp-3">
                  {p.description}
                </p>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Regulatory */}
      <Card padding="md">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-muted-foreground" />
              Regulatory frames ({frameworks.regulatory.length})
            </span>
          }
          subtitle="External. Published by regulators and standard-setters; drives compliance reporting."
        />
        <div className="space-y-2">
          {frameworks.regulatory.map((r) => (
            <div key={r.code} className="rounded-lg border border-border bg-background/50 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-[11px] font-semibold text-primary">{r.code}</span>
                    {r.version && (
                      <span className="text-[10px] tabular-nums text-muted-foreground">{r.version}</span>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-foreground">{r.name}</div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {r.authority && <span className="font-medium">{r.authority}</span>}
                    {r.authority && r.jurisdiction && <span> · </span>}
                    {r.jurisdiction && <span className="capitalize">{r.jurisdiction.replace("_", " ")}</span>}
                  </div>
                </div>
              </div>
              {r.description && (
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground line-clamp-3">
                  {r.description}
                </p>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/* ── Node detail drawer (shown on click) ──────────────────────────── */

function NodeDrawer({ node, onClose }: { node: PipelineNode | null; onClose: () => void }) {
  if (!node) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-stretch justify-end bg-black/40" onClick={onClose}>
      <div
        className="h-full w-full max-w-md overflow-y-auto border-l border-border bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {node.kind}
            </div>
            <h2 className="text-lg font-semibold text-foreground">{node.label}</h2>
            <p className="text-xs text-muted-foreground font-mono">{node.id}</p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <XCircle className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 text-sm">
          <DetailRow label="Owner" value={node.owner} />
          {node.model && <DetailRow label="Model" value={node.model} />}
          {node.code_ref && <DetailRow label="Code reference" value={<code className="text-[11px] font-mono">{node.code_ref}</code>} />}
          {node.prompt_file && <DetailRow label="Prompt file" value={<code className="text-[11px] font-mono">{node.prompt_file}</code>} />}
          {node.sla && <DetailRow label="SLA" value={node.sla} />}
          {node.failure_mode && <DetailRow label="Failure mode" value={node.failure_mode} />}
          {node.human_review !== undefined && (
            <DetailRow
              label="Human review"
              value={
                node.human_review ? (
                  <Badge variant="info" weight="soft" size="xs">required</Badge>
                ) : (
                  <span className="text-muted-foreground">Not required</span>
                )
              }
            />
          )}
          {node.review_date && <DetailRow label="Last committee review" value={node.review_date} />}

          {(node.policies?.length || node.regs?.length) ? (
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Frameworks enforced
              </div>
              <div className="flex flex-wrap gap-1">
                {(node.policies ?? []).map((p) => (
                  <Badge key={p} variant="info" weight="soft" size="xs">{p}</Badge>
                ))}
                {(node.regs ?? []).map((r) => (
                  <Badge key={r} variant="warning" weight="soft" size="xs">{r}</Badge>
                ))}
              </div>
            </div>
          ) : null}

          {node.telemetry && (
            <div className="rounded-lg border border-border bg-background/50 p-3">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Telemetry — last 24h
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <div className="text-[10px] text-muted-foreground">Runs</div>
                  <div className="text-base font-semibold tabular-nums">{node.telemetry.runs_24h}</div>
                </div>
                <div>
                  <div className="text-[10px] text-muted-foreground">Success</div>
                  <div className={cn("text-base font-semibold tabular-nums", successTone(node.telemetry.success_rate))}>
                    {node.telemetry.success_rate == null ? "—" : `${(node.telemetry.success_rate * 100).toFixed(1)}%`}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-muted-foreground">p50 latency</div>
                  <div className="text-base font-semibold tabular-nums">{fmtMs(node.telemetry.p50_duration_ms)}</div>
                </div>
              </div>
              {node.telemetry.last_run_at && (
                <div className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Clock className="h-3 w-3" />
                  Last run {fmtTimeAgo(node.telemetry.last_run_at)}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-2">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mt-0.5">
        {label}
      </span>
      <span className="text-foreground leading-snug">{value ?? "—"}</span>
    </div>
  );
}

/* ── Page ─────────────────────────────────────────────────────────── */

export default function ModelGovernancePage() {
  const { topology, agents, models, frameworks, loading, error, fetchModelPage } = useGovernanceStore();
  const [selected, setSelected] = useState<PipelineNode | null>(null);

  useEffect(() => {
    fetchModelPage();
  }, [fetchModelPage]);

  if (loading && !topology) return <LoadingSpinner size="lg" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Model Governance"
        subtitle="Every AI decision on the platform — who made it, with which model, against which frameworks."
        icon={Workflow}
        eyebrow="Governance"
        meta={
          topology && (
            <>
              <Badge variant="info" weight="soft" size="xs">
                v {topology.version}
              </Badge>
              <span>Last review: {topology.last_review}</span>
              <span>·</span>
              <span>{topology.review_committee}</span>
            </>
          )
        }
      />

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600">
          <AlertCircle className="h-4 w-4" /> {error}
        </div>
      )}

      {/* ── Pipeline map ── */}
      <Card padding="md">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <Workflow className="h-4 w-4 text-muted-foreground" />
              Pipeline
            </span>
          }
          subtitle={
            topology
              ? `${topology.nodes.length} nodes · ${topology.edges.length} edges · click any node for detail + telemetry`
              : "Loading topology…"
          }
        />
        {topology && (
          <PipelineMap nodes={topology.nodes} onSelect={(n) => setSelected(n)} />
        )}
      </Card>

      {/* ── Agent inventory ── */}
      <Card padding="md">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-muted-foreground" />
              Agent inventory
            </span>
          }
          subtitle="Aggregated from agent_runs, last 24 hours. Populated live as signals are processed."
        />
        <AgentInventory agents={agents} />
      </Card>

      {/* ── Frameworks ── */}
      <FrameworksPanel />

      {/* ── Model registry ── */}
      {models && (
        <Card padding="md">
          <CardHeader
            title="Model registry"
            subtitle="The two OpenAI model tiers used across the platform — bulk (high-volume, low-latency) vs complex (reasoning-grade)."
          />
          <div className="grid gap-3 sm:grid-cols-2">
            {(["bulk", "complex"] as const).map((tier) => (
              <div
                key={tier}
                className="rounded-lg border border-border bg-background/50 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bot className="h-4 w-4 text-primary" />
                    <span className="text-sm font-semibold capitalize text-foreground">{tier}</span>
                  </div>
                  <code className="rounded bg-muted px-2 py-0.5 text-[11px] font-mono tabular-nums">
                    {models[tier].model}
                  </code>
                </div>
                <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                  {models[tier].use_case}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}

      <NodeDrawer node={selected} onClose={() => setSelected(null)} />
    </div>
  );
}

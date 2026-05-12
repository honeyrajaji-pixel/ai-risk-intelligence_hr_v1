"use client";

/**
 * Phase-1 transparent severity rubric panel.
 *
 * Shows the 6 component scores that compose a risk's severity. Each row
 * supports a HITL override; the audit log lives as a timeline at the
 * bottom. The whole panel is live against /risks/{id}/severity-* endpoints.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Edit2,
  Save,
  X,
  History,
  AlertTriangle,
  CheckCircle2,
  Scale,
  Sparkles,
  Info,
} from "lucide-react";
import api from "@/lib/api";
import type { SeverityBreakdown, SeverityAuditEntry } from "@/lib/types";

// ─── Display tables ────────────────────────────────────────────────────────

const COMPONENT_META: Record<string, { label: string; helpText: string }> = {
  category: {
    label: "Category",
    helpText: "How serious is this risk type in the active vertical?",
  },
  entities: {
    label: "Entities",
    helpText: "Who is named? SA regulators / Tier-1 banks score high.",
  },
  sentiment: {
    label: "Tone",
    helpText: "How alarming does the article sound? (1 − sentiment) × 5",
  },
  source: {
    label: "Source",
    helpText: "Regulator/wire = 10, major paper = 7, blog = 4",
  },
  geo: {
    label: "Geography",
    helpText: "How directly does this affect South Africa?",
  },
  time: {
    label: "Time-to-impact",
    helpText: "Active now → 10; proposed rule → 5; long horizon → 3",
  },
};

const COMPONENT_ORDER = ["category", "entities", "sentiment", "source", "geo", "time"] as const;

const BAND_THEME: Record<
  string,
  { pill: string; bar: string; gradient: string; ring: string }
> = {
  Informational: {
    pill: "bg-blue-500/10 text-blue-600 ring-blue-500/30 dark:text-blue-400",
    bar: "bg-blue-500",
    gradient: "from-blue-500/10 to-blue-500/0",
    ring: "ring-blue-500/30",
  },
  Low: {
    pill: "bg-emerald-500/10 text-emerald-600 ring-emerald-500/30 dark:text-emerald-400",
    bar: "bg-emerald-500",
    gradient: "from-emerald-500/10 to-emerald-500/0",
    ring: "ring-emerald-500/30",
  },
  Medium: {
    pill: "bg-amber-500/10 text-amber-700 ring-amber-500/30 dark:text-amber-400",
    bar: "bg-amber-500",
    gradient: "from-amber-500/10 to-amber-500/0",
    ring: "ring-amber-500/30",
  },
  High: {
    pill: "bg-orange-500/15 text-orange-600 ring-orange-500/30 dark:text-orange-400",
    bar: "bg-orange-500",
    gradient: "from-orange-500/15 to-orange-500/0",
    ring: "ring-orange-500/30",
  },
  Critical: {
    pill: "bg-red-500/15 text-red-600 ring-red-500/30 dark:text-red-400",
    bar: "bg-red-500",
    gradient: "from-red-500/15 to-red-500/0",
    ring: "ring-red-500/30",
  },
};

const SOURCE_LABEL: Record<string, string> = {
  lookup: "lookup",
  formula: "formula",
  rule: "rule",
  llm: "LLM",
  override: "override",
};

const SOURCE_STYLE: Record<string, string> = {
  lookup: "bg-muted text-muted-foreground",
  formula: "bg-blue-500/10 text-blue-700 dark:text-blue-400",
  rule: "bg-violet-500/10 text-violet-700 dark:text-violet-400",
  llm: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  override: "bg-red-500/15 text-red-600 ring-1 ring-inset ring-red-500/30 dark:text-red-400",
};

const STATUS_THEME: Record<string, { label: string; className: string; icon?: typeof CheckCircle2 }> = {
  auto: {
    label: "Auto",
    className: "bg-muted text-muted-foreground ring-1 ring-inset ring-border",
  },
  pending_review: {
    label: "Pending review",
    className:
      "bg-amber-500/10 text-amber-700 ring-1 ring-inset ring-amber-500/30 dark:text-amber-400",
    icon: AlertTriangle,
  },
  analyst_approved: {
    label: "Approved",
    className:
      "bg-emerald-500/10 text-emerald-700 ring-1 ring-inset ring-emerald-500/30 dark:text-emerald-400",
    icon: CheckCircle2,
  },
  analyst_adjusted: {
    label: "Adjusted",
    className:
      "bg-violet-500/10 text-violet-700 ring-1 ring-inset ring-violet-500/30 dark:text-violet-400",
    icon: Sparkles,
  },
};

// ─── Props ─────────────────────────────────────────────────────────────────

interface Props {
  riskId: string;
  severity: number;
  severityStatus?: string;
  breakdown: SeverityBreakdown | null;
  onUpdated?: (newSeverity: number, newStatus: string, newBreakdown: SeverityBreakdown) => void;
}

// ─── Component ─────────────────────────────────────────────────────────────

export function SeverityBreakdownPanel({
  riskId,
  severity,
  severityStatus,
  breakdown: initialBreakdown,
  onUpdated,
}: Props) {
  const [breakdown, setBreakdown] = useState<SeverityBreakdown | null>(initialBreakdown);
  const [currentSeverity, setCurrentSeverity] = useState<number>(severity);
  const [currentStatus, setCurrentStatus] = useState<string>(severityStatus ?? "auto");
  const [editingComponent, setEditingComponent] = useState<string | null>(null);
  const [draftScore, setDraftScore] = useState<string>("");
  const [draftReason, setDraftReason] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAudit, setShowAudit] = useState(false);
  const [audit, setAudit] = useState<SeverityAuditEntry[]>([]);

  useEffect(() => {
    setBreakdown(initialBreakdown);
  }, [initialBreakdown]);

  const fetchAudit = useCallback(async () => {
    try {
      const { data } = await api.get<SeverityAuditEntry[]>(`/risks/${riskId}/severity-audit`);
      setAudit(data);
    } catch (e: any) {
      setError(e.response?.data?.detail ?? e.message);
    }
  }, [riskId]);

  useEffect(() => {
    if (showAudit) fetchAudit();
  }, [showAudit, fetchAudit]);

  // Contribution bar segments
  const contributionSegments = useMemo(() => {
    if (!breakdown) return [];
    return COMPONENT_ORDER.map((slug) => {
      const c = breakdown.components[slug];
      const contribution = c ? c.score * c.weight : 0;
      return { slug, contribution, weight: c?.weight ?? 0 };
    });
  }, [breakdown]);

  const startEdit = (component: string, currentValue: number) => {
    setEditingComponent(component);
    setDraftScore(String(currentValue));
    setDraftReason("");
    setError(null);
  };

  const cancelEdit = () => {
    setEditingComponent(null);
    setDraftScore("");
    setDraftReason("");
    setError(null);
  };

  const saveEdit = async () => {
    if (!editingComponent) return;
    const parsed = Number(draftScore);
    if (Number.isNaN(parsed)) {
      setError("New score must be a number");
      return;
    }
    if (!draftReason.trim() || draftReason.trim().length < 3) {
      setError("Reason is required (3+ chars)");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const { data } = await api.patch<{
        severity: number;
        severity_status: string;
        breakdown: SeverityBreakdown;
      }>(`/risks/${riskId}/severity-breakdown`, {
        component: editingComponent,
        new_score: parsed,
        reason: draftReason.trim(),
        analyst_id: "analyst",
        analyst_name: "Analyst",
      });
      setBreakdown(data.breakdown);
      setCurrentSeverity(data.severity);
      setCurrentStatus(data.severity_status);
      cancelEdit();
      if (showAudit) fetchAudit();
      onUpdated?.(data.severity, data.severity_status, data.breakdown);
    } catch (e: any) {
      setError(e.response?.data?.detail ?? e.message ?? "save failed");
    } finally {
      setSaving(false);
    }
  };

  const approveAsIs = async () => {
    setSaving(true);
    try {
      await api.post(`/risks/${riskId}/severity-status`, {
        status: "analyst_approved",
        reason: "Approved without changes",
        analyst_id: "analyst",
        analyst_name: "Analyst",
      });
      setCurrentStatus("analyst_approved");
      if (showAudit) fetchAudit();
    } catch (e: any) {
      setError(e.response?.data?.detail ?? e.message);
    } finally {
      setSaving(false);
    }
  };

  // ─── Empty / legacy state ────────────────────────────────────────────────
  if (!breakdown) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/20 p-8 text-center">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Scale className="h-5 w-5" />
        </div>
        <h3 className="text-sm font-medium text-foreground">No severity breakdown yet</h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
          This risk pre-dates the Phase-1 transparent rubric. Run it now to
          score the six components against current fields.
        </p>
        <button
          onClick={async () => {
            try {
              const { data } = await api.post(`/risks/${riskId}/recompute-severity`);
              setBreakdown(data.breakdown);
              setCurrentSeverity(data.severity_now);
              setCurrentStatus(data.severity_status);
              onUpdated?.(data.severity_now, data.severity_status, data.breakdown);
            } catch (e: any) {
              setError(e.response?.data?.detail ?? e.message);
            }
          }}
          className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
        >
          <Sparkles className="h-3 w-3" />
          Run rubric now
        </button>
      </div>
    );
  }

  const theme = BAND_THEME[breakdown.band] ?? BAND_THEME.Medium;
  const status = STATUS_THEME[currentStatus] ?? STATUS_THEME.auto;
  const StatusIcon = status.icon;

  return (
    <div className={`overflow-hidden rounded-xl border border-border bg-card shadow-sm ring-1 ring-inset ${theme.ring}`}>
      {/* ── Header ───────────────────────────────────────────────────────── */}
      <div className={`relative bg-gradient-to-br ${theme.gradient}`}>
        <div className="flex items-start justify-between gap-4 p-5">
          <div className="flex items-center gap-4 min-w-0">
            {/* Big score */}
            <div className={`relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-card shadow-sm ring-1 ring-inset ${theme.ring}`}>
              <span className="text-3xl font-bold tabular-nums text-foreground">{currentSeverity}</span>
              <span className="absolute -bottom-1 right-1 text-[10px] font-medium text-muted-foreground">/10</span>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-foreground">Severity Rubric</h3>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ring-1 ring-inset ${theme.pill}`}>
                  {breakdown.band}
                </span>
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${status.className}`}>
                  {StatusIcon && <StatusIcon className="h-3 w-3" />}
                  {status.label}
                </span>
              </div>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  Base <strong className="text-foreground/80">{breakdown.base_score}</strong>
                </span>
                <span>+</span>
                <span className="tabular-nums">
                  Freshness <strong className="text-foreground/80">{breakdown.freshness_adj >= 0 ? "+" : ""}{breakdown.freshness_adj}</strong>
                </span>
                <span>=</span>
                <span className="tabular-nums">
                  <strong className="text-foreground/80">{currentSeverity}</strong>
                </span>
                {breakdown.vertical && (
                  <>
                    <span className="mx-1 h-3 w-px bg-border" />
                    <span>{breakdown.vertical.replace("_", " ")}</span>
                  </>
                )}
                <span className="mx-1 h-3 w-px bg-border" />
                <span className="opacity-60">{breakdown.rubric_version}</span>
              </p>
            </div>
          </div>

          {currentStatus === "pending_review" && (
            <button
              onClick={approveAsIs}
              disabled={saving}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Approve as-is
            </button>
          )}
        </div>

        {/* Contribution bar */}
        <div className="px-5 pb-4">
          <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-muted-foreground">
            <span>Contribution to score</span>
            <span className="tabular-nums">→ {breakdown.base_score} / 10</span>
          </div>
          <div className="flex h-2 overflow-hidden rounded-full bg-muted">
            {contributionSegments.map(({ slug, contribution }) => {
              const widthPct = (contribution / 10) * 100;
              if (widthPct <= 0.1) return null;
              return (
                <div
                  key={slug}
                  className={`group relative h-full ${theme.bar} transition-all hover:brightness-110`}
                  style={{ width: `${widthPct}%`, opacity: 0.55 + 0.45 * (contribution / 2.0) }}
                  title={`${COMPONENT_META[slug]?.label ?? slug}: ${contribution.toFixed(2)} (${widthPct.toFixed(0)}%)`}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Component rows ───────────────────────────────────────────────── */}
      <div className="divide-y divide-border">
        {COMPONENT_ORDER.map((slug) => {
          const comp = breakdown.components[slug];
          if (!comp) return null;
          const meta = COMPONENT_META[slug];
          const contribution = comp.score * comp.weight;
          const isEditing = editingComponent === slug;
          const isOverride = comp.source === "override";

          return (
            <div
              key={slug}
              className={`px-5 py-4 transition-colors ${isEditing ? "bg-primary/[0.03]" : "hover:bg-muted/30"}`}
            >
              <div className="flex items-start gap-4">
                {/* LEFT: label + rationale */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-medium text-foreground">{meta?.label ?? slug}</h4>
                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-semibold tabular-nums text-muted-foreground">
                      {(comp.weight * 100).toFixed(0)}%
                    </span>
                    <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${SOURCE_STYLE[comp.source] ?? SOURCE_STYLE.lookup}`}>
                      {SOURCE_LABEL[comp.source] ?? comp.source}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                    {comp.rationale}
                  </p>
                  {meta?.helpText && (
                    <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground/70">
                      <Info className="h-2.5 w-2.5 shrink-0" />
                      {meta.helpText}
                    </p>
                  )}
                </div>

                {/* RIGHT: score + contribution + edit */}
                <div className="flex shrink-0 items-center gap-3">
                  <div className="text-right">
                    <div className={`text-2xl font-bold leading-none tabular-nums ${isOverride ? "text-red-600 dark:text-red-400" : "text-foreground"}`}>
                      {Number.isInteger(comp.score) ? comp.score : comp.score.toFixed(1)}
                    </div>
                    <div className="mt-1 text-[10px] tabular-nums text-muted-foreground">
                      = {contribution.toFixed(2)}
                    </div>
                  </div>
                  {!isEditing && (
                    <button
                      onClick={() => startEdit(slug, comp.score)}
                      className="rounded-md border border-border bg-card p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      title="Override this component"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Inline override editor */}
              {isEditing && (
                <div className="mt-3 rounded-lg border border-primary/30 bg-card p-3 shadow-sm">
                  <div className="mb-2 flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                      Override · {meta?.label ?? slug}
                    </span>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <label className="text-xs font-medium text-muted-foreground">New score</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="10"
                          value={draftScore}
                          onChange={(e) => setDraftScore(e.target.value)}
                          className="w-20 rounded border border-border bg-background px-2 py-1 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/30"
                          autoFocus
                        />
                        <span className="text-[10px] text-muted-foreground">
                          was <strong className="text-foreground/80 tabular-nums">{comp.score}</strong>
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                        Reason (logged in audit trail)
                      </label>
                      <textarea
                        value={draftReason}
                        onChange={(e) => setDraftReason(e.target.value)}
                        placeholder="Why are you changing this score?"
                        className="w-full rounded border border-border bg-background px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                        rows={2}
                      />
                    </div>

                    {error && (
                      <div className="flex items-center gap-1.5 rounded bg-red-500/10 px-2 py-1.5 text-xs text-red-600 dark:text-red-400">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        {error}
                      </div>
                    )}

                    <div className="flex justify-end gap-2">
                      <button
                        onClick={cancelEdit}
                        disabled={saving}
                        className="inline-flex items-center gap-1 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
                      >
                        <X className="h-3 w-3" />
                        Cancel
                      </button>
                      <button
                        onClick={saveEdit}
                        disabled={saving}
                        className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
                      >
                        <Save className="h-3 w-3" />
                        {saving ? "Saving…" : "Save override"}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Audit history (timeline) ─────────────────────────────────────── */}
      <div className="border-t border-border bg-muted/20">
        <button
          onClick={() => setShowAudit(!showAudit)}
          className="flex w-full items-center justify-between px-5 py-3 text-left transition-colors hover:bg-muted/40"
        >
          <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <History className="h-3.5 w-3.5" />
            Change history
            {audit.length > 0 && (
              <span className="rounded-full bg-foreground/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-foreground">
                {audit.length}
              </span>
            )}
          </span>
          {showAudit ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </button>

        {showAudit && (
          <div className="px-5 pb-5">
            {audit.length === 0 ? (
              <p className="rounded-md border border-dashed border-border bg-card px-4 py-6 text-center text-xs text-muted-foreground">
                No analyst overrides yet — the score is fully auto-computed.
              </p>
            ) : (
              <ol className="relative ml-2 space-y-3 border-l-2 border-border pl-5">
                {audit.map((entry) => {
                  const compMeta = COMPONENT_META[entry.component];
                  const isFinal = entry.component === "final";
                  const isStatus = entry.component === "status";
                  return (
                    <li key={entry.id} className="relative">
                      {/* Timeline dot */}
                      <span
                        className={`absolute -left-[27px] mt-1 h-3 w-3 rounded-full ring-4 ring-card ${
                          isFinal ? "bg-orange-500" : isStatus ? "bg-violet-500" : "bg-primary"
                        }`}
                      />
                      <div className="rounded-md border border-border bg-card px-3 py-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground">
                            {compMeta?.label ?? entry.component}
                            {entry.old_value != null && (
                              <>
                                <span className="mx-1 font-normal text-muted-foreground">
                                  {entry.old_value}
                                </span>
                                <span className="font-normal text-muted-foreground">→</span>
                                <span className="ml-1 text-primary">{entry.new_value}</span>
                              </>
                            )}
                            {entry.old_value == null && (
                              <span className="ml-1 text-primary">{entry.new_value}</span>
                            )}
                          </span>
                          <time className="shrink-0 text-[10px] text-muted-foreground">
                            {new Date(entry.created_at).toLocaleString(undefined, {
                              dateStyle: "short",
                              timeStyle: "short",
                            })}
                          </time>
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          <span className="font-medium text-foreground/80">
                            {entry.analyst_name ?? entry.analyst_id}:
                          </span>{" "}
                          {entry.reason}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

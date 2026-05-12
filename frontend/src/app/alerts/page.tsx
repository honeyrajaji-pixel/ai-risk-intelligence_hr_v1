"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useAlertStore } from "@/stores/useAlertStore";
import Badge from "@/components/shared/Badge";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import EmptyState from "@/components/shared/EmptyState";
import { formatDateTime } from "@/lib/utils";
import { RISK_CATEGORY_LABELS, RISK_CATEGORY_COLORS, ALERT_LEVEL_COLORS } from "@/lib/constants";
import type { AlertStatus, AlertLevel, RiskCategory } from "@/lib/types";
import api from "@/lib/api";
import {
  CheckCircle2,
  Search,
  AlertTriangle,
  RotateCcw,
  ShieldCheck,
  X,
  ExternalLink,
  Gauge,
} from "lucide-react";

const STATUS_OPTIONS: AlertStatus[] = [
  "new", "acknowledged", "investigating", "resolved", "escalated",
];

const STATUS_ICONS: Record<string, typeof CheckCircle2> = {
  acknowledged: CheckCircle2,
  investigating: Search,
  escalated: AlertTriangle,
  resolved: ShieldCheck,
  new: RotateCcw,
};

/** Capitalise first letter of each word: "new" → "New", "investigating" → "Investigating" */
const toTitleCase = (s: string) =>
  s.replace(/\b\w/g, (c) => c.toUpperCase());

/** Toast notification component */
function Toast({
  message,
  variant = "info",
  onClose,
}: {
  message: string;
  variant?: "info" | "success" | "warning" | "error";
  onClose: () => void;
}) {
  useEffect(() => {
    const timer = setTimeout(onClose, 4000);
    return () => clearTimeout(timer);
  }, [onClose]);

  const colors = {
    info: "border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-400",
    success:
      "border-green-300 bg-green-50 text-green-700 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-400",
    warning:
      "border-yellow-300 bg-yellow-50 text-yellow-700 dark:border-yellow-500/30 dark:bg-yellow-500/10 dark:text-yellow-400",
    error:
      "border-red-300 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400",
  };

  return (
    <div
      className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-lg border px-4 py-3 text-sm shadow-lg transition-all animate-in slide-in-from-bottom-4 ${colors[variant]}`}
    >
      {variant === "success" && <CheckCircle2 className="h-4 w-4" />}
      {variant === "warning" && <AlertTriangle className="h-4 w-4" />}
      <span>{message}</span>
      <button onClick={onClose} className="ml-2 opacity-60 hover:opacity-100">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/** Confirmation dialog for escalation */
function ConfirmDialog({
  title,
  message,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-xl">
        <div className="flex items-center gap-3 mb-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100 dark:bg-red-500/10">
            <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400" />
          </div>
          <h3 className="text-lg font-semibold text-foreground">{title}</h3>
        </div>
        <p className="text-sm text-muted-foreground mb-5">{message}</p>
        <div className="flex justify-end gap-3">
          <button
            onClick={onCancel}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
          >
            Escalate
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Severity Review Queue tab ─────────────────────────────────────────
// Surfaces risks whose rubric-derived severity is ≥ 8 ("pending_review").
// One-click "Approve" marks the score as analyst-approved without changes;
// for adjustments the analyst opens the risk detail page and uses the
// per-component override flow on the breakdown panel.

type ReviewItem = {
  id: string;
  title: string;
  category: string;
  severity: number;
  severity_status: string;
  severity_breakdown: {
    base_score: number;
    final_score: number;
    band: string;
    freshness_adj: number;
    vertical?: string | null;
    components: Record<string, { score: number; weight: number; source: string; rationale: string }>;
  } | null;
  created_at: string | null;
  source_signal?: { source?: string; published_at?: string | null } | null;
};

const COMPONENT_SHORT: Record<string, string> = {
  category: "Cat",
  entities: "Ent",
  sentiment: "Tone",
  source: "Src",
  geo: "Geo",
  time: "Time",
};
const COMPONENT_FULL: Record<string, string> = {
  category: "Category",
  entities: "Entities",
  sentiment: "Tone",
  source: "Source",
  geo: "Geography",
  time: "Time-to-impact",
};
const COMPONENT_ORDER = ["category", "entities", "sentiment", "source", "geo", "time"] as const;

const REVIEW_BAND_THEME: Record<string, { pill: string; rail: string; score: string }> = {
  High: {
    pill: "bg-orange-500/15 text-orange-600 ring-orange-500/30 dark:text-orange-400",
    rail: "bg-gradient-to-b from-orange-500 to-orange-600",
    score: "text-orange-600 dark:text-orange-400",
  },
  Critical: {
    pill: "bg-red-500/15 text-red-600 ring-red-500/30 dark:text-red-400",
    rail: "bg-gradient-to-b from-red-500 to-red-600",
    score: "text-red-600 dark:text-red-400",
  },
};

function ReviewQueuePanel({
  onToast,
}: {
  onToast: (m: string, v: "info" | "success" | "warning" | "error") => void;
}) {
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [approving, setApproving] = useState<string | null>(null);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<ReviewItem[]>("/risks/review-queue/items");
      setItems(data);
    } catch (e: any) {
      onToast(e.response?.data?.detail ?? e.message ?? "fetch failed", "error");
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  const approve = async (riskId: string) => {
    setApproving(riskId);
    try {
      await api.post(`/risks/${riskId}/severity-status`, {
        status: "analyst_approved",
        reason: "Approved without changes",
        analyst_id: "analyst",
        analyst_name: "Analyst",
      });
      onToast("Approved", "success");
      // Animate-out by removing after a tiny delay
      setTimeout(() => {
        setItems((cur) => cur.filter((it) => it.id !== riskId));
        setApproving(null);
      }, 160);
    } catch (e: any) {
      onToast(e.response?.data?.detail ?? e.message ?? "approve failed", "error");
      setApproving(null);
    }
  };

  // Summary stats
  const stats = useMemo(() => {
    const crit = items.filter((i) => i.severity_breakdown?.band === "Critical").length;
    const high = items.filter((i) => i.severity_breakdown?.band === "High").length;
    return { crit, high, total: items.length };
  }, [items]);

  if (loading) return <LoadingSpinner />;
  if (items.length === 0)
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/20 p-10 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h3 className="text-sm font-medium text-foreground">Review queue clear</h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
          New risks scored ≥ 8 by the rubric will appear here for human approval.
          You can also adjust a component score on any risk from its detail page.
        </p>
      </div>
    );

  return (
    <div className="space-y-4">
      {/* Summary bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-xs">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Gauge className="h-3.5 w-3.5" />
          <span>
            <strong className="text-foreground">{stats.total}</strong> awaiting review
          </span>
        </div>
        <div className="h-3 w-px bg-border" />
        {stats.crit > 0 && (
          <div className="inline-flex items-center gap-1.5 rounded-full bg-red-500/10 px-2 py-0.5 ring-1 ring-inset ring-red-500/30 text-red-600 dark:text-red-400">
            <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
            <strong className="tabular-nums">{stats.crit}</strong>
            <span>Critical</span>
          </div>
        )}
        {stats.high > 0 && (
          <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-500/10 px-2 py-0.5 ring-1 ring-inset ring-orange-500/30 text-orange-600 dark:text-orange-400">
            <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
            <strong className="tabular-nums">{stats.high}</strong>
            <span>High</span>
          </div>
        )}
        <div className="ml-auto text-muted-foreground">
          Approve to accept the rubric&apos;s score, or <span className="font-medium text-foreground">Open</span> to adjust a component.
        </div>
      </div>

      {/* Cards */}
      <ul className="space-y-3">
        {items.map((it) => {
          const cat = it.category as RiskCategory;
          const catColor = RISK_CATEGORY_COLORS[cat] ?? "#64748B";
          const catLabel = RISK_CATEGORY_LABELS[cat] ?? cat;
          const breakdown = it.severity_breakdown;
          const band = breakdown?.band ?? "High";
          const bandTheme = REVIEW_BAND_THEME[band] ?? REVIEW_BAND_THEME.High;
          const isApproving = approving === it.id;

          return (
            <li
              key={it.id}
              className={`group overflow-hidden rounded-xl border border-border bg-card transition-all ${
                isApproving
                  ? "scale-[0.99] opacity-50"
                  : "hover:border-primary/30 hover:shadow-sm"
              }`}
            >
              <div className="flex">
                {/* Band rail */}
                <div className={`w-1 shrink-0 ${bandTheme.rail}`} />

                <div className="flex-1 p-4">
                  <div className="flex items-start gap-4">
                    {/* Severity number block */}
                    <div className="flex shrink-0 flex-col items-center">
                      <div className={`text-3xl font-bold leading-none tabular-nums ${bandTheme.score}`}>
                        {it.severity}
                      </div>
                      <div className="mt-0.5 text-[9px] font-medium uppercase tracking-wider text-muted-foreground">
                        of 10
                      </div>
                    </div>

                    {/* Main body */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ring-1 ring-inset ${bandTheme.pill}`}>
                          {band}
                        </span>
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset"
                          style={{
                            backgroundColor: `${catColor}10`,
                            color: catColor,
                            // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
                            ['--tw-ring-color' as any]: `${catColor}40`,
                          }}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: catColor }}
                          />
                          {catLabel}
                        </span>
                        {breakdown?.vertical && (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {breakdown.vertical.replace("_", " ")}
                          </span>
                        )}
                        {it.source_signal?.source && (
                          <span className="text-[10px] text-muted-foreground">
                            · {it.source_signal.source}
                          </span>
                        )}
                      </div>

                      <h3 className="mt-2 text-sm font-medium leading-snug text-foreground line-clamp-2">
                        {it.title}
                      </h3>

                      {/* Component score grid — readable at a glance */}
                      {breakdown && (
                        <div className="mt-3 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                          {COMPONENT_ORDER.map((slug) => {
                            const c = breakdown.components[slug];
                            if (!c) return null;
                            return (
                              <div
                                key={slug}
                                className="rounded-md border border-border bg-muted/30 px-2 py-1.5"
                                title={`${COMPONENT_FULL[slug]}: ${c.score} × ${c.weight} = ${(c.score * c.weight).toFixed(2)}`}
                              >
                                <div className="text-[9px] font-medium uppercase tracking-wider text-muted-foreground">
                                  {COMPONENT_SHORT[slug] ?? slug}
                                </div>
                                <div className="mt-0.5 flex items-baseline gap-1">
                                  <span className="text-sm font-semibold tabular-nums text-foreground">
                                    {Number.isInteger(c.score) ? c.score : c.score.toFixed(1)}
                                  </span>
                                  <span className="text-[9px] text-muted-foreground">
                                    ×{c.weight}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Sub-line: composition + freshness */}
                      {breakdown && (
                        <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[10px] text-muted-foreground tabular-nums">
                          <span>
                            Base <strong className="text-foreground/80">{breakdown.base_score}</strong>
                          </span>
                          <span>+</span>
                          <span>
                            Freshness{" "}
                            <strong className="text-foreground/80">
                              {breakdown.freshness_adj >= 0 ? "+" : ""}{breakdown.freshness_adj}
                            </strong>
                          </span>
                          <span>=</span>
                          <strong className={bandTheme.score}>{it.severity}</strong>
                        </p>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex shrink-0 flex-col gap-2">
                      <Link
                        href={`/risks/${it.id}`}
                        className="inline-flex items-center justify-center gap-1 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Open
                      </Link>
                      <button
                        onClick={() => approve(it.id)}
                        disabled={isApproving}
                        className="inline-flex items-center justify-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {isApproving ? "…" : "Approve"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}


export default function AlertsPage() {
  const { alerts, total, counts, loading, fetchAlerts, fetchCounts, updateAlertStatus } =
    useAlertStore();
  const [toast, setToast] = useState<{ message: string; variant: "info" | "success" | "warning" | "error" } | null>(null);
  const [confirmEscalation, setConfirmEscalation] = useState<{ alertId: string; alertTitle: string } | null>(null);
  const [tab, setTab] = useState<"alerts" | "review">("alerts");
  const onToast = useCallback(
    (m: string, v: "info" | "success" | "warning" | "error") => setToast({ message: m, variant: v }),
    []
  );

  useEffect(() => {
    fetchAlerts();
    fetchCounts();
  }, [fetchAlerts, fetchCounts]);

  const handleStatusChange = useCallback(
    async (alertId: string, alertTitle: string, newStatus: AlertStatus) => {
      // Escalation requires confirmation
      if (newStatus === "escalated") {
        setConfirmEscalation({ alertId, alertTitle });
        return;
      }

      const actionMsg = await updateAlertStatus(alertId, newStatus);
      if (actionMsg) {
        const variant =
          newStatus === "resolved"
            ? "success"
            : newStatus === "investigating"
            ? "info"
            : "info";
        setToast({ message: actionMsg, variant });
      }
    },
    [updateAlertStatus]
  );

  const handleConfirmEscalation = useCallback(async () => {
    if (!confirmEscalation) return;
    const actionMsg = await updateAlertStatus(confirmEscalation.alertId, "escalated");
    setConfirmEscalation(null);
    if (actionMsg) {
      setToast({ message: actionMsg, variant: "warning" });
    }
  }, [confirmEscalation, updateAlertStatus]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Alerts &amp; Review</h1>
          <p className="text-sm text-muted-foreground">
            {tab === "alerts"
              ? `${total} alerts total`
              : "Human-in-the-loop review queue for rubric-scored severity ≥ 8"}
          </p>
        </div>
        {tab === "alerts" && (
          <div className="flex gap-3">
            <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-1 dark:border-red-500/30 dark:bg-red-500/10">
              <span className="text-xs text-red-700 dark:text-red-400">{counts.critical} Critical</span>
            </div>
            <div className="rounded-lg border border-yellow-300 bg-yellow-50 px-3 py-1 dark:border-yellow-500/30 dark:bg-yellow-500/10">
              <span className="text-xs text-yellow-700 dark:text-yellow-400">{counts.warning} Warning</span>
            </div>
            <div className="rounded-lg border border-blue-300 bg-blue-50 px-3 py-1 dark:border-blue-500/30 dark:bg-blue-500/10">
              <span className="text-xs text-blue-700 dark:text-blue-400">{counts.info} Info</span>
            </div>
          </div>
        )}
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 border-b border-border">
        <button
          onClick={() => setTab("alerts")}
          className={`px-4 py-2 text-sm font-medium transition-colors ${
            tab === "alerts"
              ? "border-b-2 border-primary text-primary"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Alerts
        </button>
        <button
          onClick={() => setTab("review")}
          className={`inline-flex items-center gap-1 px-4 py-2 text-sm font-medium transition-colors ${
            tab === "review"
              ? "border-b-2 border-primary text-primary"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Gauge className="h-3.5 w-3.5" />
          Severity Review Queue
        </button>
      </div>

      {tab === "review" ? (
        <ReviewQueuePanel onToast={onToast} />
      ) : loading ? (
        <LoadingSpinner />
      ) : alerts.length === 0 ? (
        <EmptyState message="No alerts yet. Process signals to generate alerts." />
      ) : (
        <div className="space-y-2">
          {alerts.map((alert) => {
            const StatusIcon = STATUS_ICONS[alert.status] || CheckCircle2;
            const riskCat = alert.risk_item?.category as RiskCategory | undefined;
            const levelColor = ALERT_LEVEL_COLORS[alert.level as AlertLevel] || "#64748B";
            const catColor = riskCat ? RISK_CATEGORY_COLORS[riskCat] || levelColor : levelColor;
            const catLabel = riskCat ? RISK_CATEGORY_LABELS[riskCat] || riskCat : null;

            return (
              <div
                key={alert.id}
                className="flex overflow-hidden rounded-lg border border-border bg-card transition hover:border-primary/30"
              >
                {/* Category color accent bar */}
                <div
                  className="w-1 shrink-0"
                  style={{ backgroundColor: catColor }}
                />

                <div className="flex flex-1 items-start justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant={alert.level}>{toTitleCase(alert.level)}</Badge>
                      <Badge variant={alert.status}>{toTitleCase(alert.status)}</Badge>
                      {catLabel && (
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                          style={{
                            backgroundColor: `${catColor}15`,
                            color: catColor,
                            border: `1px solid ${catColor}30`,
                          }}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: catColor }}
                          />
                          {catLabel}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-sm font-medium text-foreground">
                      {alert.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                      {alert.description}
                    </p>
                    <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
                      <span>{formatDateTime(alert.created_at)}</span>
                      {alert.acknowledged_by && (
                        <>
                          <span>|</span>
                          <span className="flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" />
                            {alert.acknowledged_by}
                          </span>
                        </>
                      )}
                    </div>
                    {alert.risk_item && (
                      <a
                        href={`/risks/${alert.risk_item.id}`}
                        className="mt-1 text-xs text-primary hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        View Risk Details →
                      </a>
                    )}
                  </div>
                  <div className="flex flex-shrink-0 items-center gap-2">
                    <StatusIcon className="h-4 w-4 text-muted-foreground" />
                    <select
                      value={alert.status}
                      onChange={(e) =>
                        handleStatusChange(
                          alert.id,
                          alert.title,
                          e.target.value as AlertStatus
                        )
                      }
                      className="rounded border border-input bg-background px-2 py-1 text-xs text-foreground"
                    >
                      {STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>
                          {toTitleCase(s)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Escalation confirmation dialog */}
      {confirmEscalation && (
        <ConfirmDialog
          title="Escalate Alert"
          message={`Are you sure you want to escalate "${confirmEscalation.alertTitle}"? This will increase the linked risk severity by +1 and mark it as critical. The risk management team will be notified.`}
          onConfirm={handleConfirmEscalation}
          onCancel={() => setConfirmEscalation(null)}
        />
      )}

      {/* Toast notification */}
      {toast && (
        <Toast
          message={toast.message}
          variant={toast.variant}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}

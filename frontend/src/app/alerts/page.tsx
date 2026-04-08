"use client";

import { useEffect, useState, useCallback } from "react";
import { useAlertStore } from "@/stores/useAlertStore";
import Badge from "@/components/shared/Badge";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import EmptyState from "@/components/shared/EmptyState";
import { formatDateTime } from "@/lib/utils";
import { RISK_CATEGORY_LABELS, RISK_CATEGORY_COLORS, ALERT_LEVEL_COLORS } from "@/lib/constants";
import type { AlertStatus, AlertLevel, RiskCategory } from "@/lib/types";
import {
  CheckCircle2,
  Search,
  AlertTriangle,
  RotateCcw,
  ShieldCheck,
  X,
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

export default function AlertsPage() {
  const { alerts, total, counts, loading, fetchAlerts, fetchCounts, updateAlertStatus } =
    useAlertStore();
  const [toast, setToast] = useState<{ message: string; variant: "info" | "success" | "warning" | "error" } | null>(null);
  const [confirmEscalation, setConfirmEscalation] = useState<{ alertId: string; alertTitle: string } | null>(null);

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
          <h1 className="text-2xl font-bold text-foreground">Alerts</h1>
          <p className="text-sm text-muted-foreground">{total} alerts total</p>
        </div>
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
      </div>

      {loading ? (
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

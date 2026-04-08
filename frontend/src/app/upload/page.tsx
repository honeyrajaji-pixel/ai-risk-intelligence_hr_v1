"use client";

import { useState, useCallback, useEffect } from "react";
import api from "@/lib/api";
import Badge from "@/components/shared/Badge";
import type { RawSignal } from "@/lib/types";
import {
  Upload,
  CheckCircle,
  XCircle,
  Database,
  Clock,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Filter,
  RefreshCw,
} from "lucide-react";

/* ── constants ─────────────────────────────────────────── */
const SIGNAL_TYPES = [
  { value: "model_monitoring", label: "Model Monitoring KPIs" },
  { value: "fraud_alerts", label: "Fraud Alerts" },
  { value: "credit_metrics", label: "Credit Metrics" },
  { value: "data_quality", label: "Data Quality Scores" },
  { value: "operational_incidents", label: "Operational Incidents" },
];

const SOURCE_META: Record<string, { label: string; variant: string }> = {
  rss_bis: { label: "BIS", variant: "info" },
  rss_ecb: { label: "ECB", variant: "info" },
  rss_reuters: { label: "Reuters", variant: "warning" },
  newsapi: { label: "NewsAPI", variant: "default" },
  csv_upload: { label: "CSV Upload", variant: "medium" },
};

/* ── types ──────────────────────────────────────────────── */
interface UploadResult {
  filename: string;
  signal_type: string;
  total_rows: number;
  new_signals: number;
  duplicates_skipped: number;
}

interface SignalSummary {
  total: number;
  processed: number;
  pending: number;
  recent_24h: number;
  by_source: Record<string, number>;
}

/* ── component ─────────────────────────────────────────── */
export default function UploadPage() {
  /* upload state */
  const [signalType, setSignalType] = useState("model_monitoring");
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  /* data inventory state */
  const [summary, setSummary] = useState<SignalSummary | null>(null);
  const [signals, setSignals] = useState<RawSignal[]>([]);
  const [signalTotal, setSignalTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [sourceFilter, setSourceFilter] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<boolean | null>(null);
  const [loadingInventory, setLoadingInventory] = useState(true);

  const pageSize = 10;
  const totalPages = Math.ceil(signalTotal / pageSize);

  /* ── fetch summary ───────────────────────────────────── */
  const fetchSummary = useCallback(async () => {
    try {
      const { data } = await api.get("/signals/summary");
      setSummary(data);
    } catch {
      /* silent — summary is non-critical */
    }
  }, []);

  /* ── fetch signals list ──────────────────────────────── */
  const fetchSignals = useCallback(async () => {
    setLoadingInventory(true);
    try {
      const params: Record<string, string | number | boolean> = {
        page,
        page_size: pageSize,
      };
      if (sourceFilter) params.source = sourceFilter;
      if (statusFilter !== null) params.is_processed = statusFilter;

      const { data } = await api.get("/signals", { params });
      setSignals(data.items);
      setSignalTotal(data.total);
    } catch {
      setSignals([]);
      setSignalTotal(0);
    } finally {
      setLoadingInventory(false);
    }
  }, [page, sourceFilter, statusFilter]);

  /* ── initial load + re-fetch on filter change ────────── */
  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    fetchSignals();
  }, [fetchSignals]);

  /* ── upload handler ──────────────────────────────────── */
  const handleUpload = async (file: File) => {
    if (!file.name.endsWith(".csv")) {
      setError("Only CSV files are accepted");
      return;
    }

    setUploading(true);
    setError(null);
    setResult(null);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const { data } = await api.post(
        `/upload/csv?signal_type=${signalType}`,
        formData,
        { headers: { "Content-Type": "multipart/form-data" } }
      );
      setResult(data);
      // Refresh inventory after upload
      fetchSummary();
      fetchSignals();
    } catch (e: any) {
      setError(e.response?.data?.detail || e.message);
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragActive(false);
      if (e.dataTransfer.files[0]) handleUpload(e.dataTransfer.files[0]);
    },
    [signalType]
  );

  /* ── helpers ─────────────────────────────────────────── */
  const formatDate = (d: string) =>
    new Date(d).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  const handleSourceClick = (src: string) => {
    setSourceFilter((prev) => (prev === src ? null : src));
    setPage(1);
  };

  const handleStatusClick = (val: boolean | null) => {
    setStatusFilter((prev) => (prev === val ? null : val));
    setPage(1);
  };

  return (
    <div className="space-y-8">
      {/* ════════════════════════════════════════════════════ */}
      {/* SECTION 1: Upload Area                              */}
      {/* ════════════════════════════════════════════════════ */}
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            Upload & Data Inventory
          </h1>
          <p className="text-sm text-muted-foreground">
            Upload CSV files and explore all ingested signals
          </p>
        </div>

        {/* Signal type selector */}
        <div>
          <label className="mb-2 block text-sm text-muted-foreground">
            Signal Type
          </label>
          <div className="flex flex-wrap gap-2">
            {SIGNAL_TYPES.map((st) => (
              <button
                key={st.value}
                onClick={() => setSignalType(st.value)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  signalType === st.value
                    ? "bg-primary/20 text-primary"
                    : "bg-muted text-muted-foreground hover:bg-accent"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        {/* Drop zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`flex h-40 items-center justify-center rounded-lg border-2 border-dashed transition ${
            dragActive
              ? "border-primary bg-primary/10"
              : "border-input bg-muted/50"
          }`}
        >
          <div className="text-center">
            <Upload className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Drag & drop a CSV file here, or{" "}
              <label className="cursor-pointer text-primary hover:text-primary/80">
                browse
                <input
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) handleUpload(e.target.files[0]);
                  }}
                />
              </label>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Selected type:{" "}
              {SIGNAL_TYPES.find((s) => s.value === signalType)?.label}
            </p>
          </div>
        </div>

        {/* Upload progress */}
        {uploading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-muted border-t-primary" />
            Uploading and processing...
          </div>
        )}

        {/* Upload result */}
        {result && (
          <div className="rounded-lg border border-green-300 bg-green-50 p-4 dark:border-green-500/30 dark:bg-green-500/10">
            <div className="flex items-center gap-2">
              <CheckCircle className="h-5 w-5 text-green-600 dark:text-green-400" />
              <span className="font-medium text-green-600 dark:text-green-400">
                Upload Successful
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
              <div>
                <p className="text-xs text-muted-foreground">File</p>
                <p className="text-foreground">{result.filename}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Total Rows</p>
                <p className="text-foreground">{result.total_rows}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">New Signals</p>
                <p className="text-green-600 dark:text-green-400">
                  {result.new_signals}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  Duplicates Skipped
                </p>
                <p className="text-yellow-600 dark:text-yellow-400">
                  {result.duplicates_skipped}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Upload error */}
        {error && (
          <div className="rounded-lg border border-red-300 bg-red-50 p-4 dark:border-red-500/30 dark:bg-red-500/10">
            <div className="flex items-center gap-2">
              <XCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
              <span className="text-sm text-red-600 dark:text-red-400">
                {error}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ════════════════════════════════════════════════════ */}
      {/* SECTION 2: Data Inventory                           */}
      {/* ════════════════════════════════════════════════════ */}
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              Data Inventory
            </h2>
            <p className="text-sm text-muted-foreground">
              All ingested signals across every data source
            </p>
          </div>
          <button
            onClick={() => {
              fetchSummary();
              fetchSignals();
            }}
            className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {/* ── Stat cards ─────────────────────────────────── */}
        {summary && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard
              icon={<Database className="h-4 w-4" />}
              label="Total Signals"
              value={summary.total}
              color="blue"
            />
            <StatCard
              icon={<CheckCircle className="h-4 w-4" />}
              label="Processed"
              value={summary.processed}
              color="green"
            />
            <StatCard
              icon={<Clock className="h-4 w-4" />}
              label="Pending"
              value={summary.pending}
              color="amber"
            />
            <StatCard
              icon={<TrendingUp className="h-4 w-4" />}
              label="Last 24h"
              value={summary.recent_24h}
              color="purple"
            />
          </div>
        )}

        {/* ── Source breakdown ────────────────────────────── */}
        {summary && Object.keys(summary.by_source).length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Filter className="h-3.5 w-3.5" />
              Sources:
            </span>
            {Object.entries(summary.by_source)
              .sort(([, a], [, b]) => b - a)
              .map(([src, count]) => {
                const meta = SOURCE_META[src] || {
                  label: src,
                  variant: "default",
                };
                const isActive = sourceFilter === src;
                return (
                  <button
                    key={src}
                    onClick={() => handleSourceClick(src)}
                    className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                      isActive
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                    }`}
                  >
                    {meta.label}
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        isActive
                          ? "bg-primary/20 text-primary"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            {sourceFilter && (
              <button
                onClick={() => {
                  setSourceFilter(null);
                  setPage(1);
                }}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Clear
              </button>
            )}
          </div>
        )}

        {/* ── Status filter + table ──────────────────────── */}
        <div className="rounded-lg border border-border bg-card">
          {/* Filter bar */}
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <span className="text-xs text-muted-foreground">Status:</span>
            {(
              [
                { label: "All", value: null },
                { label: "Processed", value: true },
                { label: "Pending", value: false },
              ] as const
            ).map((opt) => (
              <button
                key={String(opt.value)}
                onClick={() => handleStatusClick(opt.value)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  statusFilter === opt.value
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
            <span className="ml-auto text-xs text-muted-foreground">
              {signalTotal.toLocaleString()} signal
              {signalTotal !== 1 ? "s" : ""}
            </span>
          </div>

          {/* Table */}
          {loadingInventory ? (
            <div className="flex items-center justify-center py-12">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-muted border-t-primary" />
            </div>
          ) : signals.length === 0 ? (
            <div className="py-12 text-center">
              <Database className="mx-auto mb-2 h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">
                No signals found
              </p>
              <p className="mt-1 text-xs text-muted-foreground/60">
                Upload a CSV or trigger ingestion to populate data
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="px-4 py-2.5 font-medium">Title</th>
                    <th className="px-4 py-2.5 font-medium">Source</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {signals.map((sig) => {
                    const meta = SOURCE_META[sig.source] || {
                      label: sig.source,
                      variant: "default",
                    };
                    return (
                      <tr
                        key={sig.id}
                        className="border-b border-border/50 transition hover:bg-muted/30"
                      >
                        <td className="max-w-xs truncate px-4 py-3 text-foreground">
                          {sig.title}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={meta.variant}>{meta.label}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={sig.is_processed ? "resolved" : "new"}
                          >
                            {sig.is_processed ? "Processed" : "Pending"}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                          {formatDate(sig.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border px-4 py-3">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="flex items-center gap-1 rounded-md px-2.5 py-1 text-xs text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <span className="text-xs text-muted-foreground">
                Page {page} of {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="flex items-center gap-1 rounded-md px-2.5 py-1 text-xs text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── stat card sub-component ───────────────────────────── */
const COLOR_MAP: Record<string, string> = {
  blue: "text-blue-500 bg-blue-500/10 dark:bg-blue-500/20",
  green: "text-green-500 bg-green-500/10 dark:bg-green-500/20",
  amber: "text-amber-500 bg-amber-500/10 dark:bg-amber-500/20",
  purple: "text-purple-500 bg-purple-500/10 dark:bg-purple-500/20",
};

function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  color: string;
}) {
  const cls = COLOR_MAP[color] || COLOR_MAP.blue;
  return (
    <div className="rounded-lg border border-border bg-card p-4 transition hover:border-primary/30 hover:shadow-sm">
      <div className={`mb-2 inline-flex rounded-lg p-2 ${cls}`}>{icon}</div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-xl font-bold text-foreground">
        {value.toLocaleString()}
      </p>
    </div>
  );
}

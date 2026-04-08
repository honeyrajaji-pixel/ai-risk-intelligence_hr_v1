"use client";

import { useState, useEffect } from "react";
import api from "@/lib/api";
import Badge from "@/components/shared/Badge";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import EmptyState from "@/components/shared/EmptyState";
import { FileText, RefreshCw, AlertTriangle, TrendingUp, Radio, FileSpreadsheet, Clipboard } from "lucide-react";
import { ExportDropdown, downloadCSV, copyToClipboard } from "@/components/shared/ExportDropdown";

/** Capitalise first letter of each word */
const toTitleCase = (s: string) =>
  s.replace(/\b\w/g, (c) => c.toUpperCase());

interface DigestData {
  id: string;
  digest_date: string;
  summary: string;
  top_risks: {
    id: string;
    title: string;
    category: string;
    severity: number;
    summary: string;
  }[];
  category_breakdown: Record<string, { count: number; avg_severity: number }>;
  new_signals_count: number;
  critical_alerts_count: number;
  created_at: string;
}

export default function DigestPage() {
  const [digest, setDigest] = useState<DigestData | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchLatest = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get("/digests/latest");
      setDigest(data);
    } catch (err: any) {
      if (err?.response?.status === 404) {
        setDigest(null);
      } else {
        setError("Failed to load digest");
      }
    }
    setLoading(false);
  };

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      await api.post("/digests/generate");
      await fetchLatest();
    } catch {
      setError("Failed to generate digest");
    }
    setGenerating(false);
  };

  useEffect(() => {
    fetchLatest();
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Daily Risk Digest</h1>
          <p className="text-sm text-muted-foreground">
            AI-generated daily risk summary for executives
          </p>
        </div>
        <div className="flex items-center gap-2">
          {digest && (
            <ExportDropdown
              options={[
                {
                  label: "Export CSV",
                  icon: FileSpreadsheet,
                  onClick: () =>
                    downloadCSV(`/export/risks/csv`, `digest-risks-${digest.digest_date}.csv`),
                },
                {
                  label: "Copy Summary",
                  icon: Clipboard,
                  onClick: () =>
                    copyToClipboard(
                      `Risk Digest — ${digest.digest_date}\n\n${digest.summary}\n\nTop Risks:\n${
                        digest.top_risks
                          ?.map((r) => `• [${r.severity}/10] ${r.title}`)
                          .join("\n") || "None"
                      }`
                    ),
                },
              ]}
            />
          )}
          <button
            onClick={handleGenerate}
            disabled={generating}
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${generating ? "animate-spin" : ""}`} />
            {generating ? "Generating..." : "Generate Now"}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
          {error}
        </div>
      )}

      {!digest ? (
        <EmptyState message="No digests available yet. Click 'Generate Now' to create one." />
      ) : (
        <>
          {/* Digest Header */}
          <div className="rounded-lg border border-border bg-card p-5">
            <div className="mb-4 flex items-center gap-3">
              <FileText className="h-5 w-5 text-primary" />
              <h2 className="text-lg font-semibold text-foreground">
                Digest for{" "}
                {new Date(digest.digest_date).toLocaleDateString("en-US", {
                  weekday: "long",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </h2>
            </div>

            {/* Stats Row */}
            <div className="mb-4 grid grid-cols-3 gap-4">
              <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 p-3">
                <Radio className="h-4 w-4 text-blue-500 dark:text-blue-400" />
                <div>
                  <p className="text-xs text-muted-foreground">New Signals</p>
                  <p className="text-lg font-semibold text-foreground">
                    {digest.new_signals_count}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 p-3">
                <TrendingUp className="h-4 w-4 text-yellow-500 dark:text-yellow-400" />
                <div>
                  <p className="text-xs text-muted-foreground">Risk Items</p>
                  <p className="text-lg font-semibold text-foreground">
                    {digest.top_risks?.length || 0}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 p-3">
                <AlertTriangle className="h-4 w-4 text-red-500 dark:text-red-400" />
                <div>
                  <p className="text-xs text-muted-foreground">Critical Alerts</p>
                  <p className="text-lg font-semibold text-foreground">
                    {digest.critical_alerts_count}
                  </p>
                </div>
              </div>
            </div>

            {/* Summary */}
            <div className="rounded-lg border border-border bg-muted/50 p-4">
              <h3 className="mb-2 text-sm font-medium text-card-foreground">
                Executive Summary
              </h3>
              <div className="text-sm leading-relaxed text-muted-foreground whitespace-pre-line">
                {digest.summary
                  .replace(/\*\*(.*?)\*\*/g, "$1")
                  .split("\n")
                  .filter((line) => line.trim())
                  .map((line, i) => (
                    <p key={i} className={i > 0 ? "mt-2" : ""}>
                      {line.trim()}
                    </p>
                  ))}
              </div>
            </div>
          </div>

          {/* Category Breakdown */}
          {digest.category_breakdown &&
            Object.keys(digest.category_breakdown).length > 0 && (
              <div className="rounded-lg border border-border bg-card p-5">
                <h3 className="mb-3 text-sm font-medium text-card-foreground">
                  Category Breakdown
                </h3>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                  {Object.entries(digest.category_breakdown)
                    .sort(([, a], [, b]) => b.count - a.count)
                    .map(([cat, data]) => (
                      <div
                        key={cat}
                        className="rounded-lg border border-border bg-muted/50 p-4"
                      >
                        <div className="flex items-center justify-between">
                          <Badge variant={cat as any}>{toTitleCase(cat)}</Badge>
                          <span className={`text-xs font-medium ${
                            data.avg_severity >= 7
                              ? "text-red-500 dark:text-red-400"
                              : data.avg_severity >= 4
                              ? "text-yellow-600 dark:text-yellow-400"
                              : "text-green-600 dark:text-green-400"
                          }`}>
                            {data.avg_severity}/10
                          </span>
                        </div>
                        <div className="mt-2 flex items-baseline gap-2">
                          <span className="text-2xl font-bold text-foreground">
                            {data.count}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {data.count === 1 ? "risk" : "risks"}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className={`h-full rounded-full ${
                              data.avg_severity >= 7
                                ? "bg-red-500"
                                : data.avg_severity >= 4
                                ? "bg-yellow-500"
                                : "bg-green-500"
                            }`}
                            style={{ width: `${(data.avg_severity / 10) * 100}%` }}
                          />
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

          {/* Top Risks */}
          {digest.top_risks && digest.top_risks.length > 0 && (
            <div className="rounded-lg border border-border bg-card p-5">
              <h3 className="mb-3 text-sm font-medium text-card-foreground">
                Top {digest.top_risks.length} Risks by Severity
              </h3>
              <div className="space-y-2">
                {digest.top_risks.map((risk, idx) => (
                  <div
                    key={risk.id}
                    className="rounded-lg border border-border bg-muted/50 p-4 transition-all hover:border-primary/30"
                  >
                    <div className="flex items-start gap-3">
                      {/* Rank */}
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                        {idx + 1}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Badge variant={risk.category as any}>
                            {toTitleCase(risk.category)}
                          </Badge>
                          <Badge
                            variant={
                              risk.severity >= 8
                                ? "critical"
                                : risk.severity >= 5
                                ? "warning"
                                : "info"
                            }
                          >
                            {risk.severity}/10
                          </Badge>
                        </div>
                        <h4 className="mt-1.5 text-sm font-medium text-foreground">
                          {risk.title}
                        </h4>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          {risk.summary}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

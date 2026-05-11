"use client";

import { useEffect, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useRiskStore } from "@/stores/useRiskStore";
import { useContextStore } from "@/stores/useContextStore";
import Badge from "@/components/shared/Badge";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import EmptyState from "@/components/shared/EmptyState";
import { ExportDropdown, downloadCSV, copyToClipboard } from "@/components/shared/ExportDropdown";
import { Clipboard, FileSpreadsheet, X, Shield } from "lucide-react";
import { RISK_CATEGORY_LABELS, RISK_CATEGORY_COLORS, SUBCATEGORY_LABELS } from "@/lib/constants";
import { formatDateTime } from "@/lib/utils";
import Link from "next/link";
import type { RiskCategory } from "@/lib/types";

/** Capitalise first letter of each word */
const toTitleCase = (s: string) =>
  s.replace(/\b\w/g, (c) => c.toUpperCase());

const CATEGORIES: RiskCategory[] = [
  "credit", "fraud", "market", "operational", "model", "regulatory", "climate", "cyber",
];

export default function RisksPage() {
  const { risks, total, filters, subcategories, loading, fetchRisks, fetchSubcategories, setFilters } = useRiskStore();
  const { selectedDomain } = useContextStore();
  const searchParams = useSearchParams();
  const idsParam = searchParams.get("ids");

  // Apply IDs filter from URL (from briefing cluster "View Risks")
  useEffect(() => {
    if (idsParam) {
      const idCount = idsParam.split(",").length;
      setFilters({ ids: idsParam, page: 1, page_size: Math.max(idCount, 50) });
    } else if (filters.ids) {
      // Clear IDs filter if URL no longer has it
      setFilters({ ids: undefined });
    }
  }, [idsParam]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    fetchRisks();
  }, [fetchRisks, filters]);

  // Fetch subcategories when category changes
  useEffect(() => {
    fetchSubcategories(filters.category);
  }, [filters.category, fetchSubcategories]);

  const handleCategoryClick = (cat: RiskCategory | undefined) => {
    setFilters({ category: cat, subcategory: undefined });
  };

  const handleSubcategoryClick = (slug: string | undefined) => {
    setFilters({ subcategory: slug });
  };

  // Filter subcategories that have at least 1 risk or are always shown for the category
  const visibleSubcategories = subcategories.filter((sc) => sc.count > 0);

  return (
    <div className="space-y-6">
      {/* Cluster filter banner */}
      {idsParam && (
        <div className="flex items-center justify-between rounded-lg border border-primary/30 bg-primary/5 px-4 py-3">
          <div className="flex items-center gap-2 text-sm">
            <Shield className="h-4 w-4 text-primary" />
            <span className="text-foreground font-medium">
              Viewing {total} risks from threat cluster
            </span>
          </div>
          <Link
            href="/risks"
            className="flex items-center gap-1 text-xs text-primary hover:underline"
          >
            <X className="h-3 w-3" />
            Clear filter
          </Link>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Risk Items</h1>
          <p className="text-sm text-muted-foreground">{total} risks identified</p>
        </div>
        <ExportDropdown
          options={[
            {
              label: "Export CSV",
              icon: FileSpreadsheet,
              onClick: () => {
                const params = new URLSearchParams();
                if (filters.category) params.set("category", filters.category);
                if (filters.subcategory) params.set("subcategory", filters.subcategory);
                const qs = params.toString();
                return downloadCSV(`/export/risks/csv${qs ? `?${qs}` : ""}`, "risks.csv");
              },
            },
            {
              label: "Copy Summary",
              icon: Clipboard,
              onClick: () => {
                const text = risks
                  .map((r) => `[${r.severity}/10] ${r.title} (${r.category})`)
                  .join("\n");
                return copyToClipboard(text || "No risks to copy");
              },
            },
          ]}
        />
      </div>

      {/* Time & Sort controls */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Time range pills */}
        <div className="flex items-center gap-1">
          <span className="text-[10px] text-muted-foreground uppercase tracking-wider mr-1">Time:</span>
          {([
            { label: "All Time", value: undefined },
            { label: "7 Days", value: 7 },
            { label: "30 Days", value: 30 },
            { label: "90 Days", value: 90 },
          ] as const).map((opt) => (
            <button
              key={opt.label}
              onClick={() => setFilters({ days: opt.value, page: 1 })}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                filters.days === opt.value
                  ? "bg-primary/15 text-primary"
                  : "bg-muted text-muted-foreground hover:bg-accent"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Date mode toggle */}
        <div className="flex items-center gap-1.5 ml-auto">
          <span className="text-[10px] text-muted-foreground">Date by:</span>
          <div className="flex rounded-md border border-border overflow-hidden">
            <button
              onClick={() => setFilters({ date_mode: "published" })}
              className={`px-2 py-0.5 text-[10px] font-medium transition-colors ${
                (filters.date_mode || "published") === "published"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Published
            </button>
            <button
              onClick={() => setFilters({ date_mode: "ingested" })}
              className={`px-2 py-0.5 text-[10px] font-medium transition-colors ${
                filters.date_mode === "ingested"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Ingested
            </button>
          </div>
        </div>

        {/* Sort selector */}
        <div className="flex items-center gap-1">
          <span className="text-[10px] text-muted-foreground uppercase tracking-wider mr-1">Sort:</span>
          <select
            value={filters.sort || "recent"}
            onChange={(e) => setFilters({ sort: e.target.value, page: 1 })}
            className="rounded-lg border border-input bg-background px-2.5 py-1 text-xs text-foreground"
          >
            <option value="recent">Most Recent</option>
            <option value="severity">Highest Severity</option>
          </select>
        </div>
      </div>

      {/* Category filter pills */}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => handleCategoryClick(undefined)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              !filters.category
                ? "bg-primary/20 text-primary"
                : "bg-muted text-muted-foreground hover:bg-accent"
            }`}
          >
            All
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => handleCategoryClick(cat)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                filters.category === cat
                  ? "text-foreground"
                  : "bg-muted text-muted-foreground hover:bg-accent"
              }`}
              style={
                filters.category === cat
                  ? { backgroundColor: `${RISK_CATEGORY_COLORS[cat]}25`, border: `1px solid ${RISK_CATEGORY_COLORS[cat]}40` }
                  : undefined
              }
            >
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: RISK_CATEGORY_COLORS[cat] }}
              />
              {RISK_CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        {/* Subcategory filter pills — shown when category is selected and subcategories with data exist */}
        {filters.category && visibleSubcategories.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pl-2 border-l-2 border-primary/20">
            <button
              onClick={() => handleSubcategoryClick(undefined)}
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                !filters.subcategory
                  ? "bg-primary/15 text-primary"
                  : "bg-muted/70 text-muted-foreground hover:bg-accent"
              }`}
            >
              All Themes
            </button>
            {visibleSubcategories.map((sc) => (
              <button
                key={sc.slug}
                onClick={() => handleSubcategoryClick(sc.slug)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                  filters.subcategory === sc.slug
                    ? "text-foreground"
                    : "bg-muted/70 text-muted-foreground hover:bg-accent"
                }`}
                style={
                  filters.subcategory === sc.slug && sc.color
                    ? { backgroundColor: `${sc.color}33` }
                    : undefined
                }
              >
                {sc.label}
                <span className="ml-1 text-[10px] opacity-60">({sc.count})</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : risks.length === 0 ? (
        <EmptyState message="No risk items found. Process signals to generate risks." />
      ) : (
        <div className="space-y-2">
          {risks.map((risk) => {
            const catColor = RISK_CATEGORY_COLORS[risk.category] || "#64748B";
            const catLabel = RISK_CATEGORY_LABELS[risk.category] || risk.category;

            return (
              <Link
                key={risk.id}
                href={`/risks/${risk.id}`}
                className="group block overflow-hidden rounded-lg border border-border bg-card transition hover:border-primary/30 hover:shadow-md"
              >
                <div className="flex">
                  {/* Category color accent bar */}
                  <div
                    className="w-1 shrink-0"
                    style={{ backgroundColor: catColor }}
                  />

                  <div className="flex flex-1 items-start justify-between gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        {/* Category tag with matching color */}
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
                        {risk.subcategory && (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {SUBCATEGORY_LABELS[risk.subcategory] || toTitleCase(risk.subcategory.replace(/_/g, " "))}
                          </span>
                        )}
                        {risk.alert_level && (
                          <Badge variant={risk.alert_level}>{toTitleCase(risk.alert_level)}</Badge>
                        )}
                      </div>

                      <h3 className="text-sm font-medium text-foreground line-clamp-1">
                        {risk.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                        {risk.summary}
                      </p>

                      <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                        <span>{formatDateTime(risk.published_at || risk.created_at)}</span>
                        {risk.regions_json?.length ? (
                          <>
                            <span>·</span>
                            <span>{risk.regions_json.slice(0, 3).join(", ")}</span>
                          </>
                        ) : null}
                      </div>

                      {risk.source_signal && (
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span className="font-medium">
                            {risk.source_signal.source
                              .replace("rss_", "")
                              .replace("newsapi", "NewsAPI")
                              .replace("csv_upload", "CSV Upload")
                              .replace(/_/g, " ")
                              .replace(/\b\w/g, (c: string) => c.toUpperCase())}
                          </span>
                          {risk.source_signal.published_at && (
                            <>
                              <span>·</span>
                              <span>{new Date(risk.source_signal.published_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
                            </>
                          )}
                          {risk.source_signal.source_url && (
                            <>
                              <span>·</span>
                              <a
                                href={risk.source_signal.source_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-primary hover:underline"
                                onClick={(e) => e.stopPropagation()}
                              >
                                View Original →
                              </a>
                            </>
                          )}
                        </div>
                      )}

                      {selectedDomain && risk.domain_impacts_json?.[selectedDomain] && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {risk.domain_impacts_json[selectedDomain].slice(0, 4).map((impact) => (
                            <span
                              key={impact.variable}
                              className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                impact.magnitude === "high" ? "bg-red-500/10 text-red-500" :
                                impact.magnitude === "medium" ? "bg-amber-500/10 text-amber-500" :
                                "bg-green-500/10 text-green-500"
                              }`}
                            >
                              {impact.direction === "increase" ? "\u2191" : impact.direction === "decrease" ? "\u2193" : "\u2195"}
                              {impact.variable.replace(/_/g, " ")}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Severity indicator */}
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <div
                        className="flex items-center justify-center rounded-lg px-2.5 py-1 text-xs font-bold text-white"
                        style={{
                          backgroundColor:
                            risk.severity >= 8
                              ? "#ef4444"
                              : risk.severity >= 6
                                ? "#f97316"
                                : risk.severity >= 4
                                  ? "#eab308"
                                  : "#22c55e",
                        }}
                      >
                        {risk.severity}/10
                      </div>
                      {selectedDomain && risk.domain_scores_json?.[selectedDomain] != null && (
                        <div
                          className="flex items-center justify-center rounded-lg px-2 py-0.5 text-[10px] font-bold text-white"
                          style={{
                            backgroundColor:
                              risk.domain_scores_json[selectedDomain] >= 8 ? "#ef4444" :
                              risk.domain_scores_json[selectedDomain] >= 6 ? "#f97316" :
                              risk.domain_scores_json[selectedDomain] >= 4 ? "#eab308" : "#22c55e",
                          }}
                        >
                          {selectedDomain.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())}: {risk.domain_scores_json[selectedDomain]}/10
                        </div>
                      )}
                      {/* Mini severity bar */}
                      <div className="h-1 w-14 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${risk.severity * 10}%`,
                            backgroundColor:
                              risk.severity >= 8
                                ? "#ef4444"
                                : risk.severity >= 6
                                  ? "#f97316"
                                  : risk.severity >= 4
                                    ? "#eab308"
                                    : "#22c55e",
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}

          {/* Pagination */}
          {total > filters.page_size && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <button
                onClick={() => setFilters({ page: filters.page - 1 })}
                disabled={filters.page <= 1}
                className="rounded bg-muted px-3 py-1 text-xs text-foreground disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-xs text-muted-foreground">
                Page {filters.page} of {Math.ceil(total / filters.page_size)}
              </span>
              <button
                onClick={() => setFilters({ page: filters.page + 1 })}
                disabled={filters.page >= Math.ceil(total / filters.page_size)}
                className="rounded bg-muted px-3 py-1 text-xs text-foreground disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

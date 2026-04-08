"use client";

import Badge from "@/components/shared/Badge";
import { useContextStore } from "@/stores/useContextStore";
import { RISK_CATEGORY_LABELS, RISK_CATEGORY_COLORS, SUBCATEGORY_LABELS } from "@/lib/constants";
import type { RiskItem, RiskCategory } from "@/lib/types";
import { ArrowRight } from "lucide-react";
import Link from "next/link";

function timeAgo(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

const toTitleCase = (s: string) =>
  s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export default function TopRiskCards({ risks }: { risks: RiskItem[] }) {
  const { selectedDomain } = useContextStore();

  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <h3 className="mb-4 text-sm font-medium text-card-foreground">Top Risks</h3>
      {risks.length > 0 ? (
        <div className="space-y-2">
          {risks.map((risk) => {
            const catColor =
              RISK_CATEGORY_COLORS[risk.category as RiskCategory] || "#64748B";
            const catLabel =
              RISK_CATEGORY_LABELS[risk.category as RiskCategory] || risk.category;

            return (
              <Link key={risk.id} href={`/risks/${risk.id}`} className="group block">
                <div className="flex overflow-hidden rounded-md border border-border transition-colors hover:border-primary/30">
                  {/* Category color bar */}
                  <div
                    className="w-1 shrink-0"
                    style={{ backgroundColor: catColor }}
                  />
                  <div className="flex-1 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {/* Category + subcategory tags */}
                        <div className="flex items-center gap-1.5 mb-1">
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
                            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                              {SUBCATEGORY_LABELS[risk.subcategory] || toTitleCase(risk.subcategory)}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-sm font-medium text-foreground">
                          {risk.title}
                        </p>
                        <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                          {risk.summary}
                        </p>
                      </div>
                      {/* Severity pill */}
                      <div
                        className="shrink-0 rounded-md px-2 py-0.5 text-xs font-bold text-white"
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
                          className="shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold text-white"
                          style={{
                            backgroundColor:
                              risk.domain_scores_json[selectedDomain] >= 8 ? "#ef4444" :
                              risk.domain_scores_json[selectedDomain] >= 6 ? "#f97316" :
                              risk.domain_scores_json[selectedDomain] >= 4 ? "#eab308" : "#22c55e",
                          }}
                        >
                          {selectedDomain.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())}: {risk.domain_scores_json[selectedDomain]}
                        </div>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-muted-foreground">
                      <span>{timeAgo(risk.created_at)}</span>
                      <span className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        View details
                        <ArrowRight className="h-2.5 w-2.5" />
                      </span>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="py-8 text-center text-sm text-muted-foreground">
          No risks processed yet. Process some signals to see top risks.
        </p>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { useSignalStore } from "@/stores/useSignalStore";
import { usePipelineStore } from "@/stores/usePipelineStore";
import Badge from "@/components/shared/Badge";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import EmptyState from "@/components/shared/EmptyState";
import PageHeader from "@/components/shared/PageHeader";
import { formatDateTime } from "@/lib/utils";
import { RefreshCw, Radio, Inbox } from "lucide-react";
import toast from "react-hot-toast";

/** Strip HTML tags + decode basic entities so signal content reads cleanly. */
function cleanSignalContent(html: string | undefined | null): string {
  if (!html) return "";
  // Remove any <a ...>...</a> wrappers (but keep inner text), then strip all tags.
  const stripped = html
    .replace(/<a\b[^>]*>/gi, "")
    .replace(/<\/a>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
  return stripped;
}

export default function SignalsPage() {
  const { signals, total, page, loading, fetchSignals } = useSignalStore();
  const { createJob } = usePipelineStore();
  const [ingesting, setIngesting] = useState(false);

  useEffect(() => {
    fetchSignals();
  }, [fetchSignals]);

  const handleIngest = async () => {
    setIngesting(true);
    const job = await createJob("ingest_signals");
    if (job) {
      toast.success("Ingestion job started \u2014 track progress on Pipeline page");
    } else {
      toast.error("Failed to start ingestion");
    }
    setTimeout(async () => {
      await fetchSignals();
      setIngesting(false);
    }, 3000);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Feeds"
        subtitle={`${total.toLocaleString()} signals ingested from external sources`}
        icon={Radio}
        actions={
          <button
            onClick={handleIngest}
            disabled={ingesting}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${ingesting ? "animate-spin" : ""}`} />
            {ingesting ? "Ingesting…" : "Trigger Ingestion"}
          </button>
        }
      />

      {loading ? (
        <LoadingSpinner />
      ) : signals.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No signals ingested yet"
          description="Click Trigger Ingestion to pull the latest items from configured RSS feeds and external sources."
        />
      ) : (
        <>
          <div className="space-y-2">
            {signals.map((signal) => {
              const clean = cleanSignalContent(signal.content).slice(0, 220);
              return (
                <div
                  key={signal.id}
                  className="group rounded-xl border border-border bg-card p-4 shadow-[0_1px_2px_0_rgb(0_0_0/0.03)] transition-[border-color,box-shadow] duration-150 hover:border-border/70 hover:shadow-[0_4px_14px_-6px_rgb(0_0_0/0.08)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-medium text-foreground leading-snug line-clamp-2">
                        {signal.title}
                      </h3>
                      {clean && (
                        <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground leading-relaxed">
                          {clean}
                        </p>
                      )}
                      <div className="mt-2.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="font-medium text-foreground/70">{signal.source}</span>
                        <span className="text-muted-foreground/50">·</span>
                        <span>{formatDateTime(signal.created_at)}</span>
                      </div>
                    </div>
                    <Badge
                      variant={signal.is_processed ? "resolved" : "new"}
                      weight="soft"
                    >
                      {signal.is_processed ? "Processed" : "Pending"}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>

          {total > 20 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <button
                onClick={() => fetchSignals(page - 1)}
                disabled={page <= 1}
                className="rounded bg-muted px-3 py-1 text-xs text-foreground disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-xs text-muted-foreground">
                Page {page} of {Math.ceil(total / 20)}
              </span>
              <button
                onClick={() => fetchSignals(page + 1)}
                disabled={page >= Math.ceil(total / 20)}
                className="rounded bg-muted px-3 py-1 text-xs text-foreground disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

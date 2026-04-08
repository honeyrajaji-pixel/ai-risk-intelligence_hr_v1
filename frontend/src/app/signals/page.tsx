"use client";

import { useEffect, useState } from "react";
import { useSignalStore } from "@/stores/useSignalStore";
import { usePipelineStore } from "@/stores/usePipelineStore";
import Badge from "@/components/shared/Badge";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import EmptyState from "@/components/shared/EmptyState";
import { formatDateTime } from "@/lib/utils";
import { RefreshCw } from "lucide-react";
import toast from "react-hot-toast";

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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Signal Feed</h1>
          <p className="text-sm text-muted-foreground">{total} signals ingested</p>
        </div>
        <button
          onClick={handleIngest}
          disabled={ingesting}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${ingesting ? "animate-spin" : ""}`} />
          {ingesting ? "Ingesting..." : "Trigger Ingestion"}
        </button>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : signals.length === 0 ? (
        <EmptyState message="No signals yet. Click 'Trigger Ingestion' to fetch from RSS feeds." />
      ) : (
        <>
          <div className="space-y-2">
            {signals.map((signal) => (
              <div
                key={signal.id}
                className="rounded-lg border border-border bg-card p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-medium text-foreground">
                      {signal.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                      {signal.content?.slice(0, 200)}
                    </p>
                    <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                      <span>{signal.source}</span>
                      <span>|</span>
                      <span>{formatDateTime(signal.created_at)}</span>
                    </div>
                  </div>
                  <Badge variant={signal.is_processed ? "resolved" : "new"}>
                    {signal.is_processed ? "Processed" : "Pending"}
                  </Badge>
                </div>
              </div>
            ))}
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

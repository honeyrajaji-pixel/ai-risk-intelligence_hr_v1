"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import type { PipelineJob } from "./types";

const TERMINAL_STATUSES = new Set(["completed", "failed", "cancelled"]);

interface UseSSEReturn {
  data: Partial<PipelineJob> | null;
  error: string | null;
  isConnected: boolean;
}

export function useSSE(url: string | null): UseSSEReturn {
  const [data, setData] = useState<Partial<PipelineJob> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const sourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!url) {
      setIsConnected(false);
      return;
    }

    const eventSource = new EventSource(url);
    sourceRef.current = eventSource;

    eventSource.addEventListener("job_update", (event) => {
      try {
        const parsed = JSON.parse(event.data);
        setData(parsed);
        setError(null);

        if (parsed.status && TERMINAL_STATUSES.has(parsed.status)) {
          eventSource.close();
          setIsConnected(false);
        }
      } catch (e) {
        setError("Failed to parse SSE data");
      }
    });

    eventSource.addEventListener("error", (event) => {
      // Check if this is a parse error event with data
      const messageEvent = event as MessageEvent;
      if (messageEvent.data) {
        try {
          const parsed = JSON.parse(messageEvent.data);
          setError(parsed.error || "Stream error");
        } catch {
          setError("Stream connection error");
        }
      }
      eventSource.close();
      setIsConnected(false);
    });

    eventSource.onopen = () => {
      setIsConnected(true);
      setError(null);
    };

    eventSource.onerror = () => {
      setIsConnected(false);
    };

    return () => {
      eventSource.close();
      sourceRef.current = null;
      setIsConnected(false);
    };
  }, [url]);

  return { data, error, isConnected };
}

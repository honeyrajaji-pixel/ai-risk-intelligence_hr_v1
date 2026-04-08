"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Search, Loader2 } from "lucide-react";
import { useGraphStore } from "@/stores/useGraphStore";
import type { GraphSearchResult } from "@/lib/types";

const LABEL_COLORS: Record<string, string> = {
  Risk: "bg-red-500/20 text-red-400 border-red-500/30",
  Entity: "bg-indigo-500/20 text-indigo-400 border-indigo-500/30",
  Region: "bg-green-500/20 text-green-400 border-green-500/30",
  Signal: "bg-purple-500/20 text-purple-400 border-purple-500/30",
};

interface GraphSearchProps {
  onEntrySelect?: (result: GraphSearchResult) => void;
}

export default function GraphSearch({ onEntrySelect }: GraphSearchProps = {}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { searchResults, loadingSearch, searchNodes, addPinnedFilter } =
    useGraphStore();

  // Debounced search
  const handleChange = useCallback(
    (value: string) => {
      setQuery(value);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        searchNodes(value);
        setOpen(true);
      }, value.trim() ? 300 : 0);
    },
    [searchNodes],
  );

  // Show suggestions on focus (fetch popular entities)
  const handleFocus = useCallback(() => {
    if (searchResults.length > 0) {
      setOpen(true);
    } else {
      // Fetch top entities as suggestions
      searchNodes("");
      setOpen(true);
    }
  }, [searchResults.length, searchNodes]);

  // Click outside to close
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleSelect = (result: GraphSearchResult) => {
    addPinnedFilter(result);
    onEntrySelect?.(result);
    setOpen(false);
    setQuery("");
    searchNodes("");
  };

  return (
    <div ref={containerRef} className="relative w-full max-w-md">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={query}
          onChange={(e) => handleChange(e.target.value)}
          onFocus={handleFocus}
          placeholder="Search entities, risks..."
          className="w-full rounded-lg border border-input bg-background py-2 pl-10 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
        />
        {loadingSearch && (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
        )}
      </div>

      {open && searchResults.length > 0 && (
        <div className="absolute z-50 mt-1 w-full rounded-lg border border-border bg-card shadow-xl">
          <div className="max-h-72 overflow-y-auto p-1">
            {searchResults.map((r) => (
              <button
                key={`${r.label}-${r.id}`}
                onClick={() => handleSelect(r)}
                className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-muted/50"
              >
                <span
                  className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                    LABEL_COLORS[r.label] || "bg-muted text-muted-foreground"
                  }`}
                >
                  {r.label}
                </span>
                <span className="flex-1 truncate text-foreground">
                  {r.display_name}
                </span>
                {r.severity != null && (
                  <span
                    className={`text-xs font-medium ${
                      r.severity >= 7 ? "text-red-400" : "text-muted-foreground"
                    }`}
                  >
                    {r.severity}/10
                  </span>
                )}
                {r.type && (
                  <span className="text-xs text-muted-foreground">
                    {r.type}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {open && query.trim() && !loadingSearch && searchResults.length === 0 && (
        <div className="absolute z-50 mt-1 w-full rounded-lg border border-border bg-card p-4 text-center text-sm text-muted-foreground shadow-xl">
          No results found
        </div>
      )}
    </div>
  );
}

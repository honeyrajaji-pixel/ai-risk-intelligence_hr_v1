"use client";

import { useState, useEffect, useRef } from "react";
import { Globe, X, Plus, ChevronDown, Building2 } from "lucide-react";
import { useContextStore } from "@/stores/useContextStore";
import { useDashboardStore } from "@/stores/useDashboardStore";
import { useRiskStore } from "@/stores/useRiskStore";
import { useAlertStore } from "@/stores/useAlertStore";
import { cn } from "@/lib/utils";
import api from "@/lib/api";

const REGION_GROUPS: Record<string, string[]> = {
  Africa: ["South Africa", "Nigeria", "Kenya", "Ghana", "Egypt", "Morocco"],
  Europe: ["United Kingdom", "Germany", "France", "Switzerland", "Netherlands"],
  Americas: ["United States", "Canada", "Brazil", "Mexico"],
  "Asia-Pacific": ["China", "Japan", "India", "Australia", "Singapore", "Hong Kong"],
  "Middle East": ["UAE", "Saudi Arabia", "Israel"],
  Global: ["Global"],
};

export function ContextBar() {
  const { selectedRegions, setRegions, clearRegions, selectedDomain, setDomain, hydrate } = useContextStore();
  const [open, setOpen] = useState(false);
  const [domains, setDomains] = useState<Array<{slug: string, name: string, variable_count: number}>>([]);
  const panelRef = useRef<HTMLDivElement>(null);

  // Hydrate from localStorage on mount (avoids SSR mismatch)
  useEffect(() => {
    hydrate();
  }, [hydrate]);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // Fetch domain list on mount
  useEffect(() => {
    api.get("/domains").then((res) => {
      setDomains(res.data);
    }).catch(() => {});
  }, []);

  // Re-fetch data when regions change
  useEffect(() => {
    const unsub = useContextStore.subscribe((state, prev) => {
      if (state.selectedRegions !== prev.selectedRegions) {
        useDashboardStore.getState().fetchSummary?.();
        useRiskStore.getState().fetchRisks?.();
        useAlertStore.getState().fetchAlerts?.();
      }
    });
    return unsub;
  }, []);

  // Re-fetch data when domain changes
  useEffect(() => {
    const unsub = useContextStore.subscribe((state, prev) => {
      if (state.selectedDomain !== prev.selectedDomain) {
        useDashboardStore.getState().fetchSummary?.();
        useRiskStore.getState().fetchRisks?.();
        useAlertStore.getState().fetchAlerts?.();
      }
    });
    return unsub;
  }, []);

  const toggleRegion = (region: string) => {
    if (selectedRegions.includes(region)) {
      setRegions(selectedRegions.filter((r) => r !== region));
    } else {
      setRegions([...selectedRegions, region]);
    }
  };

  const removeRegion = (region: string) => {
    setRegions(selectedRegions.filter((r) => r !== region));
  };

  const hasSelection = selectedRegions.length > 0;

  return (
    <div
      className="relative border-b border-border bg-muted/20 px-6 backdrop-blur supports-[backdrop-filter]:bg-muted/10"
      ref={panelRef}
    >
      <div className="flex h-11 items-center gap-3">
        {/* ── Region anchor ───────────────────────────────────── */}
        <button
          onClick={() => setOpen(!open)}
          className={cn(
            "group flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs font-medium transition-colors",
            "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            open && "bg-accent/60 text-foreground"
          )}
          aria-expanded={open}
        >
          <Globe className="h-3.5 w-3.5" />
          <span className="uppercase tracking-wider text-[10px]">Region</span>
          <ChevronDown
            className={cn(
              "h-3 w-3 text-muted-foreground transition-transform duration-200",
              open && "rotate-180"
            )}
          />
        </button>

        {!hasSelection ? (
          <span className="text-xs text-muted-foreground italic">
            All regions — click to scope
          </span>
        ) : (
          <>
            <div className="flex flex-1 flex-wrap items-center gap-1.5 min-w-0">
              {selectedRegions.map((region) => (
                <span
                  key={region}
                  className="group/chip inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary ring-1 ring-primary/15"
                >
                  {region}
                  <button
                    onClick={() => removeRegion(region)}
                    aria-label={`Remove ${region} filter`}
                    className="rounded-full p-0.5 text-primary/70 transition-colors hover:bg-primary/20 hover:text-primary"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              <button
                onClick={() => setOpen(!open)}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:border-primary/60 hover:text-primary"
              >
                <Plus className="h-3 w-3" />
                Add
              </button>
            </div>
            <button
              onClick={() => {
                clearRegions();
                setOpen(false);
              }}
              className="shrink-0 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
            >
              Clear all
            </button>
          </>
        )}

        {/* Separator */}
        <div className="mx-1 h-4 w-px bg-border" />

        {/* ── Domain selector ─────────────────────────────────── */}
        <div className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs transition-colors hover:bg-accent/60">
          <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="uppercase tracking-wider text-[10px] text-muted-foreground">
            Domain
          </span>
          <select
            value={selectedDomain || ""}
            onChange={(e) => setDomain(e.target.value || null)}
            className="rounded-md border-0 bg-transparent py-0 pl-1 pr-5 text-xs font-medium text-foreground focus:outline-none focus:ring-0 cursor-pointer"
          >
            <option value="">All</option>
            {domains.map((d) => (
              <option key={d.slug} value={d.slug}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ── Dropdown panel ──────────────────────────────────── */}
      {open && (
        <div className="absolute left-0 right-0 top-full z-40 border-b border-border bg-card px-6 py-4 shadow-[0_10px_30px_-12px_rgb(0_0_0/0.15)]">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Filter by region
            </p>
            <button
              onClick={() => setOpen(false)}
              className="text-[11px] text-muted-foreground transition-colors hover:text-foreground"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
            {Object.entries(REGION_GROUPS).map(([group, regions]) => (
              <div key={group}>
                <h4 className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group}
                </h4>
                <div className="space-y-0.5">
                  {regions.map((region) => {
                    const isSelected = selectedRegions.includes(region);
                    return (
                      <button
                        key={region}
                        onClick={() => toggleRegion(region)}
                        className={cn(
                          "block w-full rounded-md px-2 py-1 text-left text-[13px] transition-colors",
                          isSelected
                            ? "bg-primary/10 font-medium text-primary"
                            : "text-foreground/80 hover:bg-accent/70 hover:text-foreground"
                        )}
                      >
                        {region}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, Layers } from "lucide-react";
import api from "@/lib/api";
import { useContextStore } from "@/stores/useContextStore";
import { cn } from "@/lib/utils";

interface Vertical {
  slug: string;
  name: string;
  display_order: number;
  default_t1_codes: string[];
}

export default function VerticalSwitcher() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { selectedVertical, setVertical, hydrated, hydrate } = useContextStore();
  const [verticals, setVerticals] = useState<Vertical[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!hydrated) hydrate();
  }, [hydrated, hydrate]);

  useEffect(() => {
    api.get<Vertical[]>("/verticals").then((r) => setVerticals(r.data)).catch(() => {});
  }, []);

  // Sync from URL query param on mount
  useEffect(() => {
    const fromUrl = searchParams?.get("vertical");
    if (fromUrl && fromUrl !== selectedVertical) {
      setVertical(fromUrl);
    }
  }, [searchParams, selectedVertical, setVertical]);

  const current = verticals.find((v) => v.slug === selectedVertical);

  const onSelect = (slug: string) => {
    setVertical(slug);
    setOpen(false);
    // Mirror to URL — keeps shareable links accurate
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    params.set("vertical", slug);
    router.replace(`?${params.toString()}`);
  };

  if (verticals.length <= 1) return null;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium hover:border-primary/40 transition-colors"
      >
        <Layers className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-foreground">{current?.name ?? selectedVertical}</span>
        <ChevronDown className={cn("h-3 w-3 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="absolute right-0 mt-1 w-44 rounded-md border border-border bg-card shadow-md z-50">
          {verticals.map((v) => (
            <button
              key={v.slug}
              onClick={() => onSelect(v.slug)}
              className={cn(
                "flex w-full items-center justify-between px-3 py-1.5 text-xs hover:bg-accent/40 transition-colors",
                v.slug === selectedVertical ? "text-primary font-semibold" : "text-foreground"
              )}
            >
              {v.name}
              {v.slug === selectedVertical && <span className="text-[10px] text-primary">●</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

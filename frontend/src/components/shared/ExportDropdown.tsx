"use client";

import { useState, useRef, useEffect } from "react";
import { Download, FileSpreadsheet, Clipboard, Loader2 } from "lucide-react";
import toast from "react-hot-toast";

interface ExportOption {
  label: string;
  icon?: typeof Download;
  onClick: () => Promise<void> | void;
}

export function ExportDropdown({ options }: { options: ExportOption[] }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleClick = async (option: ExportOption) => {
    setLoading(option.label);
    try {
      await option.onClick();
      toast.success(`${option.label} complete`);
    } catch {
      toast.error(`${option.label} failed`);
    } finally {
      setLoading(null);
      setOpen(false);
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 rounded-md border border-border bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <Download className="h-3.5 w-3.5" />
        Export
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-1 min-w-[160px] rounded-md border border-border bg-card py-1 shadow-lg">
          {options.map((opt) => {
            const Icon = opt.icon || FileSpreadsheet;
            const isLoading = loading === opt.label;
            return (
              <button
                key={opt.label}
                onClick={() => handleClick(opt)}
                disabled={!!loading}
                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-foreground transition-colors hover:bg-muted disabled:opacity-50"
              >
                {isLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                )}
                {opt.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Helper: trigger CSV download from a backend export endpoint. */
export async function downloadCSV(url: string, filename: string) {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";
  const response = await fetch(`${baseUrl}${url}`);
  if (!response.ok) throw new Error("Export failed");
  const blob = await response.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Helper: copy text to clipboard. */
export async function copyToClipboard(text: string) {
  await navigator.clipboard.writeText(text);
}

"use client";

import { AlertCircle, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Empty-state surface for "no data" views. Supports a custom icon, headline,
 * longer description, and an optional action slot (e.g. a primary button).
 *
 * Backwards-compatible with the old `message`-only call-site.
 */
export default function EmptyState({
  icon: Icon = AlertCircle,
  title,
  message = "No data available",
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title?: string;
  message?: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/30 px-6 py-12 text-center",
        className
      )}
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-background ring-1 ring-border">
        <Icon className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} />
      </div>
      <h3 className="text-sm font-semibold text-foreground">{title ?? message}</h3>
      {description && (
        <p className="mt-1 max-w-sm text-xs text-muted-foreground leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

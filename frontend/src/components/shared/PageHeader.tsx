"use client";

import { type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Unified page header. Use at the top of any top-level page to get
 * consistent typography, spacing, and optional action/meta slots.
 *
 *   <PageHeader
 *     title="Risk Summary"
 *     subtitle="Real-time overview of your risk landscape"
 *     icon={LayoutDashboard}
 *     actions={<Button>Refresh</Button>}
 *   />
 *
 * The icon gets a subtle container ring (Linear-style). Actions slot is
 * right-aligned and shrink-resistant.
 */
export default function PageHeader({
  title,
  subtitle,
  icon: Icon,
  eyebrow,
  actions,
  meta,
  className,
}: {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  /** Tiny uppercase label above the title (optional breadcrumb replacement). */
  eyebrow?: string;
  actions?: React.ReactNode;
  /** Secondary row under subtitle — status chips, counts, filters summary. */
  meta?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="flex items-start gap-3 min-w-0">
        {Icon && (
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 ring-1 ring-primary/15">
            <Icon className="h-4 w-4 text-primary" />
          </div>
        )}
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {eyebrow}
            </p>
          )}
          <h1 className="text-2xl font-semibold tracking-tight text-foreground leading-tight">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1 text-sm text-muted-foreground leading-snug">
              {subtitle}
            </p>
          )}
          {meta && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {meta}
            </div>
          )}
        </div>
      </div>
      {actions && <div className="shrink-0 flex items-center gap-2">{actions}</div>}
    </div>
  );
}

"use client";

import { cn } from "@/lib/utils";

interface CardProps {
  children: React.ReactNode;
  className?: string;
  /** Adds a subtle hover lift. Use on clickable/linked cards. */
  hover?: boolean;
  /**
   * Elevation variant.
   * - "default" — bg-card + border + tiny shadow (the workhorse)
   * - "subtle"  — bg-muted/40, no shadow (for secondary sections inside a page)
   * - "raised"  — stronger shadow for floating surfaces (modals, dropdowns)
   */
  tone?: "default" | "subtle" | "raised";
  padding?: "none" | "sm" | "md" | "lg";
}

const TONE_STYLES: Record<NonNullable<CardProps["tone"]>, string> = {
  default: "bg-card border border-border shadow-[0_1px_2px_0_rgb(0_0_0/0.04)]",
  subtle:  "bg-muted/40 border border-border/70",
  raised:  "bg-card border border-border shadow-[0_10px_30px_-12px_rgb(0_0_0/0.15)]",
};

const PADDING_STYLES: Record<NonNullable<CardProps["padding"]>, string> = {
  none: "",
  sm: "p-3",
  md: "p-5",
  lg: "p-6",
};

export default function Card({
  children,
  className,
  hover = false,
  tone = "default",
  padding = "md",
}: CardProps) {
  return (
    <div
      className={cn(
        "rounded-xl text-card-foreground transition-[transform,box-shadow,border-color] duration-200 ease-out",
        TONE_STYLES[tone],
        hover &&
          "hover:-translate-y-[1px] hover:border-border/70 hover:shadow-[0_6px_20px_-8px_rgb(0_0_0/0.10)]",
        PADDING_STYLES[padding],
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * Lightweight header for Card contents. Use `title` for the primary heading
 * and `action` for a trailing slot (buttons, counts, links).
 *
 * Backwards-compatible: if `children` are passed directly it renders them
 * as-is (existing callers keep working).
 */
export function CardHeader({
  children,
  title,
  subtitle,
  action,
  className,
}: {
  children?: React.ReactNode;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  // Legacy callers pass text via `children` — keep that path untouched.
  if (children && !title) {
    return (
      <div className={cn("mb-4 text-sm font-medium text-muted-foreground", className)}>
        {children}
      </div>
    );
  }

  return (
    <div className={cn("mb-4 flex items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        {title && (
          <h3 className="text-sm font-semibold text-foreground leading-tight">
            {title}
          </h3>
        )}
        {subtitle && (
          <p className="mt-0.5 text-xs text-muted-foreground leading-snug">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

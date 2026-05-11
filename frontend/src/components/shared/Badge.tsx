"use client";

import { cn } from "@/lib/utils";

/**
 * Badge — a compact label with semantic color.
 *
 * Two axes:
 *   variant → semantic color (critical / warning / info / low / default / ...)
 *   weight  → visual treatment ("soft" = tinted, "outline" = no fill,
 *             "solid" = filled). Defaults to soft.
 *   size    → xs / sm
 *
 * Numbers render with tabular figures so counts line up across stacked badges.
 */

// Tokenized so each variant has a consistent {soft, outline, solid} triplet.
type Tone = {
  soft: string;
  outline: string;
  solid: string;
};

const TONES: Record<string, Tone> = {
  critical: {
    soft:    "bg-red-500/10 text-red-600 border-red-500/20 dark:bg-red-500/15 dark:text-red-400 dark:border-red-500/30",
    outline: "border-red-500/40 text-red-600 dark:text-red-400",
    solid:   "bg-red-500 text-white border-transparent",
  },
  high: {
    soft:    "bg-orange-500/10 text-orange-600 border-orange-500/20 dark:bg-orange-500/15 dark:text-orange-400 dark:border-orange-500/30",
    outline: "border-orange-500/40 text-orange-600 dark:text-orange-400",
    solid:   "bg-orange-500 text-white border-transparent",
  },
  warning: {
    soft:    "bg-amber-500/10 text-amber-700 border-amber-500/20 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30",
    outline: "border-amber-500/40 text-amber-700 dark:text-amber-400",
    solid:   "bg-amber-500 text-white border-transparent",
  },
  medium: {
    soft:    "bg-amber-500/10 text-amber-700 border-amber-500/20 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30",
    outline: "border-amber-500/40 text-amber-700 dark:text-amber-400",
    solid:   "bg-amber-500 text-white border-transparent",
  },
  info: {
    soft:    "bg-blue-500/10 text-blue-600 border-blue-500/20 dark:bg-blue-500/15 dark:text-blue-400 dark:border-blue-500/30",
    outline: "border-blue-500/40 text-blue-600 dark:text-blue-400",
    solid:   "bg-blue-500 text-white border-transparent",
  },
  low: {
    soft:    "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30",
    outline: "border-emerald-500/40 text-emerald-600 dark:text-emerald-400",
    solid:   "bg-emerald-500 text-white border-transparent",
  },
  default: {
    soft:    "bg-muted text-foreground/70 border-border",
    outline: "border-border text-foreground/70",
    solid:   "bg-foreground/80 text-background border-transparent",
  },
  // Alert statuses — reuse tones above
  new: {
    soft:    "bg-blue-500/10 text-blue-600 border-blue-500/20 dark:bg-blue-500/15 dark:text-blue-400 dark:border-blue-500/30",
    outline: "border-blue-500/40 text-blue-600 dark:text-blue-400",
    solid:   "bg-blue-500 text-white border-transparent",
  },
  acknowledged: {
    soft:    "bg-amber-500/10 text-amber-700 border-amber-500/20 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30",
    outline: "border-amber-500/40 text-amber-700 dark:text-amber-400",
    solid:   "bg-amber-500 text-white border-transparent",
  },
  investigating: {
    soft:    "bg-violet-500/10 text-violet-600 border-violet-500/20 dark:bg-violet-500/15 dark:text-violet-400 dark:border-violet-500/30",
    outline: "border-violet-500/40 text-violet-600 dark:text-violet-400",
    solid:   "bg-violet-500 text-white border-transparent",
  },
  resolved: {
    soft:    "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30",
    outline: "border-emerald-500/40 text-emerald-600 dark:text-emerald-400",
    solid:   "bg-emerald-500 text-white border-transparent",
  },
  escalated: {
    soft:    "bg-red-500/10 text-red-600 border-red-500/20 dark:bg-red-500/15 dark:text-red-400 dark:border-red-500/30",
    outline: "border-red-500/40 text-red-600 dark:text-red-400",
    solid:   "bg-red-500 text-white border-transparent",
  },
};

const SIZE_STYLES = {
  xs: "px-1.5 py-px text-[10px] gap-1",
  sm: "px-2 py-0.5 text-xs gap-1",
};

type Size = keyof typeof SIZE_STYLES;
type Weight = keyof Tone;

export default function Badge({
  variant = "default",
  weight = "soft",
  size = "sm",
  children,
  className,
}: {
  variant?: string;
  weight?: Weight;
  size?: Size;
  children: React.ReactNode;
  className?: string;
}) {
  const tone = TONES[variant] || TONES.default;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border font-medium transition-colors tabular-nums whitespace-nowrap",
        tone[weight],
        SIZE_STYLES[size],
        className
      )}
    >
      {children}
    </span>
  );
}

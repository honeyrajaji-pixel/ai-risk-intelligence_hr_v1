"use client";

import { cn } from "@/lib/utils";

/**
 * Content-placeholder that shimmers while data is loading. Use instead of
 * the generic LoadingSpinner on pages where the final layout is known —
 * perceived latency drops substantially compared to a centered spinner.
 *
 * Uses Tailwind's `animate-pulse` (soft opacity breathing) which works in
 * both light and dark themes with the `bg-muted` token.
 */
export default function Skeleton({
  className,
  as: Tag = "div",
}: {
  className?: string;
  as?: keyof JSX.IntrinsicElements;
}) {
  return (
    <Tag
      aria-hidden
      className={cn("animate-pulse rounded-md bg-muted/70", className)}
    />
  );
}

/** Common composition: a stack of 3 skeleton bars at descending widths. */
export function SkeletonLines({ count = 3, className }: { count?: number; className?: string }) {
  const widths = ["w-11/12", "w-10/12", "w-7/12", "w-8/12", "w-9/12"];
  return (
    <div className={cn("space-y-2", className)}>
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} className={cn("h-3", widths[i % widths.length])} />
      ))}
    </div>
  );
}

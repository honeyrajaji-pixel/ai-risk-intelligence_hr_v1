"use client";

import { cn } from "@/lib/utils";

/**
 * Numbered section marker — small primary-tinted pill + title.
 *
 * Used to label every top-level section across pages so the flow is easy
 * to point at when explaining. Examples:
 *   <SectionMarker number="S1" title="Shock Controls" />
 *   <SectionMarker number="C2" title="Threat Cluster" icon={<Shield ... />} />
 */
export default function SectionMarker({
  number,
  title,
  icon,
  className,
}: {
  number: string;
  title: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <span className="inline-flex h-5 items-center rounded-md bg-primary px-1.5 text-[10px] font-bold uppercase tracking-wide tabular-nums text-primary-foreground shadow-sm">
        {number}
      </span>
      {icon && <span className="text-muted-foreground">{icon}</span>}
      <span className="text-sm font-semibold leading-tight text-foreground">
        {title}
      </span>
    </div>
  );
}

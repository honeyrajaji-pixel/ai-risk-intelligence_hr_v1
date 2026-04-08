"use client";

import { AlertCircle } from "lucide-react";

export default function EmptyState({ message = "No data available" }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg bg-muted/30 p-12 text-muted-foreground">
      <AlertCircle className="mb-3 h-10 w-10" />
      <p className="text-sm">{message}</p>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  XCircle,
  FileText,
  Info,
  CheckCheck,
} from "lucide-react";
import { useNotificationStore } from "@/stores/useNotificationStore";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/utils";
import type { AppNotification } from "@/lib/types";

const ICON_MAP: Record<string, typeof AlertTriangle> = {
  critical_risk: AlertTriangle,
  pipeline_failure: XCircle,
  digest_ready: FileText,
  system_alert: Info,
};

const COLOR_MAP: Record<string, string> = {
  critical_risk: "text-red-500",
  pipeline_failure: "text-orange-500",
  digest_ready: "text-green-500",
  system_alert: "text-blue-500",
};

export function NotificationPanel({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { notifications, markAsRead, markAllAsRead } = useNotificationStore();

  const handleClick = async (n: AppNotification) => {
    if (!n.is_read) await markAsRead(n.id);
    if (n.link) {
      router.push(n.link);
      onClose();
    }
  };

  return (
    <div className="max-h-80 overflow-y-auto">
      {notifications.length === 0 ? (
        <p className="px-4 py-8 text-center text-xs text-muted-foreground">
          No notifications yet
        </p>
      ) : (
        <>
          {notifications.slice(0, 10).map((n) => {
            const Icon = ICON_MAP[n.type] || Info;
            const color = COLOR_MAP[n.type] || "text-muted-foreground";
            return (
              <button
                key={n.id}
                onClick={() => handleClick(n)}
                className={cn(
                  "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50",
                  !n.is_read && "bg-primary/5"
                )}
              >
                <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", color)} />
                <div className="min-w-0 flex-1">
                  <p className={cn(
                    "truncate text-xs",
                    n.is_read ? "text-muted-foreground" : "font-medium text-foreground"
                  )}>
                    {n.title}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                    {n.message}
                  </p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground/60">
                    {n.created_at ? timeAgo(n.created_at) : ""}
                  </p>
                </div>
                {!n.is_read && (
                  <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" />
                )}
              </button>
            );
          })}
          {notifications.some((n) => !n.is_read) && (
            <div className="border-t border-border px-4 py-2">
              <button
                onClick={() => markAllAsRead()}
                className="flex w-full items-center justify-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                <CheckCheck className="h-3 w-3" />
                Mark all as read
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Bell, Search, Loader2, CheckCircle2, XCircle } from "lucide-react";
import ThemeToggle from "@/components/shared/ThemeToggle";
import VerticalSwitcher from "@/components/layout/VerticalSwitcher";
import { usePipelineStore } from "@/stores/usePipelineStore";
import { useNotificationStore } from "@/stores/useNotificationStore";
import { NotificationPanel } from "@/components/layout/NotificationPanel";
import { cn } from "@/lib/utils";

type DropdownTab = "notifications" | "pipeline";

export function Header() {
  const router = useRouter();
  const { activeJobs, fetchActiveJobs } = usePipelineStore();
  const { unreadCount, fetchUnreadCount, fetchNotifications } = useNotificationStore();
  const [showDropdown, setShowDropdown] = useState(false);
  const [activeTab, setActiveTab] = useState<DropdownTab>("notifications");
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchActiveJobs();
    fetchUnreadCount();
    const jobInterval = setInterval(fetchActiveJobs, 15000);
    const notifInterval = setInterval(fetchUnreadCount, 30000);
    return () => {
      clearInterval(jobInterval);
      clearInterval(notifInterval);
    };
  }, [fetchActiveJobs, fetchUnreadCount]);

  // Fetch full notifications when dropdown opens on the notifications tab
  useEffect(() => {
    if (showDropdown && activeTab === "notifications") {
      fetchNotifications();
    }
  }, [showDropdown, activeTab, fetchNotifications]);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const runningCount = activeJobs.filter(
    (j) => j.status === "running" || j.status === "pending"
  ).length;

  const badgeCount = Math.max(unreadCount, runningCount);

  return (
    <header className="flex h-16 items-center justify-between border-b border-border bg-background px-6">
      {/* Search */}
      <div className="flex w-96 items-center gap-2 rounded-full border border-input bg-muted/50 px-4 py-2 transition-all focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
        <Search className="h-4 w-4 text-muted-foreground" />
        <input
          type="text"
          placeholder="Search risks, signals, entities..."
          className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
      </div>

      {/* Actions */}
      <div className="flex items-center gap-3">
        <VerticalSwitcher />
        <ThemeToggle />

        {/* Notification Bell */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setShowDropdown(!showDropdown)}
            className="relative rounded-lg p-2 transition-colors hover:bg-accent"
          >
            <Bell className="h-5 w-5 text-muted-foreground" />
            {badgeCount > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                {badgeCount > 9 ? "9+" : badgeCount}
              </span>
            )}
          </button>

          {showDropdown && (
            <div className="absolute right-0 top-full z-50 mt-2 w-80 rounded-lg border border-border bg-card shadow-lg">
              {/* Tab Headers */}
              <div className="flex border-b border-border">
                <button
                  onClick={() => setActiveTab("notifications")}
                  className={cn(
                    "flex-1 px-4 py-2.5 text-xs font-semibold transition-colors",
                    activeTab === "notifications"
                      ? "border-b-2 border-primary text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Notifications
                  {unreadCount > 0 && (
                    <span className="ml-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                      {unreadCount}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setActiveTab("pipeline")}
                  className={cn(
                    "flex-1 px-4 py-2.5 text-xs font-semibold transition-colors",
                    activeTab === "pipeline"
                      ? "border-b-2 border-primary text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Pipeline
                  {runningCount > 0 && (
                    <span className="ml-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-500 px-1 text-[10px] font-bold text-white">
                      {runningCount}
                    </span>
                  )}
                </button>
              </div>

              {/* Tab Content */}
              {activeTab === "notifications" ? (
                <NotificationPanel onClose={() => setShowDropdown(false)} />
              ) : (
                <div className="max-h-64 overflow-y-auto">
                  {activeJobs.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                      No active pipeline jobs
                    </p>
                  ) : (
                    activeJobs.slice(0, 8).map((job) => (
                      <button
                        key={job.id}
                        onClick={() => {
                          setShowDropdown(false);
                          router.push("/risk-processing");
                        }}
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/50"
                      >
                        {job.status === "running" || job.status === "pending" ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
                        ) : job.status === "completed" ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-green-500" />
                        ) : (
                          <XCircle className="h-4 w-4 shrink-0 text-red-500" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-foreground">
                            {job.job_type.replace(/_/g, " ")}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {job.status_message || job.status}
                          </p>
                        </div>
                        {(job.status === "running" || job.status === "pending") && (
                          <span className="text-[11px] font-medium text-primary">
                            {job.progress}%
                          </span>
                        )}
                      </button>
                    ))
                  )}
                </div>
              )}

              {/* Footer */}
              <div className="border-t border-border px-4 py-2">
                <button
                  onClick={() => {
                    setShowDropdown(false);
                    router.push(activeTab === "notifications" ? "/alerts" : "/risk-processing");
                  }}
                  className="w-full text-center text-xs font-medium text-primary hover:underline"
                >
                  {activeTab === "notifications" ? "View All Alerts" : "View Risk Processing"}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground">
          V
        </div>
      </div>
    </header>
  );
}

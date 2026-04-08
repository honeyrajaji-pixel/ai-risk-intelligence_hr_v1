"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Settings as SettingsIcon,
  Key,
  Cpu,
  Clock,
  Activity,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Save,
  Database,
  Server,
  Zap,
  AlertTriangle,
} from "lucide-react";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { cn } from "@/lib/utils";
import toast from "react-hot-toast";

const TABS = [
  { id: "api-keys", label: "API Keys", icon: Key },
  { id: "processing", label: "Processing", icon: Cpu },
  { id: "schedule", label: "Schedule", icon: Clock },
  { id: "health", label: "System Health", icon: Activity },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<TabId>("api-keys");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <SettingsIcon className="h-6 w-6" />
          Settings
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure platform behavior, API integrations, and monitoring
        </p>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 rounded-lg border border-border bg-muted/30 p-1">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-all",
              activeTab === tab.id
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === "api-keys" && <ApiKeysTab />}
      {activeTab === "processing" && <ProcessingTab />}
      {activeTab === "schedule" && <ScheduleTab />}
      {activeTab === "health" && <HealthTab />}
    </div>
  );
}

/* ── API Keys Tab ─────────────────────────────────────────────────── */

function ApiKeysTab() {
  const { apiKeyStatus, fetchApiKeyStatus } = useSettingsStore();

  useEffect(() => {
    fetchApiKeyStatus();
  }, [fetchApiKeyStatus]);

  const keys = [
    { name: "OpenAI", key: "openai", description: "Powers AI analysis pipeline (GPT-4o, embeddings)" },
    { name: "NewsAPI", key: "newsapi", description: "Fetches financial news articles" },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-card p-6">
        <h2 className="text-lg font-semibold text-foreground">API Key Status</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Keys are configured via environment variables. Shown here for verification only.
        </p>
        <div className="mt-4 space-y-3">
          {keys.map((k) => {
            const value = apiKeyStatus?.[k.key] || "loading...";
            const isSet = value !== "not_set" && value !== "loading...";
            return (
              <div
                key={k.key}
                className="flex items-center justify-between rounded-lg border border-border bg-muted/20 px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  {isSet ? (
                    <CheckCircle2 className="h-5 w-5 text-green-500" />
                  ) : (
                    <XCircle className="h-5 w-5 text-red-500" />
                  )}
                  <div>
                    <p className="text-sm font-medium text-foreground">{k.name}</p>
                    <p className="text-xs text-muted-foreground">{k.description}</p>
                  </div>
                </div>
                <code className="rounded bg-muted px-2 py-1 text-xs text-muted-foreground">
                  {value}
                </code>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ── Processing Tab ───────────────────────────────────────────────── */

function ProcessingTab() {
  const { processingConfig, fetchProcessingConfig, updateProcessingConfig } = useSettingsStore();
  const [batchSize, setBatchSize] = useState(10);
  const [threshold, setThreshold] = useState(7);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchProcessingConfig();
  }, [fetchProcessingConfig]);

  useEffect(() => {
    if (processingConfig) {
      setBatchSize(processingConfig.batch_size);
      setThreshold(processingConfig.alert_severity_threshold);
    }
  }, [processingConfig]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateProcessingConfig({
        batch_size: batchSize,
        alert_severity_threshold: threshold,
      });
      toast.success("Processing config updated");
    } catch {
      toast.error("Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-card p-6">
      <h2 className="text-lg font-semibold text-foreground">Processing Configuration</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Control how signals are processed through the AI pipeline
      </p>
      <div className="mt-6 space-y-6">
        {/* Batch Size */}
        <div>
          <label className="block text-sm font-medium text-foreground">
            Batch Size
          </label>
          <p className="text-xs text-muted-foreground">
            Number of signals to process per auto-processing cycle (1–100)
          </p>
          <input
            type="number"
            min={1}
            max={100}
            value={batchSize}
            onChange={(e) => setBatchSize(Number(e.target.value))}
            className="mt-2 w-32 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
          />
        </div>

        {/* Severity Threshold */}
        <div>
          <label className="block text-sm font-medium text-foreground">
            Alert Severity Threshold
          </label>
          <p className="text-xs text-muted-foreground">
            Minimum severity (1–10) to auto-create alerts for detected risks
          </p>
          <div className="mt-2 flex items-center gap-3">
            <input
              type="range"
              min={1}
              max={10}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-48"
            />
            <span className={cn(
              "rounded-full px-3 py-1 text-sm font-bold",
              threshold >= 8 ? "bg-red-500/20 text-red-400" :
              threshold >= 5 ? "bg-yellow-500/20 text-yellow-400" :
              "bg-green-500/20 text-green-400"
            )}>
              {threshold}/10
            </span>
          </div>
        </div>

        <button
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : "Save Changes"}
        </button>
      </div>
    </div>
  );
}

/* ── Toggle Switch Component ─────────────────────────────────────── */

function Toggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-primary/50 focus:ring-offset-2 focus:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-primary" : "bg-muted"
      )}
    >
      <span
        className={cn(
          "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out",
          checked ? "translate-x-5" : "translate-x-0"
        )}
      />
    </button>
  );
}

/* ── Schedule Tab ─────────────────────────────────────────────────── */

function ScheduleTab() {
  const { scheduleConfig, fetchScheduleConfig, updateScheduleConfig } = useSettingsStore();
  const [form, setForm] = useState({
    rss: 30, newsapi: 60, processing: 10, digest: 6,
    rss_enabled: true, newsapi_enabled: true, processing_enabled: true, digest_enabled: true,
  });
  const [saving, setSaving] = useState(false);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  useEffect(() => {
    fetchScheduleConfig();
  }, [fetchScheduleConfig]);

  useEffect(() => {
    if (scheduleConfig) {
      setForm({
        rss: Math.round(scheduleConfig.rss_interval / 60),
        newsapi: Math.round(scheduleConfig.newsapi_interval / 60),
        processing: Math.round(scheduleConfig.processing_interval / 60),
        digest: scheduleConfig.digest_hour,
        rss_enabled: scheduleConfig.rss_enabled ?? true,
        newsapi_enabled: scheduleConfig.newsapi_enabled ?? true,
        processing_enabled: scheduleConfig.processing_enabled ?? true,
        digest_enabled: scheduleConfig.digest_enabled ?? true,
      });
    }
  }, [scheduleConfig]);

  const handleToggle = async (enabledKey: string, newValue: boolean) => {
    setTogglingKey(enabledKey);
    setForm((prev) => ({ ...prev, [enabledKey]: newValue }));
    try {
      await updateScheduleConfig({ [enabledKey]: newValue });
      toast.success(`${enabledKey.replace("_enabled", "").replace("_", " ")} ${newValue ? "enabled" : "disabled"}`);
    } catch {
      setForm((prev) => ({ ...prev, [enabledKey]: !newValue }));
      toast.error("Failed to update");
    } finally {
      setTogglingKey(null);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateScheduleConfig({
        rss_interval: form.rss * 60,
        newsapi_interval: form.newsapi * 60,
        processing_interval: form.processing * 60,
        digest_hour: form.digest,
      });
      toast.success("Schedule updated");
    } catch {
      toast.error("Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const scheduleItems = [
    {
      label: "RSS Feed Ingestion",
      description: "Fetch signals from all configured RSS feeds (BIS, ECB, SARB, custom sources)",
      key: "rss" as const,
      enabledKey: "rss_enabled" as const,
      unit: "min",
      min: 5,
      max: 120,
      icon: Zap,
    },
    {
      label: "NewsAPI Ingestion",
      description: "Fetch financial risk news from NewsAPI",
      key: "newsapi" as const,
      enabledKey: "newsapi_enabled" as const,
      unit: "min",
      min: 5,
      max: 240,
      icon: Zap,
    },
    {
      label: "Signal Processing",
      description: "Automatically process unprocessed signals through AI pipeline",
      key: "processing" as const,
      enabledKey: "processing_enabled" as const,
      unit: "min",
      min: 1,
      max: 60,
      icon: Cpu,
    },
    {
      label: "Daily Digest Generation",
      description: "Generate daily risk intelligence digest summary",
      key: "digest" as const,
      enabledKey: "digest_enabled" as const,
      unit: "hour (UTC)",
      min: 0,
      max: 23,
      icon: Clock,
    },
  ];

  const enabledCount = [form.rss_enabled, form.newsapi_enabled, form.processing_enabled, form.digest_enabled].filter(Boolean).length;

  return (
    <div className="space-y-6">
      {/* Overview card */}
      <div className="rounded-lg border border-border bg-card p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Automated Schedules</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Control which automated tasks run and how often. Toggle individual tasks on or off.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-full bg-muted px-3 py-1.5">
            <span className={`h-2 w-2 rounded-full ${enabledCount > 0 ? "bg-green-500" : "bg-red-500"}`} />
            <span className="text-xs font-medium text-foreground">
              {enabledCount}/4 Active
            </span>
          </div>
        </div>
      </div>

      {/* Schedule items */}
      <div className="space-y-3">
        {scheduleItems.map((item) => {
          const isEnabled = form[item.enabledKey];
          return (
            <div
              key={item.key}
              className={cn(
                "rounded-lg border bg-card p-5 transition-all",
                isEnabled ? "border-border" : "border-border/50 opacity-60"
              )}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-start gap-3">
                  <div className={cn(
                    "mt-0.5 rounded-lg p-2",
                    isEnabled ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                  )}>
                    <item.icon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-foreground">{item.label}</p>
                      {isEnabled && (
                        <span className="inline-flex items-center rounded-full bg-green-500/10 px-2 py-0.5 text-[10px] font-medium text-green-500 border border-green-500/20">
                          Active
                        </span>
                      )}
                      {!isEnabled && (
                        <span className="inline-flex items-center rounded-full bg-zinc-500/10 px-2 py-0.5 text-[10px] font-medium text-zinc-400 border border-zinc-500/20">
                          Paused
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{item.description}</p>
                  </div>
                </div>
                <Toggle
                  checked={isEnabled}
                  onChange={(v) => handleToggle(item.enabledKey, v)}
                  disabled={togglingKey === item.enabledKey}
                />
              </div>

              {/* Interval config — only show when enabled */}
              {isEnabled && (
                <div className="mt-4 ml-11 flex items-center gap-3">
                  <span className="text-xs text-muted-foreground">
                    {item.key === "digest" ? "Run at" : "Run every"}
                  </span>
                  <input
                    type="number"
                    min={item.min}
                    max={item.max}
                    value={form[item.key]}
                    onChange={(e) => setForm({ ...form, [item.key]: Number(e.target.value) })}
                    className="w-20 rounded-md border border-input bg-background px-2 py-1 text-center text-sm text-foreground"
                  />
                  <span className="text-xs text-muted-foreground">{item.unit}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Save button */}
      <button
        onClick={handleSave}
        disabled={saving}
        className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
      >
        <Save className="h-4 w-4" />
        {saving ? "Saving..." : "Save Interval Changes"}
      </button>
    </div>
  );
}

/* ── System Health Tab ────────────────────────────────────────────── */

function HealthTab() {
  const { systemHealth, fetchSystemHealth, loading } = useSettingsStore();

  const refresh = useCallback(() => {
    fetchSystemHealth();
  }, [fetchSystemHealth]);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 15000);
    return () => clearInterval(interval);
  }, [refresh]);

  const serviceIcons: Record<string, typeof Database> = {
    postgresql: Database,
    redis: Server,
    neo4j: Activity,
    qdrant: Zap,
  };

  return (
    <div className="space-y-4">
      {/* Service Status */}
      <div className="rounded-lg border border-border bg-card p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Service Status</h2>
            <p className="mt-1 text-sm text-muted-foreground">Real-time connectivity checks</p>
          </div>
          <button
            onClick={refresh}
            disabled={loading}
            className="rounded-md p-2 text-muted-foreground hover:bg-muted"
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {systemHealth &&
            Object.entries(systemHealth.services).map(([name, status]) => {
              const Icon = serviceIcons[name] || Server;
              const connected = status === "connected";
              return (
                <div
                  key={name}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border px-4 py-3",
                    connected
                      ? "border-green-500/30 bg-green-500/5"
                      : "border-red-500/30 bg-red-500/5"
                  )}
                >
                  <Icon className={cn("h-5 w-5", connected ? "text-green-500" : "text-red-500")} />
                  <div>
                    <p className="text-sm font-medium capitalize text-foreground">{name}</p>
                    <p className={cn("text-xs", connected ? "text-green-500" : "text-red-500")}>
                      {status}
                    </p>
                  </div>
                </div>
              );
            })}
        </div>
      </div>

      {/* Pipeline Metrics */}
      <div className="rounded-lg border border-border bg-card p-6">
        <h2 className="text-lg font-semibold text-foreground">Pipeline Metrics</h2>
        <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: "Total Signals", value: systemHealth?.total_signals ?? "—", icon: Database },
            { label: "Total Risks", value: systemHealth?.total_risks ?? "—", icon: AlertTriangle },
            { label: "Total Alerts", value: systemHealth?.total_alerts ?? "—", icon: Zap },
            { label: "Processing Backlog", value: systemHealth?.processing_backlog ?? "—", icon: Cpu },
          ].map((m) => (
            <div key={m.label} className="rounded-lg border border-border bg-muted/20 p-4">
              <div className="flex items-center gap-2 text-muted-foreground">
                <m.icon className="h-4 w-4" />
                <span className="text-xs">{m.label}</span>
              </div>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {typeof m.value === "number" ? m.value.toLocaleString() : m.value}
              </p>
            </div>
          ))}
        </div>
        <div className="mt-4 flex gap-4 text-sm text-muted-foreground">
          <span>Queue depth: <strong className="text-foreground">{systemHealth?.queue_depth ?? "—"}</strong></span>
          <span>Running jobs: <strong className="text-foreground">{systemHealth?.running_jobs ?? "—"}</strong></span>
        </div>
      </div>
    </div>
  );
}

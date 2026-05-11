"use client";

import { useEffect, useState } from "react";
import { useScenarioStore } from "@/stores/useScenarioStore";
import Card from "@/components/shared/Card";
import Badge from "@/components/shared/Badge";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import EmptyState from "@/components/shared/EmptyState";
import Link from "next/link";
import {
  TrendingUp,
  Globe,
  Shield,
  AlertTriangle,
  FileText,
  Settings,
  FlaskConical,
  Play,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  ArrowUpRight,
  Minus,
  BarChart3,
  Zap,
  Target,
  Eye,
  Plus,
  X,
  Trash2,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Trigger type config                                                */
/* ------------------------------------------------------------------ */
const TRIGGER_ICONS: Record<string, React.ElementType> = {
  rate_change: TrendingUp,
  currency_shock: Globe,
  cyber_breach: Shield,
  credit_event: AlertTriangle,
  regulatory_change: FileText,
  custom: Settings,
};

const TRIGGER_COLORS: Record<string, string> = {
  rate_change: "info",
  currency_shock: "warning",
  cyber_breach: "critical",
  credit_event: "high",
  regulatory_change: "medium",
  custom: "default",
};

const TRIGGER_LABELS: Record<string, string> = {
  rate_change: "Rate Change",
  currency_shock: "Currency Shock",
  cyber_breach: "Cyber Breach",
  credit_event: "Credit Event",
  regulatory_change: "Regulatory Change",
  custom: "Custom",
};

/* ------------------------------------------------------------------ */
/*  Severity helpers                                                   */
/* ------------------------------------------------------------------ */
const SEVERITY_VARIANT: Record<string, string> = {
  HIGH: "critical",
  MEDIUM: "warning",
  LOW: "low",
};

/* ------------------------------------------------------------------ */
/*  Traffic light helpers                                              */
/* ------------------------------------------------------------------ */
const STATUS_COLOR: Record<string, string> = {
  GREEN: "bg-green-500",
  AMBER: "bg-amber-500",
  RED: "bg-red-500",
};

const STATUS_TEXT_COLOR: Record<string, string> = {
  GREEN: "text-green-600 dark:text-green-400",
  AMBER: "text-amber-600 dark:text-amber-400",
  RED: "text-red-600 dark:text-red-400",
};

function TrafficLight({ status }: { status: string | null }) {
  if (!status) return <span className="text-xs text-muted-foreground">--</span>;
  const upper = status.toUpperCase();
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block h-2.5 w-2.5 rounded-full ${STATUS_COLOR[upper] || "bg-slate-400"}`} />
      <span className={`text-xs font-medium ${STATUS_TEXT_COLOR[upper] || "text-muted-foreground"}`}>
        {upper}
      </span>
    </span>
  );
}

function StatusTransition({
  current,
  projected,
}: {
  current: string | null;
  projected: string | null;
}) {
  const degraded = isDegraded(current, projected);
  return (
    <span className={`inline-flex items-center gap-1 ${degraded ? "font-semibold" : ""}`}>
      <TrafficLight status={current} />
      <span className="text-muted-foreground mx-0.5">&#8594;</span>
      <TrafficLight status={projected} />
      {degraded && <Zap className="ml-1 h-3 w-3 text-red-500" />}
    </span>
  );
}

const STATUS_ORDER: Record<string, number> = { GREEN: 0, AMBER: 1, RED: 2 };

function isDegraded(current: string | null, projected: string | null): boolean {
  if (!current || !projected) return false;
  const c = STATUS_ORDER[current.toUpperCase()] ?? -1;
  const p = STATUS_ORDER[projected.toUpperCase()] ?? -1;
  return p > c;
}

/* ------------------------------------------------------------------ */
/*  Direction arrow                                                    */
/* ------------------------------------------------------------------ */
function DirectionArrow({ direction }: { direction: string }) {
  if (direction === "increase" || direction === "stress")
    return <ArrowUp className="h-3.5 w-3.5 text-red-500" />;
  if (direction === "decrease")
    return <ArrowDown className="h-3.5 w-3.5 text-green-500" />;
  if (direction === "volatile")
    return <ArrowUpRight className="h-3.5 w-3.5 text-amber-500" />;
  return <Minus className="h-3.5 w-3.5 text-muted-foreground" />;
}

/* ------------------------------------------------------------------ */
/*  KRI Threshold Bar (mini version of Risk Appetite)                  */
/* ------------------------------------------------------------------ */
function ThresholdBar({
  currentValue,
  projectedValue,
  greenMax,
  amberMax,
}: {
  currentValue: number | null;
  projectedValue: number | null;
  greenMax: number | null;
  amberMax: number | null;
}) {
  if (greenMax == null || amberMax == null) return null;
  const scaleMax = Math.max(greenMax, amberMax) * 1.4;

  return (
    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-red-500/20">
      <div
        className="absolute h-full bg-amber-500/30"
        style={{ width: `${(amberMax / scaleMax) * 100}%` }}
      />
      <div
        className="absolute h-full bg-green-500/40"
        style={{ width: `${(greenMax / scaleMax) * 100}%` }}
      />
      {/* Current value marker */}
      {currentValue != null && (
        <div
          className="absolute top-0 h-full w-0.5 bg-foreground/60"
          style={{ left: `${Math.min((currentValue / scaleMax) * 100, 100)}%` }}
          title={`Current: ${currentValue}`}
        />
      )}
      {/* Projected value marker */}
      {projectedValue != null && projectedValue !== currentValue && (
        <div
          className="absolute top-0 h-full w-1 bg-red-600 rounded-full"
          style={{ left: `${Math.min((projectedValue / scaleMax) * 100, 100)}%` }}
          title={`Projected: ${projectedValue}`}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Page component                                                     */
/* ------------------------------------------------------------------ */
export default function ScenariosPage() {
  const {
    scenarios,
    result,
    loading,
    runningId,
    error,
    fetchScenarios,
    runScenario,
    clearResult,
  } = useScenarioStore();
  const [showCreateForm, setShowCreateForm] = useState(false);

  useEffect(() => {
    fetchScenarios();
  }, [fetchScenarios]);

  /* ---- Error state ---- */
  if (error) {
    return (
      <div className="space-y-6">
        <Header onCreateClick={() => setShowCreateForm(true)} />
        <Card className="border-red-300 dark:border-red-700">
          <div className="flex items-center gap-3 p-4 text-red-600 dark:text-red-400">
            <AlertTriangle className="h-5 w-5" />
            <span className="text-sm">{error}</span>
          </div>
        </Card>
      </div>
    );
  }

  /* ---- Loading state ---- */
  if (loading) {
    return (
      <div className="space-y-6">
        <Header onCreateClick={() => setShowCreateForm(true)} />
        <LoadingSpinner />
      </div>
    );
  }

  /* ---- Result view ---- */
  if (result) {
    return <ResultView result={result} onBack={clearResult} />;
  }

  /* ---- Library view ---- */
  return (
    <div className="space-y-6">
      <Header onCreateClick={() => setShowCreateForm(true)} />

      {showCreateForm && (
        <CreateScenarioForm onClose={() => setShowCreateForm(false)} />
      )}

      {scenarios.length === 0 ? (
        <EmptyState message="No scenario templates found. Seed the database to get started." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {scenarios.map((sc) => (
            <ScenarioCard
              key={sc.id}
              scenario={sc}
              onRun={() => runScenario(sc.id)}
              running={runningId === sc.id}
              disabled={runningId !== null}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Header                                                             */
/* ------------------------------------------------------------------ */
function Header({ onCreateClick }: { onCreateClick: () => void }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Scenario Simulation</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          What-if analysis powered by risk intelligence and KRI thresholds
        </p>
      </div>
      <button
        onClick={onCreateClick}
        className="flex shrink-0 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
      >
        <Plus className="h-4 w-4" />
        New Scenario
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Create scenario form                                               */
/* ------------------------------------------------------------------ */
function CreateScenarioForm({ onClose }: { onClose: () => void }) {
  const { createScenario } = useScenarioStore();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [triggerType, setTriggerType] = useState("custom");
  const [keywords, setKeywords] = useState("");
  const [categories, setCategories] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !keywords.trim()) return;
    setSubmitting(true);
    await createScenario({
      name: name.trim(),
      description: description.trim(),
      trigger_type: triggerType,
      search_keywords: keywords.split(",").map((k) => k.trim()).filter(Boolean),
      search_categories: categories ? categories.split(",").map((c) => c.trim()).filter(Boolean) : [],
    });
    setSubmitting(false);
    onClose();
  };

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">Create Custom Scenario</h2>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-accent">
            <X className="h-4 w-4 text-muted-foreground" />
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Scenario Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Oil Price Spike $120/bbl"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Trigger Type
            </label>
            <select
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              {Object.entries(TRIGGER_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Description
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the scenario and its expected impact..."
            rows={2}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Search Keywords * (comma-separated)
          </label>
          <input
            type="text"
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            placeholder="e.g., oil, energy, fuel, petroleum"
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary"
            required
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Risk Categories (comma-separated, optional)
          </label>
          <input
            type="text"
            value={categories}
            onChange={(e) => setCategories(e.target.value)}
            placeholder="e.g., market_risk, credit_risk"
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border px-4 py-2 text-sm text-muted-foreground hover:bg-accent"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || !name.trim() || !keywords.trim()}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {submitting ? "Creating..." : "Create & Add to Library"}
          </button>
        </div>
      </form>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/*  Scenario card (library view)                                       */
/* ------------------------------------------------------------------ */
function ScenarioCard({
  scenario,
  onRun,
  running,
  disabled,
}: {
  scenario: any;
  onRun: () => void;
  running: boolean;
  disabled: boolean;
}) {
  const { deleteScenario } = useScenarioStore();
  const TriggerIcon = TRIGGER_ICONS[scenario.trigger_type] || Settings;
  const triggerVariant = TRIGGER_COLORS[scenario.trigger_type] || "default";
  const triggerLabel = TRIGGER_LABELS[scenario.trigger_type] || scenario.trigger_type;

  return (
    <Card hover className="flex flex-col justify-between">
      <div>
        {/* Title row */}
        <div className="mb-3 flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <TriggerIcon className="h-4 w-4" />
            </div>
            <h3 className="text-sm font-semibold text-foreground leading-tight">
              {scenario.name}
            </h3>
          </div>
          {!scenario.is_template && (
            <button
              onClick={() => deleteScenario(scenario.id)}
              className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              title="Delete scenario"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Trigger badge */}
        <div className="mb-3">
          <Badge variant={triggerVariant}>{triggerLabel}</Badge>
          {scenario.is_template && (
            <span className="ml-2 text-[10px] text-muted-foreground">Template</span>
          )}
        </div>

        {/* Description */}
        {scenario.description && (
          <p className="mb-3 text-xs text-muted-foreground line-clamp-2">
            {scenario.description}
          </p>
        )}

        {/* Keyword tags */}
        <div className="flex flex-wrap gap-1">
          {(scenario.search_keywords || []).slice(0, 5).map((kw: string) => (
            <span
              key={kw}
              className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
            >
              {kw}
            </span>
          ))}
          {(scenario.search_keywords || []).length > 5 && (
            <span className="text-[10px] text-muted-foreground">
              +{scenario.search_keywords.length - 5}
            </span>
          )}
        </div>
      </div>

      {/* Run button */}
      <button
        onClick={onRun}
        disabled={disabled}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:bg-muted disabled:text-muted-foreground disabled:cursor-not-allowed"
      >
        {running ? (
          <>
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />
            Running...
          </>
        ) : disabled ? (
          <>
            <Play className="h-4 w-4 opacity-50" />
            Run Scenario
          </>
        ) : (
          <>
            <Play className="h-4 w-4" />
            Run Scenario
          </>
        )}
      </button>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/*  Result view                                                        */
/* ------------------------------------------------------------------ */
function ResultView({
  result,
  onBack,
}: {
  result: NonNullable<ReturnType<typeof useScenarioStore.getState>["result"]>;
  onBack: () => void;
}) {
  const domainEntries = Object.entries(result.domain_impacts || {});
  const affectedDomains = domainEntries.length;
  const TriggerIcon = TRIGGER_ICONS[result.scenario.trigger_type] || Settings;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Library
          </button>
          <div className="flex items-center gap-2">
            <TriggerIcon className="h-5 w-5 text-primary" />
            <h1 className="text-xl font-bold text-foreground">{result.scenario.name}</h1>
          </div>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-4 gap-4">
        <Card>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-500/10">
              <Target className="h-5 w-5 text-blue-500" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{result.matched_risk_count}</p>
              <p className="text-xs text-muted-foreground">Matched Risks</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-red-500/10">
              <Zap className="h-5 w-5 text-red-500" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{result.kri_breaches}</p>
              <p className="text-xs text-muted-foreground">New KRI Breaches</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/10">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{result.total_degraded || 0}</p>
              <p className="text-xs text-muted-foreground">KRI Degradations</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-500/10">
              <BarChart3 className="h-5 w-5 text-purple-500" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{affectedDomains}</p>
              <p className="text-xs text-muted-foreground">Affected Domains</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Narrative */}
      {result.narrative && (
        <Card>
          <h2 className="mb-2 text-sm font-semibold text-foreground">AI Analysis</h2>
          <p className="text-sm leading-relaxed text-muted-foreground whitespace-pre-line">
            {result.narrative}
          </p>
        </Card>
      )}

      {/* Domain impact cards */}
      {domainEntries.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold text-foreground">Domain Impact Analysis</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {domainEntries.map(([domain, impact]) => (
              <DomainImpactCard key={domain} domain={domain} impact={impact} />
            ))}
          </div>
        </div>
      )}

      {/* View matched risks link */}
      {result.matched_risk_ids && result.matched_risk_ids.length > 0 && (
        <div className="flex justify-end">
          <Link
            href={`/risks?ids=${result.matched_risk_ids.join(",")}`}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Eye className="h-4 w-4" />
            View {result.matched_risk_ids.length} Related Risk{result.matched_risk_ids.length !== 1 ? "s" : ""}
          </Link>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Domain impact card                                                 */
/* ------------------------------------------------------------------ */
function DomainImpactCard({
  domain,
  impact,
}: {
  domain: string;
  impact: { severity: string; variables: any[] };
}) {
  const severityVariant = SEVERITY_VARIANT[impact.severity?.toUpperCase()] || "default";
  const domainLabel = domain
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <Card padding="none">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <h3 className="text-sm font-semibold text-foreground">{domainLabel}</h3>
        <Badge variant={severityVariant}>{impact.severity?.toUpperCase() || "UNKNOWN"}</Badge>
      </div>

      {/* Variable table */}
      {impact.variables && impact.variables.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="px-4 py-2 text-left font-medium text-muted-foreground">Variable</th>
                <th className="px-4 py-2 text-center font-medium text-muted-foreground">Direction</th>
                <th className="px-4 py-2 text-center font-medium text-muted-foreground">Current → Projected</th>
                <th className="px-4 py-2 text-center font-medium text-muted-foreground">Status</th>
                <th className="px-4 py-2 text-right font-medium text-muted-foreground">Threshold</th>
              </tr>
            </thead>
            <tbody>
              {impact.variables.map((v: any) => {
                const highlighted = isDegraded(v.current_status, v.projected_status);
                return (
                  <tr
                    key={v.slug}
                    className={`border-b border-border last:border-0 ${
                      highlighted
                        ? "bg-red-50 dark:bg-red-500/5"
                        : ""
                    }`}
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-foreground">
                        {v.slug.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase())}
                      </div>
                      <div className="mt-0.5 text-[10px] text-muted-foreground">
                        {v.signal_count} risk{v.signal_count !== 1 ? "s" : ""} &middot;{" "}
                        <span className="capitalize">{v.magnitude}</span> magnitude
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <span className="inline-flex items-center gap-1">
                        <DirectionArrow direction={v.direction} />
                        <span className="text-muted-foreground capitalize">{v.direction}</span>
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <span className="tabular-nums text-foreground">
                          {v.current_value != null ? v.current_value : "—"}
                        </span>
                        <span className="text-muted-foreground">→</span>
                        <span className={`tabular-nums font-medium ${
                          highlighted ? "text-red-600 dark:text-red-400" : "text-foreground"
                        }`}>
                          {v.projected_value != null ? v.projected_value : "—"}
                        </span>
                        {v.unit && (
                          <span className="text-[10px] text-muted-foreground">{v.unit}</span>
                        )}
                      </div>
                      {/* Mini threshold bar */}
                      <div className="mx-auto mt-1 max-w-[120px]">
                        <ThresholdBar
                          currentValue={v.current_value}
                          projectedValue={v.projected_value}
                          greenMax={v.green_max}
                          amberMax={v.amber_max}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <StatusTransition current={v.current_status} projected={v.projected_status} />
                    </td>
                    <td className="px-4 py-2.5 text-right text-[10px] text-muted-foreground">
                      {v.green_max != null && (
                        <div>G ≤ {v.green_max}</div>
                      )}
                      {v.amber_max != null && (
                        <div>A ≤ {v.amber_max}</div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="px-5 py-4 text-xs text-muted-foreground">No variables affected</div>
      )}
    </Card>
  );
}

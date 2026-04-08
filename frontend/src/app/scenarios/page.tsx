"use client";

import { useEffect } from "react";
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
  Minus,
  BarChart3,
  Zap,
  Target,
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
  if (direction === "increasing") return <ArrowUp className="h-3.5 w-3.5 text-red-500" />;
  if (direction === "decreasing") return <ArrowDown className="h-3.5 w-3.5 text-green-500" />;
  return <Minus className="h-3.5 w-3.5 text-muted-foreground" />;
}

/* ------------------------------------------------------------------ */
/*  Page component                                                     */
/* ------------------------------------------------------------------ */
export default function ScenariosPage() {
  const {
    scenarios,
    result,
    loading,
    running,
    error,
    fetchScenarios,
    runScenario,
    clearResult,
  } = useScenarioStore();

  useEffect(() => {
    fetchScenarios();
  }, [fetchScenarios]);

  /* ---- Error state ---- */
  if (error) {
    return (
      <div className="space-y-6">
        <Header />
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
        <Header />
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
      <Header />

      {scenarios.length === 0 ? (
        <EmptyState message="No scenario templates found. Seed the database to get started." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {scenarios.map((sc) => (
            <ScenarioCard
              key={sc.id}
              scenario={sc}
              onRun={() => runScenario(sc.id)}
              running={running}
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
function Header() {
  return (
    <div>
      <h1 className="text-2xl font-bold text-foreground">Scenario Simulation</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        What-if analysis powered by risk intelligence
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Scenario card (library view)                                       */
/* ------------------------------------------------------------------ */
function ScenarioCard({
  scenario,
  onRun,
  running,
}: {
  scenario: any;
  onRun: () => void;
  running: boolean;
}) {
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
        </div>

        {/* Trigger badge */}
        <div className="mb-3">
          <Badge variant={triggerVariant}>{triggerLabel}</Badge>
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
        disabled={running}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {running ? (
          <>
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />
            Running...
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
      <div className="grid grid-cols-3 gap-4">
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
              <p className="text-xs text-muted-foreground">KRI Breaches</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/10">
              <BarChart3 className="h-5 w-5 text-amber-500" />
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
          <h2 className="mb-2 text-sm font-semibold text-foreground">AI Narrative</h2>
          <p className="text-sm leading-relaxed text-muted-foreground whitespace-pre-line">
            {result.narrative}
          </p>
        </Card>
      )}

      {/* Domain impact cards */}
      {domainEntries.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold text-foreground">Domain Impacts</h2>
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
            className="flex items-center gap-2 rounded-lg border border-primary bg-primary/5 px-4 py-2 text-sm font-medium text-primary transition-colors hover:bg-primary/10"
          >
            <AlertTriangle className="h-4 w-4" />
            View {result.matched_risk_count} Matched Risks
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
                <th className="px-4 py-2 text-center font-medium text-muted-foreground">Magnitude</th>
                <th className="px-4 py-2 text-center font-medium text-muted-foreground">Status Transition</th>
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
                    <td className="px-4 py-2 font-medium text-foreground">
                      {v.slug.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase())}
                      {v.signal_count > 0 && (
                        <span className="ml-1.5 text-[10px] text-muted-foreground">
                          ({v.signal_count} signals)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-center">
                      <span className="inline-flex items-center gap-1">
                        <DirectionArrow direction={v.direction} />
                        <span className="text-muted-foreground capitalize">{v.direction}</span>
                      </span>
                    </td>
                    <td className="px-4 py-2 text-center">
                      <span className="font-medium text-foreground capitalize">{v.magnitude}</span>
                    </td>
                    <td className="px-4 py-2 text-center">
                      <StatusTransition current={v.current_status} projected={v.projected_status} />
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

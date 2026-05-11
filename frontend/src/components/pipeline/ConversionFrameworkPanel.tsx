"use client";

/**
 * Conversion-framework panel for /risk-processing.
 *
 * Documents the six evaluation steps every signal goes through on its way
 * to becoming a risk_item, and the catalogs each step consults. Aims to
 * answer "how does the agent actually decide?" at a glance — without
 * making users leave the page (step tiles expand inline to show the
 * internal policies + regulatory frames the matcher scans against).
 *
 * Pulls live counts from the governance API so the numbers never drift
 * from seed updates.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Tags,
  Gauge,
  Building2,
  ShieldCheck,
  Scale,
  Database as DatabaseIcon,
  ChevronDown,
  ExternalLink,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { useGovernanceStore } from "@/stores/useGovernanceStore";
import Card, { CardHeader } from "@/components/shared/Card";
import Badge from "@/components/shared/Badge";
import { cn } from "@/lib/utils";

// ─────────────────────────────────────────────────────────────────────
// Step metadata. Real counts are injected at render time so the numbers
// stay honest as the governance catalogs grow or shrink.
// ─────────────────────────────────────────────────────────────────────

type StepKey =
  | "classify"
  | "score"
  | "domain"
  | "internal"
  | "regulatory"
  | "persist";

interface Step {
  key: StepKey;
  index: number;
  label: string;
  icon: LucideIcon;
  blurb: string;        // one-line description of the step
  tone: string;         // tailwind accent classes
}

const STEPS: Step[] = [
  {
    key: "classify",
    index: 1,
    label: "Classify",
    icon: Tags,
    blurb: "Assign a risk category and subcategory from the domain taxonomy.",
    tone: "text-sky-600 bg-sky-500/10 ring-sky-500/20 dark:text-sky-400",
  },
  {
    key: "score",
    index: 2,
    label: "Score",
    icon: Gauge,
    blurb: "Severity (1–10) and confidence (0–1) scored by the specialist agent.",
    tone: "text-violet-600 bg-violet-500/10 ring-violet-500/20 dark:text-violet-400",
  },
  {
    key: "domain",
    index: 3,
    label: "Domain impact",
    icon: Building2,
    blurb: "Per-business-domain impact — magnitude, direction, and affected micro variables.",
    tone: "text-indigo-600 bg-indigo-500/10 ring-indigo-500/20 dark:text-indigo-400",
  },
  {
    key: "internal",
    index: 4,
    label: "Internal policies",
    icon: ShieldCheck,
    blurb: "Match against Absa-side policies — risk appetite, underwriting, product governance.",
    tone: "text-emerald-600 bg-emerald-500/10 ring-emerald-500/20 dark:text-emerald-400",
  },
  {
    key: "regulatory",
    index: 5,
    label: "Regulatory frames",
    icon: Scale,
    blurb: "Match against external regulations — PA, FSCA, IFRS, SAM, Basel.",
    tone: "text-amber-600 bg-amber-500/10 ring-amber-500/20 dark:text-amber-400",
  },
  {
    key: "persist",
    index: 6,
    label: "Alert + persist",
    icon: DatabaseIcon,
    blurb: "Derive alert level from severity, write the risk_item + governance lineage row.",
    tone: "text-rose-600 bg-rose-500/10 ring-rose-500/20 dark:text-rose-400",
  },
];

// Static domain + category breakdown. Kept here (rather than fetched) because
// these are code-level enums that change with migrations, not runtime data.
const RISK_CATEGORIES = [
  "credit", "fraud", "market", "operational",
  "model", "regulatory", "climate", "cyber",
] as const;

const DOMAINS_HINT = "5 domains · 23 micro variables";

// ─────────────────────────────────────────────────────────────────────
// Step tile
// ─────────────────────────────────────────────────────────────────────

function StepTile({
  step,
  count,
  active,
  onToggle,
}: {
  step: Step;
  count: number | string;
  active: boolean;
  onToggle: () => void;
}) {
  const Icon = step.icon;
  return (
    <button
      onClick={onToggle}
      aria-expanded={active}
      className={cn(
        "group flex flex-1 flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-all duration-150",
        "hover:-translate-y-[1px] hover:shadow-[0_4px_14px_-6px_rgb(0_0_0/0.08)]",
        active
          ? "border-primary/40 bg-primary/[0.04] shadow-[0_4px_14px_-6px_rgb(0_0_0/0.08)]"
          : "border-border bg-card",
      )}
    >
      <div className="flex w-full items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground tabular-nums">
          Step {step.index}
        </span>
        <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-md ring-1 ring-inset", step.tone)}>
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>
      <span className="text-sm font-semibold text-foreground">{step.label}</span>
      <span className="text-[11px] text-muted-foreground tabular-nums">{count}</span>
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Inline detail — rendered when a tile is active
// ─────────────────────────────────────────────────────────────────────

function StepDetail({ stepKey }: { stepKey: StepKey }) {
  const frameworks = useGovernanceStore((s) => s.frameworks);

  if (stepKey === "classify") {
    return (
      <div>
        <p className="mb-2 text-xs text-muted-foreground leading-relaxed">
          The classifier agent assigns one of the following risk categories to every signal.
          Subcategories are free-form — agents can introduce new ones as patterns emerge.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {RISK_CATEGORIES.map((c) => (
            <Badge key={c} variant="default" weight="soft" size="xs">{c}</Badge>
          ))}
        </div>
      </div>
    );
  }

  if (stepKey === "score") {
    return (
      <div className="space-y-2 text-xs text-muted-foreground leading-relaxed">
        <p>
          Severity is scored 1–10 by the specialist agent based on the signal&rsquo;s
          content, entities involved, and recency. Confidence (0–1) captures how
          certain the agent is about its classification.
        </p>
        <p>
          Downstream: severity drives the alert level in step 6 (≥7 critical,
          ≥4 warning) and contributes to the severity-trend calculation on the
          cluster card.
        </p>
      </div>
    );
  }

  if (stepKey === "domain") {
    return (
      <div className="space-y-2 text-xs text-muted-foreground leading-relaxed">
        <p>
          The domain-enrichment step writes <code className="font-mono text-foreground/70">domain_impacts_json</code>{" "}
          — a per-domain breakdown of which micro variables the signal affects,
          with magnitude (low / medium / high) and direction (increase / decrease / volatile).
        </p>
        <p>
          These feed the KRI recalculation task, which maps risk pressure back to
          current_value on the risk appetite monitor.
        </p>
      </div>
    );
  }

  if (stepKey === "internal") {
    if (!frameworks) {
      return <div className="text-xs text-muted-foreground">Loading catalog…</div>;
    }
    return (
      <div>
        <p className="mb-2 text-xs text-muted-foreground leading-relaxed">
          The deterministic matcher scans the signal&rsquo;s category, subcategory,
          entities, title and summary against every active internal policy. A match
          attaches the policy slug to{" "}
          <code className="font-mono text-foreground/70">risk_items.internal_refs_json</code>.
        </p>
        <div className="space-y-1">
          {frameworks.internal.map((p) => (
            <div key={p.slug} className="flex items-center justify-between gap-2 rounded-md border border-border bg-background/50 px-2.5 py-1.5 text-xs">
              <div className="min-w-0">
                <div className="font-medium text-foreground truncate">{p.name}</div>
                <div className="text-[10px] text-muted-foreground">
                  {p.owner ?? "—"}
                  {p.document_ref && <span> · <span className="font-mono">{p.document_ref}</span></span>}
                </div>
              </div>
              {p.category && (
                <Badge variant="info" weight="soft" size="xs" className="shrink-0">
                  {p.category}
                </Badge>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (stepKey === "regulatory") {
    if (!frameworks) {
      return <div className="text-xs text-muted-foreground">Loading catalog…</div>;
    }
    // Group by authority so the list is scannable.
    const grouped = frameworks.regulatory.reduce<Record<string, typeof frameworks.regulatory>>((acc, r) => {
      const key = r.authority ?? r.jurisdiction ?? "Unattributed";
      (acc[key] ??= []).push(r);
      return acc;
    }, {});
    return (
      <div>
        <p className="mb-2 text-xs text-muted-foreground leading-relaxed">
          Same matcher, external catalog. Matches attach the regulation code to{" "}
          <code className="font-mono text-foreground/70">risk_items.regulatory_refs_json</code>{" "}
          and become visible per-risk in the Governance drawer.
        </p>
        <div className="space-y-2">
          {Object.entries(grouped).map(([authority, regs]) => (
            <div key={authority}>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {authority}
              </div>
              <div className="flex flex-wrap gap-1">
                {regs.map((r) => (
                  <span
                    key={r.code}
                    title={r.name}
                    className="inline-flex items-center rounded-full border border-border bg-background/50 px-2 py-0.5 text-[11px] font-mono text-foreground/80"
                  >
                    {r.code}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (stepKey === "persist") {
    return (
      <div className="space-y-2 text-xs text-muted-foreground leading-relaxed">
        <p>
          Alert level follows a deterministic rule from severity:
          <span className="mx-1 font-mono text-foreground/80">≥7 = critical</span>,
          <span className="mx-1 font-mono text-foreground/80">≥4 = warning</span>,
          otherwise info. Criticals route to the notification channel if
          <code className="font-mono text-foreground/70"> processing_enabled</code> is on.
        </p>
        <p>
          The RiskItem is written inside the same transaction as the Alert;
          a UNIQUE constraint on <code className="font-mono text-foreground/70">raw_signal_id</code>{" "}
          prevents dedup regression. Every LLM call from steps 1–4 also writes a row
          to <code className="font-mono text-foreground/70">agent_runs</code> for Model Governance.
        </p>
      </div>
    );
  }

  return null;
}

// ─────────────────────────────────────────────────────────────────────
// Panel
// ─────────────────────────────────────────────────────────────────────

export default function ConversionFrameworkPanel() {
  const { frameworks, fetchModelPage } = useGovernanceStore();
  const [activeStep, setActiveStep] = useState<StepKey | null>(null);

  // Ensure frameworks are loaded (harmless no-op if already populated).
  useEffect(() => {
    if (!frameworks) {
      fetchModelPage();
    }
  }, [frameworks, fetchModelPage]);

  const counts = useMemo<Record<StepKey, number | string>>(() => ({
    classify:   `${RISK_CATEGORIES.length} categories`,
    score:      "Sev 1–10 · Conf 0–1",
    domain:     DOMAINS_HINT,
    internal:   `${frameworks?.internal.length ?? 0} policies`,
    regulatory: `${frameworks?.regulatory.length ?? 0} frames`,
    persist:    "RiskItem + Alert + agent_runs",
  }), [frameworks]);

  return (
    <Card padding="md">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Workflow className="h-4 w-4 text-muted-foreground" />
            Signal → Risk conversion framework
          </span>
        }
        subtitle="Every signal is evaluated against the standards below during conversion. Click a step to see the catalog."
        action={
          <Link
            href="/governance/model"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary transition-colors hover:underline"
          >
            Open in Model Governance
            <ExternalLink className="h-3 w-3" />
          </Link>
        }
      />

      {/* Step tiles — flex wraps on narrow widths */}
      <div className="flex flex-wrap gap-2">
        {STEPS.map((step, i) => {
          const active = activeStep === step.key;
          return (
            <div key={step.key} className="flex flex-1 min-w-[150px] items-stretch gap-2">
              <StepTile
                step={step}
                count={counts[step.key]}
                active={active}
                onToggle={() => setActiveStep(active ? null : step.key)}
              />
              {i < STEPS.length - 1 && (
                <span aria-hidden className="hidden items-center text-muted-foreground/40 md:flex">
                  →
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Inline detail area */}
      {activeStep && (
        <div className="mt-4 rounded-lg border border-primary/20 bg-primary/[0.03] p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
              Step {STEPS.find((s) => s.key === activeStep)?.index}: {STEPS.find((s) => s.key === activeStep)?.label}
            </span>
            <button
              onClick={() => setActiveStep(null)}
              className="text-[11px] text-muted-foreground transition-colors hover:text-foreground"
            >
              Close
            </button>
          </div>
          <p className="mb-3 text-xs text-foreground/80 leading-relaxed">
            {STEPS.find((s) => s.key === activeStep)?.blurb}
          </p>
          <StepDetail stepKey={activeStep} />
        </div>
      )}
    </Card>
  );
}

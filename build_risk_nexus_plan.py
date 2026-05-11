"""Build Risk Nexus Functionality Planning Excel.

Generates a single-sheet workbook with the 5 columns the user requested:
Functionalities | Dependency | Details | Current state | Scope

Rows are organised into 4 conceptual blocks (Frontend pages, Backend services,
Data / AI / Pipeline infra, Cross-cutting features) using a category prefix on
the functionality name. Header row is frozen and styled for review readability.
"""

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

OUT = r"C:\Vishnu\Claude\ai_risk_intelligence\Risk_Nexus_Functionality_Plan.xlsx"

HEADER = ["Functionalities", "Dependency", "Details", "Current state", "Scope"]

# Each row: (category_prefix, name, dependency, details, current_state, scope)
# Current state vocabulary (kept consistent for filtering):
#   Implemented            — full route + working backend
#   Implemented (recent)   — shipped within the last 1-2 sprints (Mar/Apr 2026)
#   Implemented (refine)   — shipped, needs polish / integration / hardening
#   Partial / WIP          — scaffolded but not feature-complete
#   Planned                — not yet built
ROWS: list[tuple[str, str, str, str, str]] = [
    # ─────────────────────────── FRONTEND PAGES ──────────────────────────────
    (
        "Frontend — Dashboard / Home",
        "Risks API, Alerts API, KRI API, Region Filter",
        "Landing page summarising current risk posture: open alerts, top risks by category, KRI cards, recent activity. Entry point after login.",
        "Implemented",
        "Polish hero KPIs; add region-aware drill-downs; tie cards to deep-link routes; ensure mobile responsiveness.",
    ),
    (
        "Frontend — Risks List",
        "Risks API, Region Filter, Source Traceability",
        "Filterable / sortable list of all risks with category, severity, region, source. Primary entry into the risk dossier.",
        "Implemented",
        "Add bulk actions (export, watchlist add); saved filter presets; column customisation per-user.",
    ),
    (
        "Frontend — Risk Detail Dossier",
        "Risks List, AI Impact Assessment, Source Traceability, Knowledge Graph",
        "Full-page view of a single risk: source signal, AI 'so what' analysis, timeline, connected risks, recommended actions, audit history.",
        "Implemented",
        "Wire timeline chart; embed mini-graph of connected risks; add comment / annotation thread; PDF export.",
    ),
    (
        "Frontend — Risk Briefing",
        "Briefing API, LangGraph Orchestrator, Risks API",
        "AI-generated narrative briefing with threat clusters, trends, and exec summary. Refreshed on cadence by the orchestrator.",
        "Implemented",
        "Add 'briefing as of' selector; allow human edit + sign-off; queue export to PDF/email.",
    ),
    (
        "Frontend — Risk Summary",
        "Risks API, KRI API, Dashboard API",
        "Higher-density single-screen summary of risk landscape — alternative to dashboard for power users.",
        "Implemented (refine)",
        "Decide whether to merge with Dashboard or keep as power-user variant; rationalise with Risk Briefing.",
    ),
    (
        "Frontend — Risk Appetite",
        "Risk Appetite API, KRI API, Macro module",
        "Display + edit risk appetite statements with thresholds; track breaches and tolerance bands per category.",
        "Implemented (recent)",
        "Wire breach alerts to Notifications; add board-approved-version tagging and approval workflow; export for risk committee packs.",
    ),
    (
        "Frontend — Risk Processing Pipeline",
        "Pipeline API, Celery Worker, Sources",
        "Operator view of the ingestion + AI processing pipeline: source health, queue depths, success/error counts, on/off toggles.",
        "Implemented",
        "Add per-source last-run + next-run timing; surface failed-task retry button; cost/usage telemetry per agent.",
    ),
    (
        "Frontend — Alerts",
        "Alerts API, Notifications, Region Filter",
        "Inbox of triggered alerts with severity, status (new/ack/resolved), assignee, and link back to triggering risk.",
        "Implemented",
        "Add SLA timers; ownership + assignment; integrate with Notifications channels (email/Slack/Teams); resolution audit trail.",
    ),
    (
        "Frontend — Watchlist",
        "Watchlists API, Risks API, Notifications",
        "Per-user saved sets of entities, regions, categories. Drives notification routing and dashboard personalisation.",
        "Implemented",
        "Add team-shared watchlists; default watchlist per role; smart suggestions from co-occurrence patterns.",
    ),
    (
        "Frontend — Knowledge Graph",
        "Graph API, Neo4j, Risks/Entities/Signals",
        "Interactive force-graph showing entities (orgs, regulators, jurisdictions) and risk correlations. Click-through to dossier.",
        "Implemented (recent)",
        "Performance tuning beyond ~500 nodes; saved layouts; community detection overlay; export sub-graph.",
    ),
    (
        "Frontend — Sources",
        "Sources API, Pipeline API",
        "Manage the 34 configured signal sources (regulatory, market, fraud, climate, AML). Enable/disable per source, view health.",
        "Implemented",
        "Add per-source quality score; UI for adding new sources without code change; OAuth flows for paid feeds.",
    ),
    (
        "Frontend — Feeds",
        "Signals API, Sources",
        "Raw signal feed view — pre-AI pipeline output. Useful for auditors and analysts who want to see source material before classification.",
        "Implemented (refine)",
        "Add full-text search; preserve original article HTML/PDF; link feed item to the risk(s) it produced for full traceability.",
    ),
    (
        "Frontend — Daily Digest",
        "Digest API, Briefing API, Notifications",
        "Daily AI-curated digest of new risks, trending categories, expiring alerts. Available in-app and as scheduled email.",
        "Implemented",
        "Personalise per watchlist; allow user-tunable cadence (daily/weekly); embed inline AI Q&A on each digest item.",
    ),
    (
        "Frontend — AI Copilot",
        "Copilot API, Vector Store (Qdrant), LangGraph, Risks API",
        "RAG-powered Q&A assistant grounded in the platform's risk data, sources, and policies. Conversational with citations.",
        "Implemented",
        "Add conversation history per user; tool-use (chart generation, table export); guardrails for hallucination on regulatory queries.",
    ),
    (
        "Frontend — Upload",
        "Upload API, Signals API",
        "User-uploaded CSV / PDF / DOCX ingestion (e.g. internal incident reports, regulatory bulletins not on RSS).",
        "Implemented",
        "OCR for scanned PDFs; lineage tag distinguishing user-upload vs scheduled-source; per-tenant storage isolation.",
    ),
    (
        "Frontend — Scenarios (hub)",
        "Scenarios API, Macro module",
        "Landing page for what-if simulators. Currently links to Macro Shock Simulator; future home for credit / fraud / cyber scenarios.",
        "Implemented (refine)",
        "Add scenario library + saved-scenarios per user; comparison view across scenarios; result export.",
    ),
    (
        "Frontend — Macro Shock Simulator",
        "Scenarios hub, Macro API, Risk Appetite",
        "Apply macro shocks (interest rates, ZAR FX, GDP, unemployment) and project impact on risk posture / capital ratios.",
        "Implemented (recent)",
        "Add multi-shock scenarios; baseline-vs-shock side-by-side; integrate ABSA AR2024 baselines (already in spec); export to PPT.",
    ),
    (
        "Frontend — Model Governance",
        "Governance API, Audit Log, Auth (RBAC)",
        "Register, approve, and retire ML / AI models in use across the bank. Tracks owner, IVU evidence, last review, drift indicators.",
        "Implemented (refine)",
        "Wire CAB approval workflow; integrate with platform's own model usage (Copilot, LangGraph) for self-disclosure; SR 11-7 evidence pack export.",
    ),
    (
        "Frontend — Input Governance",
        "Governance API, Audit Log, Sources",
        "Govern data inputs into models: source provenance, freshness, quality scoring, sign-off chain.",
        "Implemented (refine)",
        "Cross-link to Sources page; add data lineage visualisation; quality-degradation alerts to Notifications.",
    ),
    (
        "Frontend — Settings",
        "Settings API, Auth",
        "User and tenant settings: profile, notification preferences, region default, theme, API keys.",
        "Implemented",
        "Add SSO config (SAML/OIDC); per-tenant feature flags; admin-only sub-section for billing / quotas.",
    ),
    # ─────────────────────────── BACKEND SERVICES ────────────────────────────
    (
        "Backend — Auth & RBAC",
        "PostgreSQL, Settings",
        "Authentication (password + planned SSO), session management, role-based access control. Roles seed: admin / analyst / readonly.",
        "Implemented",
        "Add SAML / OIDC SSO; per-feature permission grid; service accounts for Copilot/Pipeline; row-level security per tenant.",
    ),
    (
        "Backend — Audit Log",
        "PostgreSQL, every write endpoint",
        "Append-only log of every state-changing action: who, what, when, before/after. Powers Governance traceability.",
        "Implemented",
        "Per-record diffs for governance objects; redaction policy for PII; tamper-evident hash chain; export-on-subpoena workflow.",
    ),
    (
        "Backend — Notifications",
        "Alerts, Watchlists, Settings",
        "Multi-channel notifications (in-app, email, Slack/Teams webhooks). Routing driven by watchlist + severity.",
        "Implemented (refine)",
        "Add Slack/Teams adapters; quiet hours per user; digest grouping to prevent storm; webhook retry / DLQ.",
    ),
    (
        "Backend — Export",
        "Risks, Briefing, Audit Log, Governance",
        "Generate CSV / XLSX / PDF exports of risks, briefings, audit logs, model registry. Async via Celery for large jobs.",
        "Implemented (refine)",
        "Add PDF templates per audience (board, regulator, ops); signed-URL delivery; retention policy on generated artefacts.",
    ),
    (
        "Backend — KRI (Key Risk Indicators)",
        "Risks, Macro, Risk Appetite",
        "Compute and store rolling KRI metrics (e.g. fraud loss rate, breach count, regulatory pipeline). Feeds Dashboard cards.",
        "Implemented",
        "Define canonical KRI catalog with ABSA risk team; threshold-breach alerts; trend-vs-history per KRI; backfill historical series.",
    ),
    (
        "Backend — Regulations",
        "Sources, Signals, Risks",
        "Track regulatory items (consultations, deadlines, enforcement) with status, owner, evidence. Domain-specific entity type.",
        "Implemented (recent)",
        "Wire SARB AI paper (July 2026) + FATF mid-2026 evaluation as first-class deadlines; add deadline-burn-down on Dashboard.",
    ),
    (
        "Backend — Domains",
        "Risks, Knowledge Graph",
        "Domain taxonomy (e.g. credit / fraud / market / climate) and the relationships used by the graph and AI agents.",
        "Implemented",
        "Add Phase-12 subcategories surfaced in UI; per-domain SME mapping; subcategory weights into AI scoring.",
    ),
    (
        "Backend — Signals",
        "Sources, Pipeline, PostgreSQL",
        "Raw inbound items from sources before classification. Source of truth for traceability; never deleted.",
        "Implemented",
        "Add archival tier (S3 Glacier) for items > 1 year; full-text index for Feeds search; deduplication across sources.",
    ),
    (
        "Backend — Macro",
        "External APIs (SARB, World Bank, IMF), Scenarios",
        "Macro-economic series (rates, FX, GDP, unemployment) ingested on cadence. Feeds Macro Shock Simulator + Risk Appetite.",
        "Implemented (recent)",
        "Add full ABSA AR2024 baseline series; multi-region (12 African countries); historical backfill; data-provider failover.",
    ),
    (
        "Backend — Pipeline (orchestration)",
        "Celery, Redis, Sources, LangGraph",
        "Beat-scheduled task graph: ingest → classify → route → run agents → aggregate → alert → impact assess. Operator on/off toggles.",
        "Implemented",
        "Add per-task SLAs and retry policies; cost telemetry per LLM call; replay-from-failure tooling; parallelism tuning.",
    ),
    # ────────────────────── DATA / AI / PIPELINE INFRA ───────────────────────
    (
        "Pipeline — Automated Ingestion",
        "Celery + Beat, Redis, all 34 Sources",
        "Scheduled ingestion of 34 RSS / NewsAPI / CSV sources. Dedup, normalize, persist to Signals.",
        "Implemented",
        "Per-source last-success metric to Pipeline view; circuit-breaker on failing sources; structured-error categorisation.",
    ),
    (
        "AI — LangGraph Orchestrator",
        "OpenAI GPT-4o, Signals, Risks, Vector Store",
        "Stateful orchestrator with 4 specialist agents (classify, route, score, impact). Owns the AI side of the pipeline.",
        "Implemented",
        "Add evaluation harness (golden-set + LLM-as-judge); cost cap per run; agent-A/B framework; observability of decision paths.",
    ),
    (
        "AI — Vector Store (Qdrant)",
        "Embeddings (OpenAI), Signals, Risks, Copilot",
        "Vector embeddings of signals + risks for RAG. Backs Copilot retrieval and similarity-based clustering.",
        "Implemented",
        "Hybrid search (vector + BM25); collection-per-tenant; embedding-model migration plan; periodic re-index.",
    ),
    (
        "AI — Knowledge Graph (Neo4j)",
        "Entities, Risks, Signals, Graph API",
        "Property graph storing entities and risk-correlation edges. Powers /graphs page + agent reasoning.",
        "Implemented",
        "Schema versioning; bulk-rebuild from Postgres; community detection background job; edge-weight tuning from analyst feedback.",
    ),
    (
        "Data — PostgreSQL & Migrations",
        "SQLAlchemy, Alembic, all backend services",
        "Primary OLTP store. Async SQLAlchemy. Alembic migrations checked into repo.",
        "Implemented",
        "Add read-replica for analytics; PITR config; per-tenant schema separation evaluation; partition large tables (Signals, Audit Log).",
    ),
    (
        "Data — Redis (cache + Celery broker)",
        "Celery, Pipeline, frontend SSE",
        "Cache + pub/sub for pipeline events + Celery broker. Single point — high-availability needed before prod.",
        "Implemented",
        "Move to Redis Sentinel or ElastiCache cluster mode; add cache-stampede protection; metric on hit rate.",
    ),
    # ─────────────────────── CROSS-CUTTING FEATURES ──────────────────────────
    (
        "Cross-cutting — Global Region Filter",
        "Settings (default region), every region-aware API",
        "Persistent UI bar that scopes every list/chart/dashboard to a region context (SA / SADC / pan-African / global).",
        "Implemented",
        "Verify all endpoints honour the filter; add multi-region selection (e.g. SA + Kenya); URL-shareable filtered states.",
    ),
    (
        "Cross-cutting — Source Traceability",
        "Signals, Sources, every risk/alert/briefing",
        "Every risk, alert, and briefing item links back to its source signal(s). Foundational for audit and trust.",
        "Implemented",
        "Add 'view original' modal that shows the unmodified source content; preserve archive snapshots when sources change.",
    ),
    (
        "Cross-cutting — AI Impact Assessment",
        "LangGraph Orchestrator, Risks API, Risk Detail",
        "'So what' analysis attached to every risk: business impact, recommended actions, confidence + caveats.",
        "Implemented",
        "Confidence calibration vs analyst feedback loop; per-category prompt tuning; refusal/escalation on high-stakes regulatory queries.",
    ),
]


def main() -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "Functionality Plan"

    # Title row
    ws.cell(row=1, column=1, value="Risk Nexus — Functionality & Scope Plan")
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(HEADER))
    title_cell = ws.cell(row=1, column=1)
    title_cell.font = Font(name="Arial", size=14, bold=True, color="FFFFFF")
    title_cell.fill = PatternFill("solid", start_color="1F3864")
    title_cell.alignment = Alignment(horizontal="left", vertical="center")

    # Sub-title (legend)
    ws.cell(
        row=2,
        column=1,
        value=(
            "Current state vocabulary: Implemented · Implemented (recent) · "
            "Implemented (refine) · Partial / WIP · Planned"
        ),
    )
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=len(HEADER))
    legend_cell = ws.cell(row=2, column=1)
    legend_cell.font = Font(name="Arial", size=9, italic=True, color="595959")
    legend_cell.alignment = Alignment(horizontal="left", vertical="center")

    # Header row (row 3)
    header_fill = PatternFill("solid", start_color="305496")
    header_font = Font(name="Arial", size=11, bold=True, color="FFFFFF")
    thin = Side(border_style="thin", color="BFBFBF")
    border = Border(top=thin, bottom=thin, left=thin, right=thin)
    for col_idx, header in enumerate(HEADER, start=1):
        cell = ws.cell(row=3, column=col_idx, value=header)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
        cell.border = border

    # Data rows
    body_font = Font(name="Arial", size=10)
    state_colors = {
        "Implemented": "E2EFDA",            # light green
        "Implemented (recent)": "C6E0B4",   # green
        "Implemented (refine)": "FFE699",   # amber
        "Partial / WIP": "F8CBAD",          # orange
        "Planned": "F4B084",                # darker orange
    }
    for row_idx, row in enumerate(ROWS, start=4):
        for col_idx, value in enumerate(row, start=1):
            cell = ws.cell(row=row_idx, column=col_idx, value=value)
            cell.font = body_font
            cell.alignment = Alignment(
                horizontal="left", vertical="top", wrap_text=True
            )
            cell.border = border
        # state colour fill on Current state column (col 4)
        state_value = row[3]
        fill_color = state_colors.get(state_value)
        if fill_color:
            ws.cell(row=row_idx, column=4).fill = PatternFill(
                "solid", start_color=fill_color
            )
        # subtle banded rows on the rest of the row
        if row_idx % 2 == 0:
            for col_idx in (1, 2, 3, 5):
                if ws.cell(row=row_idx, column=col_idx).fill.start_color.rgb in (
                    None,
                    "00000000",
                ):
                    ws.cell(row=row_idx, column=col_idx).fill = PatternFill(
                        "solid", start_color="F2F2F2"
                    )

    # Column widths
    widths = {
        "A": 38,  # Functionalities
        "B": 32,  # Dependency
        "C": 56,  # Details
        "D": 22,  # Current state
        "E": 56,  # Scope
    }
    for col, width in widths.items():
        ws.column_dimensions[col].width = width

    # Title row height + freeze panes
    ws.row_dimensions[1].height = 26
    ws.row_dimensions[2].height = 18
    ws.row_dimensions[3].height = 28
    ws.freeze_panes = "A4"

    # Auto-filter on the data table
    last_col_letter = get_column_letter(len(HEADER))
    ws.auto_filter.ref = f"A3:{last_col_letter}{3 + len(ROWS)}"

    wb.save(OUT)
    print(f"WROTE: {OUT}")
    print(f"ROWS:  {len(ROWS)} functionalities + 1 header (row 3)")


if __name__ == "__main__":
    main()

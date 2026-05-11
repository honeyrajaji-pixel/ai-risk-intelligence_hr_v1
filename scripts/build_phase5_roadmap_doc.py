"""
Generate Phase 5 'Defendability' Roadmap Word document for SME review.

Reads the canonical markdown spec at:
    docs/plans/2026-05-08-phase-5-defendability-roadmap-design.md

Produces:
    docs/Risk_Nexus_Phase5_Defendability_Roadmap.docx

Style: Risk Nexus corporate palette (navy / ice / accent), professional layout,
heavy use of tables for SME readability. Not a faithful md→docx render — a
hand-tuned business-readable version.
"""

from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml.ns import qn, nsmap
from docx.oxml import OxmlElement
from docx.shared import Pt, RGBColor, Cm, Inches

# ─── Palette (matches risk_nexus_deck.js / Midnight Executive) ─────────
NAVY = RGBColor(0x1E, 0x27, 0x61)
DEEP_NAVY = RGBColor(0x14, 0x1C, 0x3D)
ACCENT = RGBColor(0x4A, 0x90, 0xD9)
GOLD = RGBColor(0xC8, 0x88, 0x1F)
GREEN = RGBColor(0x27, 0xAE, 0x60)
RED = RGBColor(0xE7, 0x4C, 0x3C)
DARK_TEXT = RGBColor(0x1A, 0x1A, 0x2E)
BODY = RGBColor(0x3A, 0x3A, 0x5C)
SUBTLE = RGBColor(0x6B, 0x78, 0x96)
LIGHT_BG = "F0F4FA"
CARD_BG = "F7F9FC"
NAVY_HEX = "1E2761"
ACCENT_HEX = "4A90D9"
GOLD_HEX = "C8881F"
LIGHT_BORDER = "DDE5F0"


def set_cell_shade(cell, color_hex: str) -> None:
    """Set cell background colour by hex string (no #)."""
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), color_hex)
    tc_pr.append(shd)


def set_table_borders(table, color_hex: str = LIGHT_BORDER, sz: str = "6") -> None:
    """Apply consistent borders to every cell in a table."""
    tbl = table._element
    tbl_pr = tbl.find(qn("w:tblPr"))
    if tbl_pr is None:
        tbl_pr = OxmlElement("w:tblPr")
        tbl.insert(0, tbl_pr)
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        b = OxmlElement(f"w:{edge}")
        b.set(qn("w:val"), "single")
        b.set(qn("w:sz"), sz)
        b.set(qn("w:color"), color_hex)
        borders.append(b)
    tbl_pr.append(borders)


def add_run(paragraph, text, *, bold=False, italic=False, color=None,
            font="Calibri", size=11, mono=False):
    run = paragraph.add_run(text)
    run.font.name = "Consolas" if mono else font
    run.font.size = Pt(size)
    run.bold = bold
    run.italic = italic
    if color is not None:
        run.font.color.rgb = color
    return run


def add_para(doc, text, *, bold=False, italic=False, color=BODY,
             size=11, align=None, space_after=6, font="Calibri"):
    p = doc.add_paragraph()
    if align is not None:
        p.alignment = align
    p.paragraph_format.space_after = Pt(space_after)
    add_run(p, text, bold=bold, italic=italic, color=color, size=size, font=font)
    return p


def add_heading(doc, text, level: int):
    """Custom heading with our palette (avoid Word's default theme styles)."""
    sizes = {0: 32, 1: 22, 2: 16, 3: 13}
    colors = {0: DEEP_NAVY, 1: NAVY, 2: NAVY, 3: ACCENT}
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(18 if level <= 1 else 14)
    p.paragraph_format.space_after = Pt(8 if level <= 1 else 6)
    add_run(p, text,
            bold=True,
            color=colors.get(level, NAVY),
            size=sizes.get(level, 12),
            font="Calibri")
    return p


def add_callout(doc, text, *, color_hex=NAVY_HEX, text_color=RGBColor(0xFF, 0xFF, 0xFF)):
    """Single-cell coloured callout box."""
    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell = table.rows[0].cells[0]
    set_cell_shade(cell, color_hex)
    cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    p = cell.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    add_run(p, text, bold=True, color=text_color, size=12)
    set_table_borders(table, color_hex, "8")
    doc.add_paragraph()
    return table


def add_styled_table(doc, headers, rows, *, col_widths_inches=None,
                     header_fill=NAVY_HEX, alt_fill=CARD_BG):
    """A standard table with navy header + alternating row shading."""
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER

    # Column widths
    if col_widths_inches:
        for i, w in enumerate(col_widths_inches):
            for cell in table.columns[i].cells:
                cell.width = Inches(w)

    # Header row
    for i, h in enumerate(headers):
        cell = table.rows[0].cells[i]
        set_cell_shade(cell, header_fill)
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        cell.paragraphs[0].paragraph_format.space_after = Pt(0)
        add_run(cell.paragraphs[0], h, bold=True,
                color=RGBColor(0xFF, 0xFF, 0xFF), size=10.5)

    # Data rows
    for r_idx, row in enumerate(rows):
        for c_idx, cell_content in enumerate(row):
            cell = table.rows[r_idx + 1].cells[c_idx]
            cell.vertical_alignment = WD_ALIGN_VERTICAL.TOP
            cell.paragraphs[0].paragraph_format.space_after = Pt(0)
            if r_idx % 2 == 1:
                set_cell_shade(cell, alt_fill)
            # Support tuple (text, bold, color, mono) or plain str
            if isinstance(cell_content, tuple):
                text, *opts = cell_content
                bold = opts[0] if len(opts) > 0 else False
                color = opts[1] if len(opts) > 1 else BODY
                mono = opts[2] if len(opts) > 2 else False
                add_run(cell.paragraphs[0], text, bold=bold,
                        color=color, size=10, mono=mono)
            else:
                add_run(cell.paragraphs[0], str(cell_content),
                        color=BODY, size=10)

    set_table_borders(table)
    doc.add_paragraph()
    return table


def add_bulleted(doc, items, *, indent=0.25):
    """Add a bulleted list with consistent style."""
    for item in items:
        p = doc.add_paragraph(style="List Bullet")
        p.paragraph_format.left_indent = Inches(indent)
        p.paragraph_format.space_after = Pt(4)
        # If item is a tuple, first element is bold prefix
        if isinstance(item, tuple):
            prefix, body = item
            add_run(p, prefix, bold=True, color=DARK_TEXT, size=11)
            add_run(p, " — " + body, color=BODY, size=11)
        else:
            add_run(p, item, color=BODY, size=11)


def add_code_block(doc, lines, *, font_size=9.5):
    """Dark-bg code block, monospaced, ice text."""
    table = doc.add_table(rows=1, cols=1)
    cell = table.rows[0].cells[0]
    set_cell_shade(cell, "1A1F3A")
    cell.paragraphs[0].paragraph_format.space_after = Pt(0)
    for i, line in enumerate(lines):
        if i == 0:
            p = cell.paragraphs[0]
        else:
            p = cell.add_paragraph()
        p.paragraph_format.space_after = Pt(0)
        add_run(p, line, mono=True, color=RGBColor(0xB8, 0xC5, 0xE0), size=font_size)
    set_table_borders(table, "2A3473", "4")
    doc.add_paragraph()


def add_section_divider(doc):
    """Horizontal-rule style divider between major sections."""
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(8)
    p.paragraph_format.space_after = Pt(8)
    p_pr = p._p.get_or_add_pPr()
    p_bdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "6")
    bottom.set(qn("w:color"), "DDE5F0")
    p_bdr.append(bottom)
    p_pr.append(p_bdr)


# ════════════════════════════════════════════════════════════════════════
# Build the document
# ════════════════════════════════════════════════════════════════════════

def build():
    doc = Document()

    # Page margins
    for section in doc.sections:
        section.top_margin = Cm(2.0)
        section.bottom_margin = Cm(2.0)
        section.left_margin = Cm(2.2)
        section.right_margin = Cm(2.2)

    # Default font
    style = doc.styles["Normal"]
    style.font.name = "Calibri"
    style.font.size = Pt(11)

    # ─── COVER ─────────────────────────────────────────────────────────
    # Some vertical breathing room
    for _ in range(4):
        doc.add_paragraph()

    cover_eyebrow = doc.add_paragraph()
    cover_eyebrow.alignment = WD_ALIGN_PARAGRAPH.CENTER
    add_run(cover_eyebrow, "RISK NEXUS", bold=True, color=ACCENT, size=14)

    cover_title = doc.add_paragraph()
    cover_title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cover_title.paragraph_format.space_before = Pt(20)
    add_run(cover_title, "Phase 5 — Defendability Roadmap",
            bold=True, color=DEEP_NAVY, size=32)

    cover_sub = doc.add_paragraph()
    cover_sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cover_sub.paragraph_format.space_before = Pt(14)
    add_run(cover_sub,
            "How we evolve from LLM-judgement to source-and-evidence",
            italic=True, color=BODY, size=14)

    # Divider line
    for _ in range(2):
        doc.add_paragraph()

    cover_meta = doc.add_paragraph()
    cover_meta.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cover_meta.paragraph_format.space_before = Pt(40)
    add_run(cover_meta, "Document for SME review", color=SUBTLE, size=12)

    cover_date = doc.add_paragraph()
    cover_date.alignment = WD_ALIGN_PARAGRAPH.CENTER
    add_run(cover_date, "8 May 2026", color=SUBTLE, size=11)

    cover_owner = doc.add_paragraph()
    cover_owner.alignment = WD_ALIGN_PARAGRAPH.CENTER
    add_run(cover_owner, "Risk Nexus engineering", color=SUBTLE, size=11, italic=True)

    doc.add_page_break()

    # ─── 1. EXECUTIVE SUMMARY ──────────────────────────────────────────
    add_heading(doc, "1. Executive Summary", level=1)

    add_heading(doc, "The problem in one sentence", level=3)
    add_para(doc,
        "Today, large parts of Risk Nexus's analytical surface — severity scoring, "
        "threat-cluster macro implications, and (in places) elasticity assertions — "
        "depend on LLM judgement without a quantitative audit trail. This is fine "
        "for an exploratory tool. It does not survive a deep-dive review where every "
        "number on screen will be probed.")

    add_heading(doc, "The single defensibility bar", level=3)
    add_callout(doc,
        "Pick any number on screen → click once → see its provenance.",
        color_hex=NAVY_HEX)

    add_para(doc,
        "For every value the platform displays — a severity score, a Prism driver "
        "direction, a cascade β, a projected KRI — there must be an answer to "
        "\"where did this come from\" that is one of:")
    add_bulleted(doc, [
        ("Fitted statistical relationship", "with R², sample size, fit method"),
        ("Curated value with literature citation", "paper, regulator publication, vendor data with page reference"),
        ("Expert prior", "explicitly flagged in the UI as such — never implicit"),
    ])
    add_para(doc,
        "If any value answers \"the LLM said so\" or \"trust me\", we have not yet "
        "shipped Phase 5.", italic=True, color=SUBTLE)

    add_heading(doc, "What we are proposing", level=3)
    add_para(doc,
        "Five work-streams, sequenced into four sprints, ~10 weeks of solo "
        "engineering work.")

    add_styled_table(doc,
        headers=["#", "Work-stream", "What it fixes"],
        rows=[
            [("1", True, NAVY), ("Severity model", True, DARK_TEXT),
             "Today 100% LLM-driven. Becomes a feature-explainable scorecard with LLM as one capped input among eight."],
            [("2", True, NAVY), ("Prism rule expansion", True, DARK_TEXT),
             "Today only 2 of 8 cluster categories have curated rules. All 8 get YAML rules + literature refs, plus a fitted-elasticity layer that activates as data accumulates."],
            [("3", True, NAVY), ("Cascade visualisation", True, DARK_TEXT),
             "Today the math is solid but invisible. Trace-on-click, with full β provenance, makes every cascade step inspectable on screen."],
            [("4", True, NAVY), ("Retail Banking vertical", True, DARK_TEXT),
             "Today insurance-only. Adds a parallel retail vertical (mortgage, vehicle, unsecured personal, credit card)."],
            [("5", True, NAVY), ("KRI historical time-series", True, DARK_TEXT),
             "Today a single current_value per KRI. Becomes 5–10 years of monthly history, sourced and citable."],
        ],
        col_widths_inches=[0.4, 1.7, 4.5])

    add_heading(doc, "Sequencing", level=3)
    add_para(doc,
        "Work-streams 4 + 5 collapse into the urgent demo sprint. Work-streams "
        "1, 2, 3 follow serially post-demo.")
    add_code_block(doc, [
        "Sprint 1 (Wk 0–4)  —  WS 4 + 5  —  Retail vertical + history loader (DEMO)",
        "Sprint 2 (Wk 5–6)  —  WS 1      —  Severity model",
        "Sprint 3 (Wk 7–8)  —  WS 2      —  Prism rule expansion",
        "Sprint 4 (Wk 9–10) —  WS 3      —  Cascade visualisation",
    ])

    add_heading(doc, "What we need from SMEs", level=3)
    add_para(doc,
        "Five concrete decisions, captured at the end of this document. The most "
        "consequential are: (1) tolerance for synthetic data while real-data "
        "onboarding completes, and (2) whether ~10% of edges shipping as "
        "\"expert prior\" with explicit UI flagging is acceptable for the demo bar.")

    doc.add_page_break()

    # ─── 2. THE DEFENSIBILITY PROBLEM TODAY ────────────────────────────
    add_heading(doc, "2. The defensibility problem today", level=1)
    add_para(doc,
        "Risk Nexus has five layers where a sceptical reviewer could probe and "
        "find an unsatisfying answer.")

    add_styled_table(doc,
        headers=["Layer", "What's defensible today", "What isn't"],
        rows=[
            [("Ingestion", True, DARK_TEXT),
             "Source URL, published date, hash + semantic dedup all logged",
             "—"],
            [("Severity scoring", True, DARK_TEXT),
             "LLM produces 1–10 score, recency modifier applied",
             "No feature breakdown · LLM is non-deterministic · \"why this 7 not 6\" has no answer"],
            [("Threat clustering", True, DARK_TEXT),
             "Algorithm is deterministic, thresholds documented",
             "—"],
            [("Prism (cluster → macros)", True, DARK_TEXT),
             "2 of 8 categories curated in YAML with rationale",
             "6 of 8 categories: LLM picks direction + magnitude with no citation · magnitude→% lookup is hardcoded frontend constants · drivers are insurance-shaped"],
            [("Macro shock simulator", True, DARK_TEXT),
             "Math correct · elasticity_snapshot persisted per run · curated β have rationale + literature_ref",
             "Trace forensics not exposed in UI · Insurance-only vertical · KRI baselines have no historical series"],
        ],
        col_widths_inches=[1.5, 2.5, 2.6])

    add_para(doc,
        "The math in the simulator is the strongest part of the platform; it is "
        "also the one least visible to a reviewer because the UI does not "
        "surface where each number came from. Phase 5 fixes both the actual gaps "
        "(severity, Prism, retail vertical, history) and the visibility gap "
        "(cascade trace).")

    doc.add_page_break()

    # ─── 3. THE FIVE WORK-STREAMS ──────────────────────────────────────
    add_heading(doc, "3. The five work-streams", level=1)

    # ── 3.1 Severity Model ──
    add_heading(doc, "3.1  Severity Model  (Work-stream 1)", level=2)

    add_heading(doc, "Today", level=3)
    add_para(doc,
        "The score_severity LLM tool returns 1–10 inside each specialist agent. "
        "Multi-agent path uses an LLM aggregation with max(severities) fallback. "
        "Recency modifier added. Clamped. End of chain. No feature breakdown. "
        "No calibration. No replayability.")

    add_heading(doc, "Phase 5 approach — hybrid scorecard with LLM as one capped feature", level=3)
    add_code_block(doc, [
        "severity = normalise_to_1_10(",
        "    w_source  · source_authority           [0..2]   ← from RawSignal source family",
        "  + w_entity  · entity_watchlist_overlap   [0..2]   ← cosine sim to watchlist",
        "  + w_sent    · sentiment_intensity        [-1..+1] ← existing sentiment field",
        "  + w_kri     · current_kri_pressure       [0..2]   ← KRI traffic-light state at signal time",
        "  + w_hist    · historic_analogue_sim      [0..2]   ← Qdrant similarity to past labelled high-sev",
        "  + w_llm     · llm_severity_capped        [0..3]   ← existing tool output, capped at 3 of 13",
        "  + w_agree   · multi_agent_agreement      [0..1]   ← count of specialists that fired",
        "  + w_recent  · recency_modifier           [-2..+1] ← existing time-decay rule",
        ")",
    ], font_size=9)

    add_para(doc,
        "The LLM still contributes — but capped at 3 points of 13 total, so it "
        "can no longer dominate. Every other component traces to a named "
        "upstream value. The dossier UI gets a stacked-bar \"Severity "
        "breakdown\" panel. Auditor probes \"why 7?\" → the bars + tooltip "
        "table answer with arithmetic.")

    add_heading(doc, "Why this fits cold-start", level=3)
    add_para(doc,
        "We do not yet have 1000+ analyst-labelled signals required for a pure "
        "ML model. Expert-prior weights are set by an analyst panel, "
        "periodically re-tuned. As labels accumulate (front-loaded by 300 "
        "grades during Sprint 2 + organic grading from analysts using the "
        "dossier), Phase 6 may migrate to a calibrated ensemble.")

    add_heading(doc, "Effort", level=3)
    add_para(doc, "~7–10 days.", bold=True, color=GOLD)

    # ── 3.2 Prism Rule Expansion ──
    add_heading(doc, "3.2  Prism Rule Expansion  (Work-stream 2)", level=2)

    add_heading(doc, "Today", level=3)
    add_para(doc,
        "2 of 8 cluster categories (climate · cyber) have hand-curated YAML "
        "rules in cluster_macro_rules.yaml. The other 6 (credit · fraud · "
        "market · operational · model · regulatory) fall through to a "
        "free-form LLM generation that asserts direction and magnitude with no "
        "quantitative backing. The qualitative→percentage conversion is a "
        "hardcoded frontend constants block in PrismPanel.tsx. The driver list "
        "is insurance-shaped (brent · gpr · usd_zar · global_reins_index) — "
        "irrelevant for retail credit clusters.")

    add_heading(doc, "Phase 5 approach — curated backbone + fitted refinement", level=3)
    add_para(doc,
        "Same architectural shape as the macro graph today: a curated value "
        "with literature reference is the day-one default; a fitted value (β, "
        "R², n) is computed when historical data supports it; resolution at "
        "runtime prefers fitted when ", italic=False, space_after=2)
    add_callout(doc, "R² > 0.4   AND   n ≥ 30",
                color_hex=ACCENT_HEX, text_color=RGBColor(0xFF, 0xFF, 0xFF))
    add_para(doc,
        "Else the curated value is used. Quarterly refit cadence keeps fits current.")

    add_heading(doc, "Three concrete changes", level=3)
    add_bulleted(doc, [
        ("Per-vertical drivers", "Retail credit clusters push provision coverage, not reinsurance. Driver lists become vertical-aware (insurance: brent/gpr/usd_zar/reins · retail: repo/HPI/unemployment/usd_zar)."),
        ("Magnitude calibration moves to a database table", "New prism_magnitude_calibration table replaces frontend constants. Every weak/moderate/strong number is sourced and migration-tracked."),
        ("Citations surface in the UI", "Each driver entry gets a hover/click revealing rationale + literature_ref + [fitted on N obs, R²=X] indicator when fitted-path was used."),
    ])
    add_para(doc,
        "LLM path becomes an explicit fallback only when YAML and fits are both "
        "empty, and is flagged in the UI as \"AI-generated, awaiting curation\".",
        italic=True, color=SUBTLE)

    add_heading(doc, "Effort", level=3)
    add_para(doc, "~8–10 days.", bold=True, color=GOLD)

    # ── 3.3 Cascade Visualisation ──
    add_heading(doc, "3.3  Cascade Visualisation  (Work-stream 3)", level=2)

    add_heading(doc, "Today", level=3)
    add_para(doc,
        "The math in the simulator is solid: every macro→macro and macro→micro "
        "edge has a per-period contribution; elasticity_snapshot_json "
        "persisted per run captures every β used; a trace endpoint exists at "
        "GET /shock/runs/{id}/trace. What's missing is the UI consumer for "
        "this trace data.")

    add_heading(doc, "Phase 5 approach — trace-on-click + period scrubber", level=3)
    add_para(doc,
        "Click any node — Sankey or grid — and a side-pane opens showing:")
    add_bulleted(doc, [
        ("Variable, period, projected value, KRI status", "the headline numbers"),
        ("Inbound contributions table", "(driver · src_period_value · β · lag · damping · contribution) with Σ contributions = total"),
        ("Composite handling", "for derived KRIs (motor_combined_ratio etc), shows the weighted-sum breakdown of constituents"),
        ("β provenance per row", "[CURATED · BIS WP-987] / [FITTED · R²=0.62 · n=84] / [EXPERT · awaiting fit]"),
    ])

    add_para(doc,
        "Plus a period scrubber above the Sankey with positions {0, 3, 6, 12}, "
        "defaulting to t=12 (horizon). Auto-play preview animates through "
        "periods on first open.")

    add_para(doc,
        "Plus an \"Export trace\" button producing a one-page PDF with the "
        "arithmetic + provenance — for committee packs.", bold=True, color=DARK_TEXT)

    add_heading(doc, "Why this nails the brief", level=3)
    add_para(doc,
        "Every old ShockRun reproduces its own forensics retroactively because "
        "we already persist elasticity_snapshot_json. Even when coefficients "
        "are re-seeded, prior runs survive intact — trace reads from snapshot, "
        "never from current macro_links rows.")

    add_heading(doc, "Effort", level=3)
    add_para(doc, "~6–8 days.", bold=True, color=GOLD)

    # ── 3.4 Retail Banking ──
    add_heading(doc, "3.4  Retail Banking Vertical  (Work-stream 4)", level=2)

    add_heading(doc, "Today", level=3)
    add_para(doc,
        "Every retail-shaped asset is implicitly insurance: the "
        "absa_insurance_baselines.yaml seed file, composite KRI rules "
        "hardcoded in simulator.py, a single business_line enum on micro "
        "links. The data model already permits multi-vertical use (the schema "
        "is generic), but every populated row is insurance.")

    add_heading(doc, "Phase 5 approach — schema refactor + retail population", level=3)
    add_para(doc, "Schema changes (multi-vertical foundation):", bold=True, color=DARK_TEXT)
    add_bulleted(doc, [
        "New Vertical table: (code, label, default_t1_codes_json, is_active)",
        "micro_variable_baselines and macro_micro_links gain vertical_id FK",
        "Composite rules move from Python dict in simulator.py to a composite_kri_rules table",
        "is_user_shockable becomes vertical-scoped via a join table",
        "UI gets a vertical switcher (top-bar dropdown), defaulting to retail for the demo",
        "Insurance state survives the migration unchanged — full functional regression test gates each schema deploy",
    ])

    add_para(doc, "Retail population — breadth-first across 4 products:",
             bold=True, color=DARK_TEXT)
    add_styled_table(doc,
        headers=["Product", "Sample KRIs", "Macro→micro edges"],
        rows=[
            [("Mortgage", True, DARK_TEXT),
             "NPL ratio · arrears 30/90 · LTV migration · ECL coverage",
             ("~4", True, ACCENT)],
            [("Vehicle finance", True, DARK_TEXT),
             "Vehicle NPL · vehicle arrears · write-off ratio",
             ("~3", True, ACCENT)],
            [("Unsecured personal", True, DARK_TEXT),
             "Unsecured NPL · DSTI · balance growth · provision coverage",
             ("~4", True, ACCENT)],
            [("Credit card", True, DARK_TEXT),
             "Card NPL · revolver rate · spend velocity",
             ("~3", True, ACCENT)],
        ],
        col_widths_inches=[1.5, 3.7, 1.4])

    add_para(doc, "Composite KRIs (3):", bold=True, color=DARK_TEXT)
    add_bulleted(doc, [
        ("retail_credit_loss_ratio", "book-weighted across products"),
        ("retail_provision_coverage", ""),
        ("retail_capital_consumption", "RWA × default rate"),
    ])

    add_para(doc, "T1 (user-shockable in retail mode):", bold=True, color=DARK_TEXT)
    add_para(doc,
        "usd_zar · gpr_index · sarb_repo (promoted from T2) · sa_house_price_index "
        "(new) · sa_unemployment (promoted from T2)", italic=True)

    add_para(doc, "Edge-mix calibration target:", bold=True, color=DARK_TEXT)
    add_styled_table(doc,
        headers=["Class", "Share", "What it means"],
        rows=[
            [("Curated", True, GREEN),
             ("60–70 %", True, GREEN),
             "Literature ref (BIS · SARB FSR · IMF FSAP · NCR)"],
            [("Fitted", True, ACCENT),
             ("20–30 %", True, ACCENT),
             "Regression on 10y monthly history where data exists"],
            [("Expert prior", True, GOLD),
             ("~10 %", True, GOLD),
             "Explicitly flagged in UI; Phase 6 commitment to fit when data sourced"],
        ],
        col_widths_inches=[1.3, 1.2, 4.1])

    add_heading(doc, "Effort", level=3)
    add_para(doc, "Folded into Sprint 1 alongside WS 5 — ~16–19 days for both combined.",
             bold=True, color=GOLD)

    # ── 3.5 KRI History ──
    add_heading(doc, "3.5  KRI Historical Time-Series  (Work-stream 5)", level=2)

    add_heading(doc, "Today", level=3)
    add_para(doc,
        "Each KRIThreshold row has a single current_value. There is no "
        "time-series. Claims about \"we can show how this KRI moved through "
        "the 2020 shock\" cannot be substantiated; everything that should "
        "follow from history (fitted Prism elasticities, KRI-pressure feature "
        "in severity model, event-correlation narrative) stays anecdotal.")

    add_heading(doc, "Phase 5 approach — source-tiered historical loader", level=3)
    add_styled_table(doc,
        headers=["Tier", "Source", "Coverage", "Confidence"],
        rows=[
            [("Public free", True, GREEN),
             "StatsSA P0141 (CPI), SARB MMR/bond_10y/repo, QLFS (unemployment), Yahoo Finance for JSE/oil/FX",
             "10–25y monthly, citable",
             ("High", True, GREEN)],
            [("Vendor-licensed", True, ACCENT),
             "FNB HPI / ABSA HPI for house prices · NCR Consumer Credit detail",
             "12y monthly, citable, needs license",
             ("High once procured", True, ACCENT)],
            [("Synthetic-anchored (demo path)", True, GOLD),
             "Per-product arrears synthesised from NCR aggregate × industry-typical mix; tagged source_type=synthetic_anchored",
             "Medium, transparent",
             ("Acceptable for demo", True, GOLD)],
        ],
        col_widths_inches=[1.4, 2.5, 1.6, 1.1])

    add_callout(doc,
        "Decision per SME guidance: Phase 5 ships with synthetic-anchored data "
        "for the demo. Real-data swap-in is a row-by-row migration "
        "post-client-onboarding.",
        color_hex=GOLD_HEX, text_color=RGBColor(0xFF, 0xFF, 0xFF))

    add_heading(doc, "Effort", level=3)
    add_para(doc, "Folded into Sprint 1 alongside WS 4 — ~16–19 days for both combined.",
             bold=True, color=GOLD)

    doc.add_page_break()

    # ─── 4. MULTI-VERTICAL ─────────────────────────────────────────────
    add_heading(doc, "4. Multi-vertical: Insurance + Retail Banking", level=1)
    add_para(doc,
        "Why retail matters now: the upcoming demo audience is a banking — not "
        "insurance — review. Showing only insurance shocks would put the "
        "platform on the wrong vertical for the conversation that's actually "
        "about to happen.")
    add_para(doc,
        "The data model already permits multi-vertical use; what doesn't is "
        "the populated content (every YAML, every Python dict, every threshold "
        "YAML is insurance-shaped). Phase 5 turns the model from monomorphic "
        "to genuinely multi-vertical (insurance + retail, with schema room for "
        "wholesale and asset management in Phase 6).")

    add_heading(doc, "Where insurance and retail differ", level=3)
    add_styled_table(doc,
        headers=["Dimension", "Insurance (today)", "Retail Banking (Phase 5)"],
        rows=[
            [("T1 user-shockable", True, DARK_TEXT),
             "brent · usd_zar · gpr · global_reins_index",
             "usd_zar · gpr · repo · sa_house_price_index · sa_unemployment"],
            [("T2 most relevant", True, DARK_TEXT),
             "fuel · CPI · JSE all-share",
             "repo · 10y bond · unemployment · CPI · HPI · disposable income"],
            [("Micros", True, DARK_TEXT),
             "Combined ratios, severity, frequency, lapse, SCR",
             "NPL ratio, arrears by product, LTV, DSTI, ECL coverage"],
            [("Composites", True, DARK_TEXT),
             "Motor / property combined ratio · life SCR",
             "Retail credit loss ratio · provision coverage · capital consumption"],
        ],
        col_widths_inches=[1.6, 2.4, 2.6])

    add_para(doc,
        "global_reins_index is irrelevant for retail. sa_house_price_index is "
        "irrelevant for insurance (today). Some T2s (CPI, unemployment, repo) "
        "are shared and matter to both — driving the case for a generic "
        "multi-vertical schema rather than two parallel single-vertical builds.",
        italic=True, color=SUBTLE)

    doc.add_page_break()

    # ─── 5. SEQUENCING & TIMELINE ──────────────────────────────────────
    add_heading(doc, "5. Sequencing & timeline", level=1)

    add_heading(doc, "Critical path", level=3)
    add_code_block(doc, [
        "                  ┌─ provides KRI history → WS 1 (kri_pressure feature)",
        "WS 4+5 (Sprint 1) ┤",
        "                  └─ provides macro history → WS 2 (prism fitter)",
        "",
        "WS 1 (Sprint 2) ── provides labels (severity grades) → WS 2 (refit)",
        "",
        "WS 2 (Sprint 3) ── independent",
        "WS 3 (Sprint 4) ── independent (only needs elasticity_snapshot_json,",
        "                                already persisted)",
    ])

    add_heading(doc, "Sprint plan", level=3)
    add_styled_table(doc,
        headers=["Sprint", "Calendar", "Work-streams", "Effort", "Deliverable"],
        rows=[
            [("1", True, NAVY), "Wk 0–4",
             ("WS 4 + 5", True, ACCENT),
             ("16–19 d", True, GOLD),
             "Demo-ready retail vertical with multi-vertical schema, source-tiered history, retail edges (curated + fitted), narrative + Sankey wired"],
            [("2", True, NAVY), "Wk 5–6",
             ("WS 1", True, ACCENT),
             ("7–10 d", True, GOLD),
             "Severity scorecard live; dossier shows feature breakdown panel; 300 backfilled labels"],
            [("3", True, NAVY), "Wk 7–8",
             ("WS 2", True, ACCENT),
             ("8–10 d", True, GOLD),
             "All 8 cluster categories curated; magnitude calibration in DB; per-vertical Prism panels"],
            [("4", True, NAVY), "Wk 9–10",
             ("WS 3", True, ACCENT),
             ("6–8 d", True, GOLD),
             "Trace-on-click everywhere; period scrubber; PDF export of trace"],
            [("Total", True, DEEP_NAVY), ("10 weeks", True, DEEP_NAVY),
             ("All 5 WS", True, DEEP_NAVY),
             ("37–47 d", True, DEEP_NAVY),
             ("Phase 5 done", True, GREEN)],
        ],
        col_widths_inches=[0.6, 0.9, 1.0, 0.8, 3.4])

    add_heading(doc, "Parallel free-start", level=3)
    add_para(doc,
        "The analyst-grading workflow for the 300 historic-signal labels "
        "needed by WS 1 can begin during Sprint 1. No engineering blocker — "
        "it's a UI affordance plus a CSV export. Worth scoping ~1 day in "
        "Sprint 1 to surface the grading panel so labels accumulate while "
        "WS 4+5 builds.")

    doc.add_page_break()

    # ─── 6. SUCCESS CRITERIA ───────────────────────────────────────────
    add_heading(doc, "6. Success criteria", level=1)
    add_para(doc,
        "The single defensibility bar — pick any number on screen → click "
        "once → see provenance — translates per work-stream:")

    add_styled_table(doc,
        headers=["WS", "Click-target", "Provenance expected"],
        rows=[
            [("4", True, NAVY), "retail edge β",
             "[FITTED · R²=0.X · n=Y]  or  [CURATED · SARB FSR p.42]  or  [EXPERT · awaiting data]"],
            [("5", True, NAVY), "KRI series point",
             "source_type · source_url · source_doc · as_of_date"],
            [("1", True, NAVY), "severity score",
             "feature breakdown bar chart (8 components, weighted, named)"],
            [("2", True, NAVY), "Prism driver entry",
             "rationale + literature_ref OR [fitted on N obs, R²=X]"],
            [("3", True, NAVY), "cascade node value",
             "per-contribution arithmetic + per-β provenance from snapshot"],
        ],
        col_widths_inches=[0.5, 1.7, 4.4])

    add_callout(doc,
        "A run is \"Phase-5 ready\" when every cell of every dashboard "
        "answers click-for-provenance within 1 click. No exceptions.",
        color_hex=NAVY_HEX)

    # ─── 7. RISKS ──────────────────────────────────────────────────────
    add_heading(doc, "7. Risks & mitigations", level=1)

    add_styled_table(doc,
        headers=["Risk", "Likelihood", "Mitigation"],
        rows=[
            ["Vendor data licensing (FNB HPI, BankservAfrica) blocks history loader",
             ("Medium", True, GOLD),
             "Phase 5 ships synthetic-anchored for affected series with explicit UI flag. Real-data swap-in is a row-by-row migration post-client-onboarding. (Decided per SME guidance.)"],
            ["Vehicle-theft data is annual, not monthly",
             ("High", True, RED),
             "Mark vehicle-theft → write-off-ratio as expert_prior from day 1. Acknowledge gap in UI; Phase 6 work-stream when monthly granularity is sourced."],
            ["SME pushback: \"we want everything fitted, no priors\"",
             ("Medium", True, GOLD),
             "Show the data-limits matrix upfront. ~10% of edges ship as expert-prior with explicit flagging. Honest alternative is silent assertion which fails deep-dive harder."],
            ["Schema migration breaks live insurance flows",
             ("Medium", True, GOLD),
             "Parity matrix test (existing insurance shock runs reproduce identically post-migration) gates each schema deploy."],
            ["LLM cost regression from severity scorer",
             ("Low", True, GREEN),
             "Net LLM call count is flat — we cap LLM influence, we don't add calls. Cost test in Sprint 2 to confirm."],
            ["Sprint 1 timeline slips (16–19 d in 20 working days is tight)",
             ("Medium", True, GOLD),
             "Fallback: demo with insurance retained as live + retail in shadow mode (read-only, populated with curated-only edges). Less powerful but ships."],
        ],
        col_widths_inches=[2.5, 1.0, 3.1])

    doc.add_page_break()

    # ─── 8. PHASE 6 (DEFERRED) ─────────────────────────────────────────
    add_heading(doc, "8. Phase 6 — Explicitly deferred", level=1)
    add_para(doc, "So the SME audience can see the boundary clearly:")
    add_bulleted(doc, [
        ("Migration of severity model to a calibrated ensemble", "gated on accumulating ≥1000 labels"),
        ("Cascade replay animation", "educational walk-through of cascade firing in topo order; expensive, narrow audience"),
        ("Additional verticals", "wholesale banking, asset management — schema supports them; Phase 6 populates"),
        ("Multi-tenant isolation", "different banks, different brand — orthogonal to defensibility"),
        ("Real-time fitter", "refit on every new observation (Phase 5 fits quarterly)"),
        ("Magnitude calibration data-fit", "Phase 5 ships current frontend constant values; Phase 6 fits them on history"),
        ("Real-data swap-in for synthetic series", "kicks in row-by-row as client onboarding lands real licensed feeds"),
    ])

    # ─── 9. OPEN QUESTIONS FOR SMEs ────────────────────────────────────
    add_heading(doc, "9. Open questions for SMEs", level=1)
    add_para(doc,
        "Five concrete items where SME input is most valuable. Recommended "
        "answers in italics; final calls are theirs.")

    questions = [
        ("1.  Synthetic data for the demo, real data on onboarding — confirmed direction?",
         "Recommended: yes — proceed with synthetic-anchored loader for vendor-locked series; replace row-by-row post-onboarding. UI flag stays visible until replaced."),
        ("2.  Expert-prior tolerance — is ~10% of retail edges shipping as [EXPERT · awaiting fit] acceptable for the demo?",
         "Recommended: yes — explicit flagging is the defensible answer; silent assertion is the alternative and fails harder under scrutiny."),
        ("3.  Severity weights — analyst panel sets initial values, periodic re-tune as labels accumulate?",
         "Recommended: yes — analyst panel for cold-start, re-tune via 5-fold CV every 6 months once labels reach n ≥ 200."),
        ("4.  Magnitude calibration values — current frontend constants ship for the demo, Phase 6 plans the data-fit?",
         "Recommended: yes for demo. Phase 6 commitment to refit calibration on history once stable."),
        ("5.  Phase 5 vs Phase 6 boundary — anything in section 8 that should be pulled forward, or anything in Phase 5 pushed back?",
         "Recommended: hold the boundary as drawn. Defendability work first, polish and additional verticals next."),
    ]
    for q, rec in questions:
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(10)
        p.paragraph_format.space_after = Pt(2)
        add_run(p, q, bold=True, color=DARK_TEXT, size=11)
        p2 = doc.add_paragraph()
        p2.paragraph_format.left_indent = Inches(0.3)
        p2.paragraph_format.space_after = Pt(6)
        add_run(p2, rec, italic=True, color=ACCENT, size=10.5)

    doc.add_page_break()

    # ─── 10. APPENDIX — GLOSSARY ───────────────────────────────────────
    add_heading(doc, "10. Appendix — Glossary of system terms", level=1)

    glossary = [
        ("RawSignal",
         "One ingested feed item (RSS / NewsAPI / CSV). Persistent row with source URL, hash, dedup status."),
        ("RiskItem",
         "Output of the LangGraph orchestrator after a RawSignal is processed. Has severity, category, entities, alert_level."),
        ("Cluster",
         "A group of RiskItems sharing entities (greedy seed-and-grow). Surface-level unit for daily briefings."),
        ("Prism",
         "Macro-implications panel attached to a cluster. Translates \"what is this cluster\" → \"which macros move how\". SA-relevance gated."),
        ("Cascade",
         "Simulator's propagation of shocks through the macro DAG: T1 → T2 → Insurance / Retail micros, with elasticity, lag, damping."),
        ("T1",
         "Tier-1 macro — exogenous, user-shockable (e.g. brent_crude, usd_zar)."),
        ("T2",
         "Tier-2 macro — derived via cascade (e.g. sa_cpi_yoy is derived from fuel + zar pass-through)."),
        ("Micro",
         "Per-vertical KRI input variable (e.g. motor_claims_severity, mortgage_npl_ratio)."),
        ("Composite KRI",
         "Algebra over micros (e.g. motor_combined_ratio = weighted sum of severity, frequency, theft, opex). Not a cascade node."),
        ("β (beta)",
         "Elasticity — driver→target sensitivity. Curated (literature-cited) or fitted (regression on history) or expert-prior (flagged)."),
        ("Elasticity snapshot",
         "JSON blob persisted with each ShockRun capturing every β used at run time. Enables retroactive trace forensics."),
        ("KRI traffic-light",
         "Green / amber / red status of a KRI vs its threshold (higher_is_worse or higher_is_better)."),
    ]
    add_styled_table(doc,
        headers=["Term", "What it means in Risk Nexus"],
        rows=[[
            (term, True, NAVY),
            meaning,
        ] for term, meaning in glossary],
        col_widths_inches=[1.6, 5.0])

    # ─── End matter ────────────────────────────────────────────────────
    add_section_divider(doc)
    end_p = doc.add_paragraph()
    end_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    add_run(end_p, "Risk Nexus  ·  Phase 5 Defendability Roadmap  ·  Draft for SME review",
            italic=True, color=SUBTLE, size=10)

    # Save
    out_dir = Path(__file__).parent.parent / "docs"
    out_path = out_dir / "Risk_Nexus_Phase5_Defendability_Roadmap.docx"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(out_path)
    print(f"WROTE: {out_path}")
    return out_path


if __name__ == "__main__":
    build()

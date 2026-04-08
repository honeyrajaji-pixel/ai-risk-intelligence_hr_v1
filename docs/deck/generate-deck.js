const pptxgen = require("pptxgenjs");

const pres = new pptxgen();
pres.layout = "LAYOUT_16x9";
pres.author = "Zot Technologies";
pres.title = "AI Risk Intelligence Platform - ABSA";

// ── Color Palette: Midnight Executive + ABSA Red accent ──
const C = {
  navy:      "0F1729",
  darkNavy:  "0A1020",
  midNavy:   "1A2744",
  lightNavy: "243356",
  white:     "FFFFFF",
  offWhite:  "E8ECF4",
  muted:     "94A3B8",
  accent:    "3B82F6",  // blue accent
  red:       "EF4444",
  amber:     "F59E0B",
  green:     "22C55E",
  teal:      "14B8A6",
  purple:    "8B5CF6",
  absaRed:   "AF1F24",  // ABSA brand red
};

const FONT_TITLE = "Trebuchet MS";
const FONT_BODY = "Calibri";

// Helper: factory for shadows (never reuse objects)
const mkShadow = () => ({ type: "outer", blur: 8, offset: 3, angle: 135, color: "000000", opacity: 0.2 });

// ═══════════════════════════════════════════════════════════
// SLIDE 1: Title
// ═══════════════════════════════════════════════════════════
let s1 = pres.addSlide();
s1.background = { color: C.darkNavy };

// Decorative shapes
s1.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 0.08, h: 5.625, fill: { color: C.accent } });
s1.addShape(pres.shapes.RECTANGLE, { x: 0, y: 4.8, w: 10, h: 0.08, fill: { color: C.accent, transparency: 40 } });

// Title
s1.addText("AI Risk Intelligence\nPlatform", {
  x: 0.8, y: 1.0, w: 6, h: 2.2,
  fontFace: FONT_TITLE, fontSize: 40, color: C.white, bold: true,
  lineSpacingMultiple: 1.1, margin: 0,
});

// Subtitle
s1.addText("Turning Risk Signals into Actionable Intelligence", {
  x: 0.8, y: 3.2, w: 6, h: 0.5,
  fontFace: FONT_BODY, fontSize: 18, color: C.accent, italic: true, margin: 0,
});

// Client context
s1.addText("Prepared for ABSA Group", {
  x: 0.8, y: 4.2, w: 4, h: 0.4,
  fontFace: FONT_BODY, fontSize: 14, color: C.muted, margin: 0,
});
s1.addText("March 2026  |  Confidential", {
  x: 0.8, y: 4.6, w: 4, h: 0.4,
  fontFace: FONT_BODY, fontSize: 11, color: C.muted, margin: 0,
});

// Right side: abstract graphic
s1.addShape(pres.shapes.OVAL, { x: 7.2, y: 0.8, w: 2.5, h: 2.5, fill: { color: C.accent, transparency: 85 } });
s1.addShape(pres.shapes.OVAL, { x: 7.8, y: 1.5, w: 1.8, h: 1.8, fill: { color: C.accent, transparency: 70 } });
s1.addShape(pres.shapes.OVAL, { x: 8.2, y: 2.0, w: 1.0, h: 1.0, fill: { color: C.accent, transparency: 50 } });
// Connected dots
s1.addShape(pres.shapes.OVAL, { x: 6.5, y: 3.5, w: 0.15, h: 0.15, fill: { color: C.green } });
s1.addShape(pres.shapes.OVAL, { x: 8.5, y: 3.8, w: 0.12, h: 0.12, fill: { color: C.amber } });
s1.addShape(pres.shapes.OVAL, { x: 7.5, y: 4.2, w: 0.1, h: 0.1, fill: { color: C.red } });

// Zot logo text
s1.addText("ZOT", {
  x: 8.5, y: 5.0, w: 1.2, h: 0.4,
  fontFace: FONT_TITLE, fontSize: 12, color: C.muted, align: "right", margin: 0,
});

// ═══════════════════════════════════════════════════════════
// SLIDE 2: The Problem
// ═══════════════════════════════════════════════════════════
let s2 = pres.addSlide();
s2.background = { color: C.white };

s2.addText("The Challenge", {
  x: 0.7, y: 0.4, w: 8, h: 0.7,
  fontFace: FONT_TITLE, fontSize: 32, color: C.navy, bold: true, margin: 0,
});
s2.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: 1.0, w: 1.5, h: 0.04, fill: { color: C.absaRed } });

s2.addText("Financial institutions face an ever-growing volume of risk signals from regulatory bodies, news sources, and market data. The challenge is not the lack of information \u2014 it\u2019s the inability to synthesise it into actionable intelligence fast enough.", {
  x: 0.7, y: 1.3, w: 8.5, h: 1.0,
  fontFace: FONT_BODY, fontSize: 13, color: "475569", lineSpacingMultiple: 1.4, margin: 0,
});

// Problem cards - 2x2 grid
const problems = [
  { icon: "\u26A0", title: "Information Overload", desc: "Thousands of signals from BIS, SARB, Reuters, and industry sources arrive daily with no automated triage", color: C.red },
  { icon: "\u23F1", title: "Delayed Response", desc: "Manual monitoring means risks are identified days or weeks after signals emerge, creating blind spots", color: C.amber },
  { icon: "\uD83D\uDD17", title: "Disconnected Data", desc: "Regulatory changes, fraud patterns, and market shifts are tracked in silos with no correlation analysis", color: C.purple },
  { icon: "\uD83D\uDCCB", title: "No Narrative", desc: "Raw data doesn't tell a story. Decision-makers need contextualised briefs, not spreadsheets of alerts", color: C.accent },
];

problems.forEach((p, i) => {
  const col = i % 2;
  const row = Math.floor(i / 2);
  const x = 0.7 + col * 4.5;
  const y = 2.6 + row * 1.45;

  s2.addShape(pres.shapes.RECTANGLE, {
    x, y, w: 4.2, h: 1.3,
    fill: { color: "F8FAFC" },
    line: { color: "E2E8F0", width: 1 },
    shadow: mkShadow(),
  });
  // Left accent bar
  s2.addShape(pres.shapes.RECTANGLE, { x, y, w: 0.06, h: 1.3, fill: { color: p.color } });

  s2.addText(p.title, {
    x: x + 0.25, y: y + 0.12, w: 3.7, h: 0.35,
    fontFace: FONT_TITLE, fontSize: 13, color: C.navy, bold: true, margin: 0,
  });
  s2.addText(p.desc, {
    x: x + 0.25, y: y + 0.48, w: 3.7, h: 0.7,
    fontFace: FONT_BODY, fontSize: 10.5, color: "64748B", lineSpacingMultiple: 1.3, margin: 0,
  });
});

// ═══════════════════════════════════════════════════════════
// SLIDE 3: Our Solution
// ═══════════════════════════════════════════════════════════
let s3 = pres.addSlide();
s3.background = { color: C.navy };

s3.addText("The Solution", {
  x: 0.7, y: 0.4, w: 8, h: 0.7,
  fontFace: FONT_TITLE, fontSize: 32, color: C.white, bold: true, margin: 0,
});
s3.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: 1.0, w: 1.5, h: 0.04, fill: { color: C.accent } });

s3.addText("An AI-powered platform that continuously ingests risk signals, processes them through specialised AI agents, and delivers narrative-driven intelligence briefs tailored to your organisation.", {
  x: 0.7, y: 1.25, w: 8.5, h: 0.8,
  fontFace: FONT_BODY, fontSize: 13, color: C.offWhite, lineSpacingMultiple: 1.4, margin: 0,
});

// Flow diagram: Ingest -> Process -> Analyse -> Act
const steps = [
  { label: "INGEST", desc: "RSS, NewsAPI,\nRegulatory feeds", color: C.teal },
  { label: "PROCESS", desc: "AI classification,\nEntity extraction", color: C.accent },
  { label: "ANALYSE", desc: "Threat clustering,\nCorrelation mapping", color: C.purple },
  { label: "ACT", desc: "Intelligence briefs,\nAlerts, Actions", color: C.green },
];

steps.forEach((step, i) => {
  const x = 0.7 + i * 2.35;
  const y = 2.4;

  // Circle
  s3.addShape(pres.shapes.OVAL, {
    x: x + 0.55, y, w: 0.9, h: 0.9,
    fill: { color: step.color, transparency: 20 },
    line: { color: step.color, width: 2 },
  });
  s3.addText(String(i + 1), {
    x: x + 0.55, y, w: 0.9, h: 0.9,
    fontFace: FONT_TITLE, fontSize: 20, color: step.color, align: "center", valign: "middle", margin: 0,
  });

  // Arrow (except last)
  if (i < 3) {
    s3.addShape(pres.shapes.LINE, {
      x: x + 1.55, y: y + 0.45, w: 0.7, h: 0,
      line: { color: C.muted, width: 1.5, dashType: "dash" },
    });
  }

  // Label
  s3.addText(step.label, {
    x: x + 0.15, y: y + 1.1, w: 1.7, h: 0.35,
    fontFace: FONT_TITLE, fontSize: 11, color: step.color, align: "center", bold: true, charSpacing: 2, margin: 0,
  });
  s3.addText(step.desc, {
    x: x + 0.05, y: y + 1.4, w: 1.9, h: 0.6,
    fontFace: FONT_BODY, fontSize: 9.5, color: C.muted, align: "center", lineSpacingMultiple: 1.2, margin: 0,
  });
});

// Bottom highlight bar
s3.addShape(pres.shapes.RECTANGLE, {
  x: 0.7, y: 4.6, w: 8.6, h: 0.7,
  fill: { color: C.lightNavy },
});
s3.addText("Multi-agent AI architecture  \u2022  4 specialist agents  \u2022  LangGraph orchestration  \u2022  Real-time processing", {
  x: 0.9, y: 4.65, w: 8.2, h: 0.6,
  fontFace: FONT_BODY, fontSize: 11, color: C.offWhite, align: "center", valign: "middle", margin: 0,
});

// ═══════════════════════════════════════════════════════════
// SLIDE 4: Key Capabilities
// ═══════════════════════════════════════════════════════════
let s4 = pres.addSlide();
s4.background = { color: C.white };

s4.addText("Key Capabilities", {
  x: 0.7, y: 0.4, w: 8, h: 0.7,
  fontFace: FONT_TITLE, fontSize: 32, color: C.navy, bold: true, margin: 0,
});
s4.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: 1.0, w: 1.5, h: 0.04, fill: { color: C.accent } });

const capabilities = [
  { title: "Source Traceability", desc: "Every risk links back to its original signal \u2014 the news article, regulatory notice, or data feed that triggered it. Full audit trail.", color: C.accent },
  { title: "Global Region Filter", desc: "Scope the entire platform to South Africa, Africa, or any region. Dashboard, alerts, digest \u2014 everything filters instantly.", color: C.green },
  { title: "Intelligence Briefings", desc: "AI-generated narrative briefs with threat clusters, trend analysis, and recommended actions. Executive-ready.", color: C.purple },
  { title: "Knowledge Graph", desc: "Visual map of how risks, entities, and regions connect. Discover hidden correlations across thousands of signals.", color: C.teal },
  { title: "Custom Watchlists", desc: "Track specific entities, regions, and risk categories. Get notified when new risks match your focus areas.", color: C.amber },
  { title: "Impact Assessment", desc: "AI-generated 'So What' analysis for every risk \u2014 who\u2019s affected, what\u2019s the exposure, what to do next.", color: C.red },
];

capabilities.forEach((cap, i) => {
  const col = i % 3;
  const row = Math.floor(i / 3);
  const x = 0.7 + col * 3.05;
  const y = 1.3 + row * 2.0;

  s4.addShape(pres.shapes.RECTANGLE, {
    x, y, w: 2.85, h: 1.8,
    fill: { color: "F8FAFC" },
    line: { color: "E2E8F0", width: 1 },
    shadow: mkShadow(),
  });
  // Top accent
  s4.addShape(pres.shapes.RECTANGLE, { x, y, w: 2.85, h: 0.05, fill: { color: cap.color } });

  s4.addText(cap.title, {
    x: x + 0.2, y: y + 0.2, w: 2.45, h: 0.35,
    fontFace: FONT_TITLE, fontSize: 12, color: C.navy, bold: true, margin: 0,
  });
  s4.addText(cap.desc, {
    x: x + 0.2, y: y + 0.6, w: 2.45, h: 1.0,
    fontFace: FONT_BODY, fontSize: 10, color: "64748B", lineSpacingMultiple: 1.35, margin: 0,
  });
});

// ═══════════════════════════════════════════════════════════
// SLIDE 5: ABSA Relevance
// ═══════════════════════════════════════════════════════════
let s5 = pres.addSlide();
s5.background = { color: C.navy };

s5.addText("Why This Matters for ABSA", {
  x: 0.7, y: 0.4, w: 8, h: 0.7,
  fontFace: FONT_TITLE, fontSize: 32, color: C.white, bold: true, margin: 0,
});
s5.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: 1.0, w: 1.5, h: 0.04, fill: { color: C.absaRed } });

const absaReasons = [
  { title: "SARB Compliance", desc: "Automated monitoring of SARB publications, prudential regulations, and the upcoming AI governance framework (July 2026)", icon: "\uD83C\uDFDB" },
  { title: "Fraud Intelligence", desc: "Real-time ingestion of SA banking fraud signals from SABRIC, with R2.7B in annual losses demanding faster detection", icon: "\uD83D\uDD12" },
  { title: "Pan-African View", desc: "ABSA operates across 12 African countries \u2014 the platform correlates risks across Nigeria, Kenya, Ghana, and SA simultaneously", icon: "\uD83C\uDF0D" },
  { title: "Credit Risk Signals", desc: "Early warning on SA unemployment trends, consumer over-indebtedness, and NPL patterns affecting the retail lending book", icon: "\uD83D\uDCC9" },
  { title: "Eskom & Ops Risk", desc: "Unique monitoring of load shedding impact on banking infrastructure \u2014 ATM networks, branch operations, data centres", icon: "\u26A1" },
  { title: "FATF & AML", desc: "Post-grey-list compliance monitoring with next mutual evaluation in mid-2026. Automated tracking of FIC and FATF updates", icon: "\uD83D\uDCDC" },
];

absaReasons.forEach((r, i) => {
  const col = i % 2;
  const row = Math.floor(i / 2);
  const x = 0.7 + col * 4.6;
  const y = 1.35 + row * 1.35;

  s5.addShape(pres.shapes.RECTANGLE, {
    x, y, w: 4.3, h: 1.15,
    fill: { color: C.midNavy },
  });
  s5.addShape(pres.shapes.RECTANGLE, { x, y, w: 0.06, h: 1.15, fill: { color: C.absaRed } });

  s5.addText(r.title, {
    x: x + 0.25, y: y + 0.1, w: 3.8, h: 0.3,
    fontFace: FONT_TITLE, fontSize: 12.5, color: C.white, bold: true, margin: 0,
  });
  s5.addText(r.desc, {
    x: x + 0.25, y: y + 0.4, w: 3.8, h: 0.65,
    fontFace: FONT_BODY, fontSize: 9.5, color: C.offWhite, lineSpacingMultiple: 1.3, margin: 0,
  });
});

// ═══════════════════════════════════════════════════════════
// SLIDE 6: Data Sources
// ═══════════════════════════════════════════════════════════
let s6 = pres.addSlide();
s6.background = { color: C.white };

s6.addText("Signal Sources", {
  x: 0.7, y: 0.4, w: 8, h: 0.7,
  fontFace: FONT_TITLE, fontSize: 32, color: C.navy, bold: true, margin: 0,
});
s6.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: 1.0, w: 1.5, h: 0.04, fill: { color: C.accent } });

s6.addText("34 configured sources feeding continuous intelligence across 8 risk categories", {
  x: 0.7, y: 1.2, w: 8.5, h: 0.4,
  fontFace: FONT_BODY, fontSize: 12, color: "64748B", margin: 0,
});

// Source categories table
const sourceData = [
  [
    { text: "Category", options: { fill: { color: C.navy }, color: C.white, bold: true, fontSize: 10, fontFace: FONT_TITLE } },
    { text: "Sources", options: { fill: { color: C.navy }, color: C.white, bold: true, fontSize: 10, fontFace: FONT_TITLE } },
    { text: "Risk Types", options: { fill: { color: C.navy }, color: C.white, bold: true, fontSize: 10, fontFace: FONT_TITLE } },
  ],
  ["Regulatory Bodies", "SARB, BIS, ECB, FSB, Basel Committee", "Regulatory, Compliance"],
  ["SA-Specific", "ABSA News, SABRIC, FSCA, SARS, National Treasury", "Fraud, Regulatory, Operational"],
  ["Market & Economy", "ZAR/EM Currency, SA Credit Risk, Consumer Debt", "Market, Credit"],
  ["Fraud & Cyber", "SA Banking Fraud, Cyber Threats, POPIA", "Fraud, Cyber"],
  ["Climate & ESG", "SA Just Energy Transition, Climate Risk Finance", "Climate"],
  ["Pan-African", "African Development Bank, African Banking News", "Credit, Regulatory"],
  ["Industry Analysis", "Risk.net, IRM, Allianz Risk Barometer, ORX, WEF", "Operational, Model"],
  ["AML & Compliance", "FATF, SA Anti-Money Laundering, FIC", "Regulatory"],
];

s6.addTable(sourceData, {
  x: 0.7, y: 1.8, w: 8.6,
  colW: [2.0, 3.8, 2.8],
  border: { pt: 0.5, color: "E2E8F0" },
  rowH: [0.35, 0.38, 0.38, 0.38, 0.38, 0.38, 0.38, 0.38, 0.38],
  fontSize: 9.5,
  fontFace: FONT_BODY,
  color: "334155",
  autoPage: false,
});

// ═══════════════════════════════════════════════════════════
// SLIDE 7: Architecture
// ═══════════════════════════════════════════════════════════
let s7 = pres.addSlide();
s7.background = { color: C.navy };

s7.addText("Technical Architecture", {
  x: 0.7, y: 0.4, w: 8, h: 0.7,
  fontFace: FONT_TITLE, fontSize: 32, color: C.white, bold: true, margin: 0,
});
s7.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: 1.0, w: 1.5, h: 0.04, fill: { color: C.accent } });

// Architecture layers
const layers = [
  { label: "DATA LAYER", items: "PostgreSQL  \u2022  Redis  \u2022  Neo4j Graph  \u2022  Qdrant Vector DB", y: 1.4, color: C.teal },
  { label: "AI LAYER", items: "LangGraph Orchestrator  \u2022  4 Specialist Agents  \u2022  OpenAI GPT-4o  \u2022  Impact Assessment", y: 2.2, color: C.purple },
  { label: "PROCESSING LAYER", items: "Celery Workers  \u2022  Scheduled Pipelines  \u2022  RSS/NewsAPI Ingestion  \u2022  Signal Deduplication", y: 3.0, color: C.accent },
  { label: "API LAYER", items: "FastAPI  \u2022  Async SQLAlchemy  \u2022  Redis Caching  \u2022  SSE Streaming  \u2022  Region Filtering", y: 3.8, color: C.green },
  { label: "PRESENTATION", items: "Next.js 15  \u2022  Real-time Dashboard  \u2022  Knowledge Graph  \u2022  Intelligence Briefs  \u2022  Copilot", y: 4.6, color: C.amber },
];

layers.forEach((layer) => {
  s7.addShape(pres.shapes.RECTANGLE, {
    x: 0.7, y: layer.y, w: 8.6, h: 0.65,
    fill: { color: C.midNavy },
  });
  s7.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: layer.y, w: 0.06, h: 0.65, fill: { color: layer.color } });

  s7.addText(layer.label, {
    x: 1.0, y: layer.y + 0.05, w: 2.2, h: 0.28,
    fontFace: FONT_TITLE, fontSize: 10, color: layer.color, bold: true, charSpacing: 1.5, margin: 0,
  });
  s7.addText(layer.items, {
    x: 1.0, y: layer.y + 0.32, w: 8.0, h: 0.28,
    fontFace: FONT_BODY, fontSize: 9.5, color: C.offWhite, margin: 0,
  });
});

// ═══════════════════════════════════════════════════════════
// SLIDE 8: KPIs / Impact
// ═══════════════════════════════════════════════════════════
let s8 = pres.addSlide();
s8.background = { color: C.white };

s8.addText("Platform at a Glance", {
  x: 0.7, y: 0.4, w: 8, h: 0.7,
  fontFace: FONT_TITLE, fontSize: 32, color: C.navy, bold: true, margin: 0,
});
s8.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: 1.0, w: 1.5, h: 0.04, fill: { color: C.accent } });

const kpis = [
  { value: "2,300+", label: "Signals Ingested", sub: "From 34 sources", color: C.accent },
  { value: "1,800+", label: "Risks Identified", sub: "AI-classified & scored", color: C.red },
  { value: "170+", label: "Regions Tracked", sub: "Global coverage", color: C.green },
  { value: "2,700+", label: "Entities Mapped", sub: "In knowledge graph", color: C.purple },
  { value: "8", label: "Risk Categories", sub: "Credit to Cyber", color: C.amber },
  { value: "4", label: "AI Agents", sub: "Specialist analysis", color: C.teal },
];

kpis.forEach((kpi, i) => {
  const col = i % 3;
  const row = Math.floor(i / 3);
  const x = 0.7 + col * 3.05;
  const y = 1.4 + row * 2.0;

  s8.addShape(pres.shapes.RECTANGLE, {
    x, y, w: 2.85, h: 1.7,
    fill: { color: "F8FAFC" },
    line: { color: "E2E8F0", width: 1 },
    shadow: mkShadow(),
  });

  s8.addText(kpi.value, {
    x: x + 0.2, y: y + 0.2, w: 2.45, h: 0.7,
    fontFace: FONT_TITLE, fontSize: 36, color: kpi.color, bold: true, margin: 0,
  });
  s8.addText(kpi.label, {
    x: x + 0.2, y: y + 0.9, w: 2.45, h: 0.3,
    fontFace: FONT_TITLE, fontSize: 13, color: C.navy, bold: true, margin: 0,
  });
  s8.addText(kpi.sub, {
    x: x + 0.2, y: y + 1.2, w: 2.45, h: 0.3,
    fontFace: FONT_BODY, fontSize: 10, color: "94A3B8", margin: 0,
  });
});

// ═══════════════════════════════════════════════════════════
// SLIDE 9: Next Steps
// ═══════════════════════════════════════════════════════════
let s9 = pres.addSlide();
s9.background = { color: C.navy };

s9.addText("Next Steps", {
  x: 0.7, y: 0.4, w: 8, h: 0.7,
  fontFace: FONT_TITLE, fontSize: 32, color: C.white, bold: true, margin: 0,
});
s9.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: 1.0, w: 1.5, h: 0.04, fill: { color: C.accent } });

const nextSteps = [
  { phase: "Phase 1", title: "Pilot Deployment", desc: "Deploy within ABSA risk team with South Africa-focused configuration. Connect to SARB and SABRIC feeds. 4-week pilot.", timeline: "Q2 2026" },
  { phase: "Phase 2", title: "Integration", desc: "Connect to ABSA internal data sources, GRC systems, and existing risk dashboards. SSO and role-based access.", timeline: "Q3 2026" },
  { phase: "Phase 3", title: "Pan-African Rollout", desc: "Extend to all 12 ABSA operating countries. Add country-specific regulatory sources. Multi-team dashboards.", timeline: "Q4 2026" },
  { phase: "Phase 4", title: "Enterprise Scale", desc: "PDF/email briefing distribution. Advanced watchlists. Custom AI agent training on ABSA risk taxonomy.", timeline: "Q1 2027" },
];

nextSteps.forEach((step, i) => {
  const y = 1.4 + i * 1.0;

  s9.addShape(pres.shapes.RECTANGLE, {
    x: 0.7, y, w: 8.6, h: 0.8,
    fill: { color: C.midNavy },
  });

  // Phase number circle
  s9.addShape(pres.shapes.OVAL, {
    x: 1.0, y: y + 0.15, w: 0.5, h: 0.5,
    fill: { color: C.accent, transparency: 20 },
    line: { color: C.accent, width: 1.5 },
  });
  s9.addText(String(i + 1), {
    x: 1.0, y: y + 0.15, w: 0.5, h: 0.5,
    fontFace: FONT_TITLE, fontSize: 14, color: C.accent, align: "center", valign: "middle", margin: 0,
  });

  s9.addText(step.title, {
    x: 1.7, y: y + 0.08, w: 4.5, h: 0.3,
    fontFace: FONT_TITLE, fontSize: 13, color: C.white, bold: true, margin: 0,
  });
  s9.addText(step.desc, {
    x: 1.7, y: y + 0.38, w: 5.5, h: 0.35,
    fontFace: FONT_BODY, fontSize: 9.5, color: C.offWhite, margin: 0,
  });
  s9.addText(step.timeline, {
    x: 7.8, y: y + 0.2, w: 1.3, h: 0.4,
    fontFace: FONT_TITLE, fontSize: 11, color: C.accent, align: "right", bold: true, margin: 0,
  });
});

// ═══════════════════════════════════════════════════════════
// SLIDE 10: Thank You
// ═══════════════════════════════════════════════════════════
let s10 = pres.addSlide();
s10.background = { color: C.darkNavy };

s10.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 0.08, h: 5.625, fill: { color: C.accent } });

s10.addText("Thank You", {
  x: 0.8, y: 1.5, w: 8, h: 1.0,
  fontFace: FONT_TITLE, fontSize: 44, color: C.white, bold: true, margin: 0,
});

s10.addText("Ready to transform risk intelligence at ABSA.", {
  x: 0.8, y: 2.5, w: 6, h: 0.5,
  fontFace: FONT_BODY, fontSize: 18, color: C.accent, italic: true, margin: 0,
});

s10.addShape(pres.shapes.RECTANGLE, { x: 0.8, y: 3.3, w: 3, h: 0.03, fill: { color: C.muted, transparency: 50 } });

s10.addText("Zot Technologies", {
  x: 0.8, y: 3.6, w: 4, h: 0.4,
  fontFace: FONT_TITLE, fontSize: 14, color: C.white, bold: true, margin: 0,
});
s10.addText("contact@zot.tech  |  zot.tech", {
  x: 0.8, y: 4.0, w: 4, h: 0.3,
  fontFace: FONT_BODY, fontSize: 12, color: C.muted, margin: 0,
});

// Decorative elements
s10.addShape(pres.shapes.OVAL, { x: 7.5, y: 0.5, w: 2.5, h: 2.5, fill: { color: C.accent, transparency: 90 } });
s10.addShape(pres.shapes.OVAL, { x: 8.0, y: 1.0, w: 1.8, h: 1.8, fill: { color: C.accent, transparency: 80 } });

// ═══════════════════════════════════════════════════════════
// Generate
// ═══════════════════════════════════════════════════════════
const outputPath = "C:/Vishnu/Claude/ai_risk_intelligence/docs/deck/ARIP-ABSA-Deck.pptx";
pres.writeFile({ fileName: outputPath }).then(() => {
  console.log("Presentation saved to: " + outputPath);
}).catch(err => {
  console.error("Error:", err);
});

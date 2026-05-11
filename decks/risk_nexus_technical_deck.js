// Risk Nexus — End-to-End Technical Architecture deck
// Generates: decks/Risk_Nexus_Technical_Architecture.pptx
// Style: matches risk_nexus_deck.js (Midnight Executive palette).
// Audience: technical reviewers / architects / onboarding engineers.

const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");

const {
  FaSatellite, FaBrain, FaProjectDiagram, FaWaveSquare, FaDatabase, FaBolt,
  FaChartLine, FaSitemap, FaFilter, FaRandom, FaCogs, FaCalculator, FaTable,
  FaShieldAlt, FaCheckCircle, FaExclamationTriangle, FaCode, FaListOl, FaBalanceScale,
  FaStream, FaSlidersH, FaMicrochip, FaBookOpen, FaFlask, FaGlobeAfrica,
  FaArrowRight, FaSearch, FaLayerGroup, FaClock, FaCubes, FaNetworkWired,
} = require("react-icons/fa");

// ─── Palette: Midnight Executive ───────────────────────────────────────
const C = {
  navy: "1E2761",
  deepNavy: "141C3D",
  midNavy: "2A3473",
  ice: "CADCFC",
  white: "FFFFFF",
  accent: "4A90D9",
  accentBright: "5BA3F5",
  accentDark: "2E6FA8",
  gold: "F5B041",
  goldDark: "C8881F",
  red: "E74C3C",
  green: "27AE60",
  amber: "E89B2D",
  muted: "8899BB",
  lightBg: "F0F4FA",
  cardBg: "F7F9FC",
  cardBg2: "EDF2FA",
  cardBorder: "DDE5F0",
  codeBg: "1A1F3A",
  codeText: "B8C5E0",
  darkText: "1A1A2E",
  bodyText: "3A3A5C",
  subtle: "6B7896",
  divider: "C9D2E2",
};

// ─── Icon helpers ──────────────────────────────────────────────────────
function renderIconSvg(IconComponent, color = "#FFFFFF", size = 256) {
  return ReactDOMServer.renderToStaticMarkup(
    React.createElement(IconComponent, { color, size: String(size) })
  );
}
async function iconPng(IconComponent, color, size = 256) {
  const svg = renderIconSvg(IconComponent, `#${color}`, size);
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}

// ─── Shadow factory ────────────────────────────────────────────────────
const cardSh = () => ({ type: "outer", blur: 6, offset: 2, angle: 135, color: "000000", opacity: 0.10 });
const heavySh = () => ({ type: "outer", blur: 10, offset: 4, angle: 135, color: "000000", opacity: 0.15 });

// ─── Slide header (eyebrow + title, no decorative line) ────────────────
function addSlideHeader(slide, eyebrow, title, eyebrowColor = C.accent) {
  slide.addText(eyebrow, {
    x: 0.5, y: 0.32, w: 9, h: 0.3,
    fontSize: 11, fontFace: "Calibri", color: eyebrowColor, bold: true,
    charSpacing: 6, margin: 0,
  });
  slide.addText(title, {
    x: 0.5, y: 0.62, w: 9, h: 0.7,
    fontSize: 28, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
  });
}

// ─── Layer-tag pill (top-right of slides) ──────────────────────────────
function addLayerTag(slide, pres, layerNum, layerLabel, color = C.accent) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 8.0, y: 0.32, w: 1.5, h: 0.32,
    fill: { color: color }, line: { color: color, width: 0 },
    rectRadius: 0.05,
  });
  slide.addText(`LAYER ${layerNum} · ${layerLabel}`, {
    x: 8.0, y: 0.32, w: 1.5, h: 0.32,
    fontSize: 8, fontFace: "Calibri", bold: true, color: C.white,
    align: "center", valign: "middle", charSpacing: 2, margin: 0,
  });
}

// ─── Code block helper (dark bg, Consolas) ─────────────────────────────
function addCodeBlock(slide, pres, x, y, w, h, lines, fontSize = 10) {
  slide.addShape(pres.shapes.RECTANGLE, {
    x, y, w, h,
    fill: { color: C.codeBg }, line: { color: C.midNavy, width: 0.5 },
  });
  slide.addText(
    lines.map((ln, i) => ({
      text: ln,
      options: { color: C.codeText, breakLine: i < lines.length - 1 },
    })),
    {
      x: x + 0.15, y: y + 0.1, w: w - 0.3, h: h - 0.2,
      fontSize, fontFace: "Consolas", margin: 0,
    }
  );
}

async function buildDeck() {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_16x9";
  pres.author = "Risk Nexus";
  pres.title = "Risk Nexus — Technical Architecture";

  const I = {
    satellite: await iconPng(FaSatellite, C.white),
    satelliteAccent: await iconPng(FaSatellite, C.accent),
    brain: await iconPng(FaBrain, C.white),
    brainAccent: await iconPng(FaBrain, C.accent),
    graph: await iconPng(FaProjectDiagram, C.white),
    graphAccent: await iconPng(FaProjectDiagram, C.accent),
    wave: await iconPng(FaWaveSquare, C.white),
    waveAccent: await iconPng(FaWaveSquare, C.accent),
    db: await iconPng(FaDatabase, C.white),
    dbAccent: await iconPng(FaDatabase, C.accent),
    bolt: await iconPng(FaBolt, C.gold),
    chart: await iconPng(FaChartLine, C.white),
    chartAccent: await iconPng(FaChartLine, C.accent),
    sitemap: await iconPng(FaSitemap, C.accent),
    filter: await iconPng(FaFilter, C.accent),
    random: await iconPng(FaRandom, C.accent),
    cogs: await iconPng(FaCogs, C.accent),
    calc: await iconPng(FaCalculator, C.accent),
    table: await iconPng(FaTable, C.accent),
    shield: await iconPng(FaShieldAlt, C.white),
    check: await iconPng(FaCheckCircle, C.green),
    warn: await iconPng(FaExclamationTriangle, C.gold),
    code: await iconPng(FaCode, C.accent),
    listol: await iconPng(FaListOl, C.accent),
    balance: await iconPng(FaBalanceScale, C.accent),
    stream: await iconPng(FaStream, C.accent),
    sliders: await iconPng(FaSlidersH, C.accent),
    micro: await iconPng(FaMicrochip, C.accent),
    book: await iconPng(FaBookOpen, C.accent),
    flask: await iconPng(FaFlask, C.accent),
    globe: await iconPng(FaGlobeAfrica, C.accent),
    arrow: await iconPng(FaArrowRight, C.accent),
    search: await iconPng(FaSearch, C.accent),
    layer: await iconPng(FaLayerGroup, C.accent),
    layerWhite: await iconPng(FaLayerGroup, C.white),
    clock: await iconPng(FaClock, C.accent),
    cubes: await iconPng(FaCubes, C.accent),
    network: await iconPng(FaNetworkWired, C.accent),
    networkWhite: await iconPng(FaNetworkWired, C.white),
    flaskWhite: await iconPng(FaFlask, C.white),
  };

  // ════════════════════════════════════════════════════════════════════
  // 1 — TITLE
  // ════════════════════════════════════════════════════════════════════
  let s = pres.addSlide();
  s.background = { color: C.deepNavy };

  s.addImage({ data: I.network, x: 4.5, y: 0.6, w: 1, h: 1 });

  s.addText("Risk Nexus", {
    x: 0.5, y: 1.85, w: 9, h: 0.85,
    fontSize: 52, fontFace: "Trebuchet MS", bold: true, color: C.white,
    align: "center", margin: 0,
  });
  s.addText("End-to-End Technical Architecture", {
    x: 0.5, y: 2.75, w: 9, h: 0.55,
    fontSize: 22, fontFace: "Calibri", color: C.ice, align: "center", margin: 0,
  });

  s.addShape(pres.shapes.LINE, {
    x: 4, y: 3.5, w: 2, h: 0,
    line: { color: C.accent, width: 2 },
  });

  s.addText("FROM FEED ITEM TO KRI PROJECTION", {
    x: 0.5, y: 3.7, w: 9, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.gold,
    align: "center", charSpacing: 8, margin: 0,
  });

  s.addText("Every link, coefficient, and decision point — traced.", {
    x: 0.5, y: 4.55, w: 9, h: 0.4,
    fontSize: 14, fontFace: "Calibri", color: C.muted,
    align: "center", italic: true, margin: 0,
  });
  s.addText("Technical Documentation · 2026", {
    x: 0.5, y: 5.2, w: 9, h: 0.3,
    fontSize: 10, fontFace: "Calibri", color: C.muted, align: "center", margin: 0,
  });

  // ════════════════════════════════════════════════════════════════════
  // 2 — PIPELINE OVERVIEW (the seven stages)
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "ARCHITECTURE AT A GLANCE", "From feed item to KRI traffic-light");

  // 7-stage horizontal flow
  const stages = [
    { label: "INGEST",    sub: "RSS · NewsAPI · CSV",    icon: I.satellite },
    { label: "ORCHESTRATE", sub: "LangGraph · 4 agents", icon: I.brainAccent },
    { label: "CLUSTER",   sub: "Greedy entity-shared",   icon: I.network },
    { label: "PRISM",     sub: "Macro implications",     icon: I.flask },
    { label: "SHOCK",     sub: "12-step simulator",      icon: I.wave },
    { label: "PROJECT",   sub: "T1→T2→KRI cascade",      icon: I.chart },
    { label: "PERSIST",   sub: "Audit-ready run",        icon: I.db },
  ];
  const stageW = 1.22, gap = 0.13;
  const totalW = stages.length * stageW + (stages.length - 1) * gap;
  const startX = (10 - totalW) / 2;
  stages.forEach((st, i) => {
    const x = startX + i * (stageW + gap), y = 1.6;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: stageW, h: 1.55,
      fill: { color: C.navy }, line: { color: C.navy, width: 0 }, shadow: cardSh(),
    });
    // White-on-navy icon
    s.addImage({
      data: st.icon === I.satellite ? I.satellite
          : st.icon === I.brainAccent ? I.brain
          : st.icon === I.network ? I.networkWhite
          : st.icon === I.flask ? I.flaskWhite
          : st.icon === I.wave ? I.wave
          : st.icon === I.chart ? I.chart
          : I.db,
      x: x + (stageW - 0.5) / 2, y: y + 0.22, w: 0.5, h: 0.5,
    });
    s.addText(st.label, {
      x, y: y + 0.85, w: stageW, h: 0.32,
      fontSize: 11, fontFace: "Trebuchet MS", bold: true, color: C.white,
      align: "center", margin: 0,
    });
    s.addText(st.sub, {
      x: x + 0.05, y: y + 1.18, w: stageW - 0.1, h: 0.32,
      fontSize: 8, fontFace: "Calibri", color: C.ice, align: "center", margin: 0,
    });
    if (i < stages.length - 1) {
      const ax = x + stageW + 0.005;
      s.addShape(pres.shapes.RIGHT_TRIANGLE, {
        x: ax, y: y + 0.65, w: 0.12, h: 0.25,
        fill: { color: C.accent }, line: { color: C.accent, width: 0 }, rotate: 90,
      });
    }
  });

  // Inputs and outputs labels
  s.addText("EXTERNAL FEEDS", {
    x: 0.3, y: 1.32, w: 1.6, h: 0.28,
    fontSize: 9, fontFace: "Calibri", bold: true, color: C.subtle,
    align: "center", charSpacing: 3, margin: 0,
  });
  s.addText("CRO TRAFFIC LIGHT", {
    x: 8.1, y: 1.32, w: 1.6, h: 0.28,
    fontSize: 9, fontFace: "Calibri", bold: true, color: C.gold,
    align: "center", charSpacing: 3, margin: 0,
  });

  // Persistence row below
  s.addText("PERSISTENCE", {
    x: 0.5, y: 3.5, w: 9, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 4, margin: 0,
  });
  const stores = [
    { name: "PostgreSQL",   desc: "RawSignal · RiskItem · Cluster · ShockRun · audit log" },
    { name: "Qdrant",       desc: "Embeddings · semantic dedup · RAG-grounded copilot" },
    { name: "Neo4j",        desc: "Entity-relationship graph · contagion analysis" },
    { name: "Redis + Celery", desc: "Broker · Beat scheduler · pipeline jobs" },
  ];
  stores.forEach((st, i) => {
    const x = 0.5 + i * 2.27, y = 3.85, w = 2.1, h = 1.05;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    s.addText(st.name, {
      x: x + 0.15, y: y + 0.12, w: w - 0.3, h: 0.32,
      fontSize: 12, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
    });
    s.addText(st.desc, {
      x: x + 0.15, y: y + 0.45, w: w - 0.3, h: 0.6,
      fontSize: 9, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  s.addText("Every layer writes its own provenance — final ShockRun reproduces from a frozen snapshot of every coefficient used.", {
    x: 0.5, y: 5.05, w: 9, h: 0.3,
    fontSize: 10, fontFace: "Calibri", color: C.subtle, italic: true, align: "center", margin: 0,
  });

  // ════════════════════════════════════════════════════════════════════
  // 3 — LAYER 1: SOURCE REGISTRY
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 1 · SOURCE REGISTRY", "Three ingestion modes feed one RawSignal table");
  addLayerTag(s, pres, 1, "INGESTION");

  // Three ingestion mode cards
  const modes = [
    { icon: I.satelliteAccent, title: "RSS",
      sub: "9 feeds · 3 publisher families",
      bullets: [
        "BIS — press releases, speeches, working papers",
        "ECB — press releases, supervisory publications",
        "Reuters via Google News — fin reg, banking risk, fraud/cyber, climate",
      ],
      tag: "DataSource DB table preferred (24+ live entries) over hardcoded fallback",
    },
    { icon: I.search, title: "NewsAPI",
      sub: "6 keyword-driven queries",
      bullets: [
        "bank credit risk default",
        "financial fraud · synthetic identity",
        "Each query carries a category_hint for routing prior",
      ],
      tag: "category_hint is a prior — LLM classifier can override",
    },
    { icon: I.book, title: "CSV upload",
      sub: "Manual ingestion via /api/v1/upload",
      bullets: [
        "Internal incident data, third-party reports",
        "Same downstream path; bypasses fetching only",
        "Useful for batch backfill of historical signals",
      ],
      tag: "Identical pipeline downstream from RawSignal onward",
    },
  ];
  modes.forEach((m, i) => {
    const x = 0.4 + i * 3.1, y = 1.55, w = 3.0, h = 3.7;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    // accent top bar
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h: 0.07,
      fill: { color: C.accent }, line: { color: C.accent, width: 0 },
    });
    s.addImage({ data: m.icon, x: x + 0.25, y: y + 0.27, w: 0.55, h: 0.55 });
    s.addText(m.title, {
      x: x + 0.95, y: y + 0.27, w: w - 1.1, h: 0.35,
      fontSize: 17, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
    });
    s.addText(m.sub, {
      x: x + 0.95, y: y + 0.6, w: w - 1.1, h: 0.3,
      fontSize: 10, fontFace: "Calibri", color: C.accent, italic: true, margin: 0,
    });
    s.addText(
      m.bullets.map((b, j) => ({
        text: b,
        options: { bullet: true, color: C.bodyText, breakLine: j < m.bullets.length - 1 },
      })),
      {
        x: x + 0.2, y: y + 1.05, w: w - 0.35, h: 1.85,
        fontSize: 10.5, fontFace: "Calibri", paraSpaceAfter: 6,
      }
    );
    // bottom tag
    s.addShape(pres.shapes.RECTANGLE, {
      x: x + 0.2, y: y + h - 0.65, w: w - 0.4, h: 0.5,
      fill: { color: C.lightBg }, line: { color: C.cardBorder, width: 0.5 },
    });
    s.addText(m.tag, {
      x: x + 0.3, y: y + h - 0.62, w: w - 0.6, h: 0.45,
      fontSize: 9, fontFace: "Calibri", color: C.subtle, italic: true,
      align: "left", valign: "middle", margin: 0,
    });
  });

  s.addText("All three converge on the same downstream pipeline. Difference vanishes after the RawSignal row is inserted.", {
    x: 0.5, y: 5.4, w: 9, h: 0.3,
    fontSize: 10, fontFace: "Calibri", color: C.subtle, align: "center", italic: true, margin: 0,
  });

  // ════════════════════════════════════════════════════════════════════
  // 4 — LAYER 1: FETCH + DEDUP
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 1 · FETCH + DEDUP", "Six-step pipeline, two-layer deduplication");
  addLayerTag(s, pres, 1, "INGESTION");

  // Six numbered steps as vertical mini-cards on the left
  const steps = [
    { n: "1", title: "Parse", body: "feedparser.parse(url) — bozo + no entries → log + skip" },
    { n: "2", title: "Extract", body: "title · content (entry.content[0] → summary → title) · published_at" },
    { n: "3", title: "Age check", body: "Reject older than MAX_SIGNAL_AGE_DAYS" },
    { n: "4", title: "Hash", body: "SHA-256(lower(title) + '|' + lower(content))" },
    { n: "5", title: "Dedup — hash", body: "signal_exists(db, hash) — short-circuit if exact match" },
    { n: "6", title: "Dedup — semantic", body: "Embed → Qdrant cosine ≥ 0.92 → duplicate" },
  ];
  steps.forEach((st, i) => {
    const x = 0.5, y = 1.55 + i * 0.6, w = 4.7, h = 0.52;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.5 }, shadow: cardSh(),
    });
    // step number circle
    s.addShape(pres.shapes.OVAL, {
      x: x + 0.1, y: y + 0.08, w: 0.36, h: 0.36,
      fill: { color: C.navy }, line: { color: C.navy, width: 0 },
    });
    s.addText(st.n, {
      x: x + 0.1, y: y + 0.08, w: 0.36, h: 0.36,
      fontSize: 13, fontFace: "Trebuchet MS", bold: true, color: C.white,
      align: "center", valign: "middle", margin: 0,
    });
    s.addText(st.title, {
      x: x + 0.55, y: y + 0.04, w: 1.4, h: 0.45,
      fontSize: 11, fontFace: "Trebuchet MS", bold: true, color: C.darkText,
      valign: "middle", margin: 0,
    });
    s.addText(st.body, {
      x: x + 1.95, y: y + 0.04, w: w - 2.05, h: 0.45,
      fontSize: 9.5, fontFace: "Calibri", color: C.bodyText,
      valign: "middle", margin: 0,
    });
  });

  // Right column: code snippet for hash + semantic search
  s.addText("DEDUP CODE", {
    x: 5.45, y: 1.55, w: 4.0, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 3, margin: 0,
  });
  addCodeBlock(s, pres, 5.45, 1.85, 4.0, 1.6, [
    "# deduplicator.py",
    "def compute_content_hash(title, content):",
    "    h = (title.lower() + '|' +",
    "         content.lower())",
    "    return hashlib.sha256(",
    "        h.encode()).hexdigest()",
  ], 9.5);

  s.addText("SEMANTIC DEDUP", {
    x: 5.45, y: 3.55, w: 4.0, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 3, margin: 0,
  });
  addCodeBlock(s, pres, 5.45, 3.85, 4.0, 1.4, [
    "# Embed first 500 chars",
    "vec = embed(f'{title}. {content[:500]}')",
    "hits = qdrant.search(",
    "    collection=RISK_SIGNALS,",
    "    query=vec, score_threshold=0.92)",
  ], 9.5);

  s.addText("Failure modes silently skip dedup — never block ingestion. Hash beats embed when titles match exactly.", {
    x: 0.5, y: 5.4, w: 9, h: 0.3,
    fontSize: 10, fontFace: "Calibri", color: C.subtle, align: "center", italic: true, margin: 0,
  });

  // ════════════════════════════════════════════════════════════════════
  // 5 — LAYER 1: SCHEDULING
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 1 · SCHEDULING", "Celery Beat keeps the pipeline running");
  addLayerTag(s, pres, 1, "INGESTION");

  // Cadence table
  const cadenceRows = [
    [
      { text: "TASK", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "left" } },
      { text: "CADENCE", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "BATCH", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "DOWNSTREAM EFFECT", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "left" } },
    ],
    [
      { text: "ingest_all_rss_feeds", options: { color: C.darkText } },
      { text: "every 30 min", options: { color: C.accent, bold: true, align: "center" } },
      { text: "—", options: { color: C.muted, align: "center" } },
      { text: "Auto-triggers process_unprocessed_batch", options: { color: C.bodyText } },
    ],
    [
      { text: "ingest_newsapi", options: { color: C.darkText, fill: { color: C.cardBg } } },
      { text: "every 1 hr", options: { color: C.accent, bold: true, align: "center", fill: { color: C.cardBg } } },
      { text: "—", options: { color: C.muted, align: "center", fill: { color: C.cardBg } } },
      { text: "Auto-triggers process_unprocessed_batch", options: { color: C.bodyText, fill: { color: C.cardBg } } },
    ],
    [
      { text: "process_unprocessed_batch", options: { color: C.darkText } },
      { text: "every 10 min", options: { color: C.accent, bold: true, align: "center" } },
      { text: "10", options: { color: C.gold, bold: true, align: "center" } },
      { text: "Runs the LangGraph orchestrator per signal", options: { color: C.bodyText } },
    ],
    [
      { text: "Daily digest + briefing", options: { color: C.darkText, fill: { color: C.cardBg } } },
      { text: "06:00 UTC", options: { color: C.accent, bold: true, align: "center", fill: { color: C.cardBg } } },
      { text: "—", options: { color: C.muted, align: "center", fill: { color: C.cardBg } } },
      { text: "Cluster → Prism → IntelligenceBrief persist", options: { color: C.bodyText, fill: { color: C.cardBg } } },
    ],
  ];
  s.addTable(cadenceRows, {
    x: 0.5, y: 1.55, w: 9, h: 2.2,
    colW: [2.8, 1.5, 0.9, 3.8],
    fontFace: "Calibri", fontSize: 11,
    border: { type: "solid", pt: 0.5, color: C.cardBorder },
    rowH: 0.42,
  });

  // Two callout cards beneath the table
  const calls = [
    { icon: I.clock, title: "PipelineJob row per run",
      body: "Every Beat tick creates a PipelineJob with status, progress %, status_message — the /risk-processing UI streams live progress to operators." },
    { icon: I.bolt, title: "Self-cascading after ingest",
      body: "process_unprocessed_batch.delay(batch_size=min(total_new, 10)) fires immediately after ingest — no delay between fetch and reasoning." },
  ];
  calls.forEach((c, i) => {
    const x = 0.5 + i * 4.55, y = 4.0, w = 4.4, h = 1.35;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: 0.08, h, fill: { color: C.gold }, line: { color: C.gold, width: 0 },
    });
    s.addImage({ data: c.icon, x: x + 0.25, y: y + 0.32, w: 0.5, h: 0.5 });
    s.addText(c.title, {
      x: x + 0.9, y: y + 0.18, w: w - 1.05, h: 0.4,
      fontSize: 13, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
    });
    s.addText(c.body, {
      x: x + 0.9, y: y + 0.6, w: w - 1.05, h: 0.7,
      fontSize: 10, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // ════════════════════════════════════════════════════════════════════
  // 6 — LAYER 2: ORCHESTRATOR GRAPH
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 2 · LANGGRAPH ORCHESTRATOR", "Seven nodes turn one RawSignal into a RiskItem");
  addLayerTag(s, pres, 2, "REASONING", C.gold);

  // Horizontal node flow with descriptions below
  const nodes = [
    { n: "1", title: "classify_signal",       sub: "Pick agents + urgency + categories" },
    { n: "2", title: "route_to_agents",       sub: "Invoke specialist subgraphs in parallel" },
    { n: "3", title: "aggregate_results",     sub: "Single- or multi-agent fusion + recency" },
    { n: "4", title: "determine_alert",       sub: "Default: alert iff severity ≥ 4" },
    { n: "5", title: "generate_impact",       sub: "'So what' analysis + actions + urgency" },
    { n: "6", title: "generate_domain",       sub: "Multi-dimensional severity per domain" },
    { n: "7", title: "persist_results",       sub: "Postgres + Qdrant embed + Neo4j (Phase 4)" },
  ];
  const nW = 1.21, nGap = 0.13;
  const nTotal = nodes.length * nW + (nodes.length - 1) * nGap;
  const nStart = (10 - nTotal) / 2;
  nodes.forEach((nd, i) => {
    const x = nStart + i * (nW + nGap), y = 1.6;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: nW, h: 1.95,
      fill: { color: C.gold }, line: { color: C.gold, width: 0 }, shadow: cardSh(),
    });
    // step number
    s.addShape(pres.shapes.OVAL, {
      x: x + nW / 2 - 0.18, y: y + 0.12, w: 0.36, h: 0.36,
      fill: { color: C.deepNavy }, line: { color: C.deepNavy, width: 0 },
    });
    s.addText(nd.n, {
      x: x + nW / 2 - 0.18, y: y + 0.12, w: 0.36, h: 0.36,
      fontSize: 13, fontFace: "Trebuchet MS", bold: true, color: C.gold,
      align: "center", valign: "middle", margin: 0,
    });
    s.addText(nd.title, {
      x: x + 0.02, y: y + 0.55, w: nW - 0.04, h: 0.4,
      fontSize: 8, fontFace: "Consolas", bold: true, color: C.deepNavy,
      align: "center", margin: 0,
    });
    s.addText(nd.sub, {
      x: x + 0.05, y: y + 0.98, w: nW - 0.1, h: 0.95,
      fontSize: 8, fontFace: "Calibri", color: C.deepNavy,
      align: "center", margin: 0,
    });
    if (i < nodes.length - 1) {
      s.addShape(pres.shapes.RIGHT_TRIANGLE, {
        x: x + nW + 0.005, y: y + 0.85, w: 0.12, h: 0.25,
        fill: { color: C.navy }, line: { color: C.navy, width: 0 }, rotate: 90,
      });
    }
  });

  // Two callouts: state object + retry policy
  s.addText("ORCHESTRATOR STATE (TypedDict)", {
    x: 0.5, y: 3.85, w: 4.4, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 3, margin: 0,
  });
  addCodeBlock(s, pres, 0.5, 4.15, 4.4, 1.45, [
    "raw_signal_id, signal_title, signal_content",
    "route_decision, agent_results: list",
    "final_risk_item, alert_decision",
    "impact_assessment, recommended_actions",
    "urgency, domain_scores, domain_impacts",
  ], 9.5);

  s.addText("RETRY + ROBUSTNESS", {
    x: 5.1, y: 3.85, w: 4.4, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 3, margin: 0,
  });
  s.addShape(pres.shapes.RECTANGLE, {
    x: 5.1, y: 4.15, w: 4.4, h: 1.45, fill: { color: C.cardBg },
    line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
  });
  s.addText([
    { text: "Celery max_retries=3, exponential backoff (max 300s) + jitter", options: { bullet: true, color: C.bodyText, breakLine: true } },
    { text: "Failed agents logged but never block — orchestrator continues", options: { bullet: true, color: C.bodyText, breakLine: true } },
    { text: "Domain LLM failure → domain_scores={} (risk persists anyway)", options: { bullet: true, color: C.bodyText } },
  ], {
    x: 5.25, y: 4.25, w: 4.15, h: 1.3,
    fontSize: 10, fontFace: "Calibri", paraSpaceAfter: 6,
  });

  // ════════════════════════════════════════════════════════════════════
  // 7 — LAYER 2: 4 SPECIALIST AGENTS
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 2 · SPECIALIST AGENTS", "Four agents share a six-node template");
  addLayerTag(s, pres, 2, "REASONING", C.gold);

  // 4 specialists as cards, top
  const specs = [
    { code: "news_analyst",     desc: "Generic news framing" },
    { code: "regulatory_analyst", desc: "Reg / supervisor lens" },
    { code: "fraud_analyst",    desc: "Threat / control lens" },
    { code: "internal_risk_analyst", desc: "Operational / loss lens" },
  ];
  specs.forEach((sp, i) => {
    const x = 0.5 + i * 2.27, y = 1.55, w = 2.1, h = 1.05;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.gold },
      line: { color: C.goldDark, width: 0.5 }, shadow: cardSh(),
    });
    s.addText(sp.code, {
      x: x + 0.05, y: y + 0.18, w: w - 0.1, h: 0.35,
      fontSize: 10.5, fontFace: "Consolas", bold: true, color: C.deepNavy,
      align: "center", margin: 0,
    });
    s.addText(sp.desc, {
      x: x + 0.1, y: y + 0.55, w: w - 0.2, h: 0.45,
      fontSize: 10, fontFace: "Calibri", color: C.deepNavy,
      align: "center", margin: 0,
    });
  });

  // Sub-graph below — single row of 6 sub-nodes
  s.addText("SHARED 6-NODE TEMPLATE  →  build_specialist_graph(specialist_base.py)", {
    x: 0.5, y: 2.85, w: 9, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 2, margin: 0,
  });

  const subnodes = [
    "classify_risk",
    "extract_entities",
    "analyze_sentiment",
    "score_severity",
    "generate_summary",
    "assemble_output",
  ];
  const snW = 1.42, snGap = 0.12;
  const snStart = (10 - (subnodes.length * snW + (subnodes.length - 1) * snGap)) / 2;
  subnodes.forEach((sn, i) => {
    const x = snStart + i * (snW + snGap), y = 3.2, w = snW, h = 0.55;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.navy }, line: { color: C.navy, width: 0 }, shadow: cardSh(),
    });
    s.addText(sn, {
      x, y, w, h,
      fontSize: 10, fontFace: "Consolas", color: C.white,
      align: "center", valign: "middle", margin: 0,
    });
    if (i < subnodes.length - 1) {
      s.addShape(pres.shapes.RIGHT_TRIANGLE, {
        x: x + snW + 0.005, y: y + 0.18, w: 0.10, h: 0.18,
        fill: { color: C.accent }, line: { color: C.accent, width: 0 }, rotate: 90,
      });
    }
  });

  // AgentResult schema callout + scale callout
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 4.0, w: 5.5, h: 1.55, fill: { color: C.cardBg },
    line: { color: C.cardBorder, width: 0.5 }, shadow: cardSh(),
  });
  s.addText("AgentResult contract", {
    x: 0.7, y: 4.05, w: 5.1, h: 0.3,
    fontSize: 11, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
  });
  s.addText([
    { text: "risk_category — credit · fraud · market · operational · model · regulatory · climate · cyber", options: { bullet: true, color: C.bodyText, breakLine: true } },
    { text: "severity 1-10 · confidence 0-1 · sentiment -1..1 · alert_level info|warning|critical", options: { bullet: true, color: C.bodyText, breakLine: true } },
    { text: "entities (name/type/relevance) · regions · subcategory · tags · reasoning", options: { bullet: true, color: C.bodyText } },
  ], {
    x: 0.7, y: 4.4, w: 5.1, h: 1.15,
    fontSize: 9.5, fontFace: "Calibri", paraSpaceAfter: 4,
  });

  // Right side: math callout
  s.addShape(pres.shapes.RECTANGLE, {
    x: 6.2, y: 4.0, w: 3.3, h: 1.55, fill: { color: C.deepNavy },
    line: { color: C.deepNavy, width: 0 }, shadow: cardSh(),
  });
  s.addText("LLM CALLS PER SIGNAL", {
    x: 6.2, y: 4.1, w: 3.3, h: 0.3,
    fontSize: 9, fontFace: "Calibri", bold: true, color: C.gold,
    align: "center", charSpacing: 3, margin: 0,
  });
  s.addText("≈ 28", {
    x: 6.2, y: 4.4, w: 3.3, h: 0.7,
    fontSize: 42, fontFace: "Trebuchet MS", bold: true, color: C.white,
    align: "center", margin: 0,
  });
  s.addText("7 orch nodes + 4 agents × ~6 sub-nodes", {
    x: 6.2, y: 5.15, w: 3.3, h: 0.35,
    fontSize: 10, fontFace: "Calibri", color: C.ice,
    align: "center", margin: 0,
  });

  // Alert level mapping — placed just below sub-nodes, above the AgentResult cards
  s.addText("alert_level from severity:  ≥ 7 → critical  ·  ≥ 4 → warning  ·  else info", {
    x: 0.5, y: 3.80, w: 9, h: 0.18,
    fontSize: 9.5, fontFace: "Consolas", color: C.accent, align: "center", margin: 0,
  });

  // ════════════════════════════════════════════════════════════════════
  // 8 — LAYER 2: AGGREGATION + RECENCY
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 2 · AGGREGATION + RECENCY", "Multi-agent fusion plus a hard time-decay rule");
  addLayerTag(s, pres, 2, "REASONING", C.gold);

  // Two columns: single-agent path vs multi-agent path
  const paths = [
    { title: "Single-agent path",
      bullets: [
        "Copy agent fields verbatim into final_risk_item",
        "No LLM aggregation cost",
        "Apply recency modifier",
        "Severity clamped to [1, 10]",
      ],
      color: C.accent,
    },
    { title: "Multi-agent path",
      bullets: [
        "JSON-encode all AgentResults → AGGREGATE_RESULTS_PROMPT",
        "Merge entities by lower-cased name (keep highest relevance)",
        "Union all tags · agent_used = ','-joined names",
        "Final severity = LLM agg, fall back to max(agent severities)",
      ],
      color: C.gold,
    },
  ];
  paths.forEach((p, i) => {
    const x = 0.5 + i * 4.55, y = 1.55, w = 4.4, h = 1.95;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: 0.08, h, fill: { color: p.color }, line: { color: p.color, width: 0 },
    });
    s.addText(p.title, {
      x: x + 0.25, y: y + 0.15, w: w - 0.4, h: 0.4,
      fontSize: 14, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
    });
    s.addText(
      p.bullets.map((b, j) => ({
        text: b,
        options: { bullet: true, color: C.bodyText, breakLine: j < p.bullets.length - 1 },
      })),
      {
        x: x + 0.25, y: y + 0.55, w: w - 0.4, h: h - 0.65,
        fontSize: 10.5, fontFace: "Calibri", paraSpaceAfter: 4,
      }
    );
  });

  // Recency modifier table
  s.addText("RECENCY MODIFIER  (orchestrator.py:24-47)", {
    x: 0.5, y: 3.7, w: 9, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 3, margin: 0,
  });

  const recencyRows = [
    [
      { text: "AGE", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "MODIFIER", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "INTENT", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "left" } },
    ],
    [
      { text: "≤ 2 days", options: { color: C.green, bold: true, align: "center" } },
      { text: "+1", options: { color: C.green, bold: true, align: "center" } },
      { text: "Breaking-news boost — fresh signals matter more", options: { color: C.bodyText } },
    ],
    [
      { text: "2 – 30 days", options: { color: C.darkText, align: "center", fill: { color: C.cardBg } } },
      { text: "0", options: { color: C.darkText, bold: true, align: "center", fill: { color: C.cardBg } } },
      { text: "Steady-state window — no adjustment", options: { color: C.bodyText, fill: { color: C.cardBg } } },
    ],
    [
      { text: "30 – 60 days", options: { color: C.amber, bold: true, align: "center" } },
      { text: "−1", options: { color: C.amber, bold: true, align: "center" } },
      { text: "Aging — story has likely already played out", options: { color: C.bodyText } },
    ],
    [
      { text: "> 60 days", options: { color: C.red, bold: true, align: "center", fill: { color: C.cardBg } } },
      { text: "−2", options: { color: C.red, bold: true, align: "center", fill: { color: C.cardBg } } },
      { text: "Stale — only persists if severity is genuinely high", options: { color: C.bodyText, fill: { color: C.cardBg } } },
    ],
  ];
  s.addTable(recencyRows, {
    x: 0.5, y: 4.0, w: 9, h: 1.45,
    colW: [1.5, 1.2, 6.3],
    fontFace: "Calibri", fontSize: 11,
    border: { type: "solid", pt: 0.5, color: C.cardBorder },
    rowH: 0.32,
  });

  // ════════════════════════════════════════════════════════════════════
  // 9 — LAYER 2: DOMAIN ANALYSIS
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 2 · DOMAIN ANALYSIS", "One signal, multiple domain-specific severity scores");
  addLayerTag(s, pres, 2, "REASONING", C.gold);

  // Left: explanation
  s.addText("THE MULTI-DIMENSIONAL STEP", {
    x: 0.5, y: 1.55, w: 4.5, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 3, margin: 0,
  });
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.85, w: 4.5, h: 2.95, fill: { color: C.cardBg },
    line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
  });
  s.addText([
    { text: "Loads all active Domain rows", options: { bullet: true, color: C.bodyText, breakLine: true, bold: true } },
    { text: "Builds a context like Retail Banking, Insurance, Asset Management with their variables", options: { bullet: true, color: C.bodyText, breakLine: true } },
    { text: "LLM returns:", options: { bullet: true, color: C.bodyText, breakLine: true, bold: true } },
    { text: "  domain_scores: {slug → severity 1-10}", options: { color: C.accent, breakLine: true } },
    { text: "  domain_impacts: {slug → [{variable, direction, magnitude, reasoning}]}", options: { color: C.accent, breakLine: true } },
    { text: "Stored on RiskItem.domain_scores_json + domain_impacts_json", options: { bullet: true, color: C.bodyText } },
  ], {
    x: 0.7, y: 1.95, w: 4.2, h: 2.75,
    fontSize: 11, fontFace: "Calibri", paraSpaceAfter: 6,
  });

  // Right: feedback loop diagram
  s.addText("KRI BASELINE FEEDBACK LOOP", {
    x: 5.2, y: 1.55, w: 4.3, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 3, margin: 0,
  });

  // Vertical flow on the right
  const loop = [
    { label: "process_unprocessed_batch finishes", color: C.accent },
    { label: "kri_service.compute_kri_values(db, days=30)", color: C.gold },
    { label: "Aggregate domain_impacts_json across recent risks", color: C.accent },
    { label: "Update KRIThreshold.current_value per domain × variable", color: C.green },
    { label: "Risk Appetite page reflects fresh signal pressure", color: C.darkText },
  ];
  loop.forEach((step, i) => {
    const x = 5.2, y = 1.85 + i * 0.6, w = 4.3, h = 0.5;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: step.color, width: 0.75 }, shadow: cardSh(),
    });
    s.addShape(pres.shapes.OVAL, {
      x: x + 0.1, y: y + 0.13, w: 0.24, h: 0.24,
      fill: { color: step.color }, line: { color: step.color, width: 0 },
    });
    s.addText(`${i + 1}`, {
      x: x + 0.1, y: y + 0.13, w: 0.24, h: 0.24,
      fontSize: 9, fontFace: "Trebuchet MS", bold: true, color: C.white,
      align: "center", valign: "middle", margin: 0,
    });
    s.addText(step.label, {
      x: x + 0.45, y: y, w: w - 0.55, h: 0.5,
      fontSize: 9.5, fontFace: i === 1 ? "Consolas" : "Calibri",
      color: C.darkText, valign: "middle", margin: 0,
    });
    if (i < loop.length - 1) {
      s.addShape(pres.shapes.RIGHT_TRIANGLE, {
        x: x + 0.18, y: y + 0.5, w: 0.12, h: 0.10,
        fill: { color: step.color }, line: { color: step.color, width: 0 }, rotate: 180,
      });
    }
  });

  s.addText("Domains are dynamic — adding a new domain row recalculates retrospectively on the next batch.", {
    x: 0.5, y: 5.0, w: 9, h: 0.3,
    fontSize: 10, fontFace: "Calibri", color: C.subtle, italic: true, align: "center", margin: 0,
  });

  // ════════════════════════════════════════════════════════════════════
  // 10 — LAYER 3: CLUSTERING THRESHOLDS + ALGORITHM
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 3 · THREAT CLUSTERING", "Adaptive thresholds + greedy seed-and-grow");
  addLayerTag(s, pres, 3, "CORRELATION", C.green);

  // Left column: adaptive thresholds table
  s.addText("ADAPTIVE LOOSENESS  (scales inverse to dataset size)", {
    x: 0.5, y: 1.55, w: 4.6, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 3, margin: 0,
  });

  const threshRows = [
    [
      { text: "RISK COUNT", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "STRICT", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "+CAT", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "MIN SIZE", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
    ],
    [
      { text: "≥ 50", options: { color: C.darkText, bold: true, align: "center" } },
      { text: "3", options: { color: C.darkText, align: "center" } },
      { text: "2", options: { color: C.darkText, align: "center" } },
      { text: "2", options: { color: C.darkText, align: "center" } },
    ],
    [
      { text: "10 – 49", options: { color: C.darkText, bold: true, align: "center", fill: { color: C.cardBg } } },
      { text: "2", options: { color: C.darkText, align: "center", fill: { color: C.cardBg } } },
      { text: "1", options: { color: C.darkText, align: "center", fill: { color: C.cardBg } } },
      { text: "2", options: { color: C.darkText, align: "center", fill: { color: C.cardBg } } },
    ],
    [
      { text: "< 10", options: { color: C.darkText, bold: true, align: "center" } },
      { text: "1", options: { color: C.darkText, align: "center" } },
      { text: "0", options: { color: C.darkText, align: "center" } },
      { text: "1", options: { color: C.darkText, align: "center" } },
    ],
  ];
  s.addTable(threshRows, {
    x: 0.5, y: 1.85, w: 4.6, h: 1.4,
    colW: [1.5, 1.0, 1.0, 1.1],
    fontFace: "Calibri", fontSize: 11,
    border: { type: "solid", pt: 0.5, color: C.cardBorder },
    rowH: 0.32,
  });
  s.addText("Singletons survive only when count < 10 — a thin dataset keeps every story.", {
    x: 0.5, y: 3.3, w: 4.6, h: 0.3,
    fontSize: 9, fontFace: "Calibri", color: C.subtle, italic: true, margin: 0,
  });

  // Right column: algorithm pseudocode
  s.addText("ALGORITHM  (briefing_service.py:198-349)", {
    x: 5.3, y: 1.55, w: 4.2, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 3, margin: 0,
  });
  addCodeBlock(s, pres, 5.3, 1.85, 4.2, 3.5, [
    "1. Build entity index per risk (lowercase set)",
    "",
    "2. Walk risks; if unassigned → seed cluster",
    "",
    "3. For every other unassigned risk:",
    "     shared = my_entities ∩ other_entities",
    "     admit if",
    "       shared ≥ STRICT  OR",
    "       shared ≥ +CAT  AND  same_category",
    "",
    "4. Expand:  my_entities ∪= other_entities",
    "    (transitive — chains can join)",
    "",
    "5. Drop clusters below MIN_SIZE",
    "",
    "→ sort by (max_severity, risk_count) ↓",
    "→ return top 15",
  ], 9.5);

  // ════════════════════════════════════════════════════════════════════
  // 11 — LAYER 3: CLUSTER METADATA + SEVERITY TREND
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 3 · CLUSTER METADATA", "Severity trend, regional priority, dossier handoff");
  addLayerTag(s, pres, 3, "CORRELATION", C.green);

  // 3 metadata categories as cards
  const meta = [
    {
      title: "Severity stats",
      bullets: [
        "max_severity, avg_severity (1 dp)",
        "primary_category = mode of constituents",
        "title = title of highest-severity risk (≤ 80 chars)",
      ],
    },
    {
      title: "Severity trend  (≥ 3 risks)",
      bullets: [
        "Split risks at midpoint timestamp",
        "Compare early_avg vs late_avg",
        "Δ > 0.5 → escalating",
        "Δ < −0.5 → de-escalating",
        "else → stable",
      ],
    },
    {
      title: "Region selection",
      bullets: [
        "Top-3 with South Africa priority",
        "Without bias, alphabetical sort can drop SA when cluster spans Africa, EU, Global",
        "all_regions kept for Prism eligibility check",
      ],
    },
  ];
  meta.forEach((m, i) => {
    const x = 0.4 + i * 3.1, y = 1.55, w = 3.0, h = 3.05;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: 0.08, h, fill: { color: C.green }, line: { color: C.green, width: 0 },
    });
    s.addText(m.title, {
      x: x + 0.25, y: y + 0.18, w: w - 0.4, h: 0.4,
      fontSize: 14, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
    });
    s.addText(
      m.bullets.map((b, j) => ({
        text: b,
        options: { bullet: true, color: C.bodyText, breakLine: j < m.bullets.length - 1 },
      })),
      {
        x: x + 0.25, y: y + 0.65, w: w - 0.4, h: h - 0.75,
        fontSize: 10.5, fontFace: "Calibri", paraSpaceAfter: 5,
      }
    );
  });

  // Bottom: persistence callout
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 4.85, w: 9, h: 0.6,
    fill: { color: C.deepNavy }, line: { color: C.deepNavy, width: 0 }, shadow: cardSh(),
  });
  s.addText("Persisted in IntelligenceBrief.clusters_json. Rendered on Risk Briefing. Top 15 only — sorted (max_severity, risk_count) ↓.", {
    x: 0.7, y: 4.9, w: 8.6, h: 0.5,
    fontSize: 11, fontFace: "Calibri", color: C.ice, valign: "middle", margin: 0,
  });

  // ════════════════════════════════════════════════════════════════════
  // 12 — LAYER 4: PRISM ELIGIBILITY + HYBRID GENERATION
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 4 · PRISM IMPLICATIONS", "Eligibility filter, then rules → LLM fallback");
  addLayerTag(s, pres, 4, "MACRO LENS", C.gold);

  // Top: eligibility callout
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.55, w: 9, h: 0.55,
    fill: { color: C.lightBg }, line: { color: C.accent, width: 0.75 },
  });
  s.addImage({ data: I.globe, x: 0.65, y: 1.65, w: 0.35, h: 0.35 });
  s.addText("Eligibility:  cluster_is_sa_relevant(cluster) — true iff 'South Africa' ∈ cluster.all_regions ∪ regions", {
    x: 1.1, y: 1.6, w: 8.3, h: 0.45,
    fontSize: 11, fontFace: "Consolas", color: C.darkText, valign: "middle", margin: 0,
  });

  // Two paths: rules (deterministic) vs LLM (fallback)
  const paths2 = [
    {
      title: "Rule path  (deterministic)",
      sub: "cluster_macro_rules.yaml",
      icon: I.balance,
      bullets: [
        "Categories with high prior confidence: climate, cyber",
        "Hard-coded 4-driver dict per category",
        "{direction: up|down|neutral, magnitude: weak|moderate|strong, rationale}",
        "Audit-friendly — every coefficient cited",
      ],
      color: C.green,
    },
    {
      title: "LLM path  (fallback)",
      sub: "implications.py:154-187",
      icon: I.brainAccent,
      bullets: [
        "Categories that fall through: credit, fraud, market, operational, model, regulatory",
        "Prompt feeds: title, category, severity, top-8 entities, regions, ≤ 10 constituent titles",
        "Strict JSON schema; coercion guardrails on bad output",
        "Failure → _neutral_stub (4 neutral entries — panel still renders)",
      ],
      color: C.gold,
    },
  ];
  paths2.forEach((p, i) => {
    const x = 0.5 + i * 4.55, y = 2.3, w = 4.4, h = 3.05;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h: 0.08, fill: { color: p.color }, line: { color: p.color, width: 0 },
    });
    s.addImage({ data: p.icon, x: x + 0.25, y: y + 0.27, w: 0.5, h: 0.5 });
    s.addText(p.title, {
      x: x + 0.9, y: y + 0.22, w: w - 1.05, h: 0.35,
      fontSize: 14, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
    });
    s.addText(p.sub, {
      x: x + 0.9, y: y + 0.55, w: w - 1.05, h: 0.25,
      fontSize: 9.5, fontFace: "Consolas", color: C.subtle, margin: 0,
    });
    s.addText(
      p.bullets.map((b, j) => ({
        text: b,
        options: { bullet: true, color: C.bodyText, breakLine: j < p.bullets.length - 1 },
      })),
      {
        x: x + 0.25, y: y + 0.95, w: w - 0.4, h: 2.0,
        fontSize: 10.5, fontFace: "Calibri", paraSpaceAfter: 6,
      }
    );
  });

  // ════════════════════════════════════════════════════════════════════
  // 13 — LAYER 4: MAGNITUDE → PERCENT + HAND-OFF
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 4 · QUALITATIVE → NUMERIC", "Magnitude tags become slider defaults");
  addLayerTag(s, pres, 4, "MACRO LENS", C.gold);

  // Magnitude prefill table
  s.addText("MAGNITUDE_DEFAULT_PCT  (PrismPanel.tsx:51-63)", {
    x: 0.5, y: 1.55, w: 9, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 3, margin: 0,
  });

  const magRows = [
    [
      { text: "DRIVER", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "left" } },
      { text: "WEAK", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "MODERATE", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "STRONG", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "CALIBRATION RATIONALE", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "left" } },
    ],
    [
      { text: "brent_crude", options: { color: C.darkText, fontFace: "Consolas" } },
      { text: "5%", options: { color: C.darkText, align: "center" } },
      { text: "15%", options: { color: C.darkText, align: "center" } },
      { text: "30%", options: { color: C.gold, bold: true, align: "center" } },
      { text: "1-σ-ish annual move; OPEC events spike higher", options: { color: C.bodyText, fontSize: 10 } },
    ],
    [
      { text: "gpr_index", options: { color: C.darkText, fontFace: "Consolas", fill: { color: C.cardBg } } },
      { text: "10%", options: { color: C.darkText, align: "center", fill: { color: C.cardBg } } },
      { text: "25%", options: { color: C.darkText, align: "center", fill: { color: C.cardBg } } },
      { text: "50%", options: { color: C.gold, bold: true, align: "center", fill: { color: C.cardBg } } },
      { text: "Highly volatile by construction", options: { color: C.bodyText, fontSize: 10, fill: { color: C.cardBg } } },
    ],
    [
      { text: "usd_zar", options: { color: C.darkText, fontFace: "Consolas" } },
      { text: "3%", options: { color: C.darkText, align: "center" } },
      { text: "8%", options: { color: C.darkText, align: "center" } },
      { text: "15%", options: { color: C.gold, bold: true, align: "center" } },
      { text: "USD/ZAR rarely > 15% annual; 2015 'Nene-gate' was the exception", options: { color: C.bodyText, fontSize: 10 } },
    ],
    [
      { text: "global_reins_index", options: { color: C.darkText, fontFace: "Consolas", fill: { color: C.cardBg } } },
      { text: "5%", options: { color: C.darkText, align: "center", fill: { color: C.cardBg } } },
      { text: "12%", options: { color: C.darkText, align: "center", fill: { color: C.cardBg } } },
      { text: "25%", options: { color: C.gold, bold: true, align: "center", fill: { color: C.cardBg } } },
      { text: "Hard market cycles 25-30%; soft years near zero", options: { color: C.bodyText, fontSize: 10, fill: { color: C.cardBg } } },
    ],
  ];
  s.addTable(magRows, {
    x: 0.5, y: 1.85, w: 9, h: 1.65,
    colW: [1.8, 0.9, 1.1, 1.0, 4.2],
    fontFace: "Calibri", fontSize: 11,
    border: { type: "solid", pt: 0.5, color: C.cardBorder },
    rowH: 0.33,
  });

  // Hand-off mechanics
  s.addText("HAND-OFF MECHANICS  (Prism Panel → Macro Shock page)", {
    x: 0.5, y: 3.7, w: 9, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 3, margin: 0,
  });
  addCodeBlock(s, pres, 0.5, 4.0, 9, 1.45, [
    "// PrismPanel.tsx",
    "sessionStorage.setItem('prism-prefill', JSON.stringify({",
    "  shocks, horizon_months: 12,",
    "  source: { type: 'threat_cluster', title, snapshot: clusterSnapshot }",
    "}));",
    "router.push('/scenarios/macro?prefill=prism');",
  ], 10);

  s.addText("Both source_type and source_snapshot_json land on ShockRun — every simulation keeps its provenance permanently.", {
    x: 0.5, y: 5.55, w: 9, h: 0.3,
    fontSize: 9.5, fontFace: "Calibri", color: C.subtle, italic: true, align: "center", margin: 0,
  });

  // ════════════════════════════════════════════════════════════════════
  // 14 — LAYER 5: SIMULATOR DATA FOUNDATION (7 TABLES)
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 5 · SIMULATOR FOUNDATION", "Seven tables — separated by purpose, joined by provenance");
  addLayerTag(s, pres, 5, "SIMULATOR", C.accent);

  const tables = [
    { name: "macro_variables",          desc: "Variable taxonomy", cols: "code, tier (1|2), unit, cadence, source_adapter, is_user_shockable" },
    { name: "macro_series_points",      desc: "Real history", cols: "variable_id, observed_at, value · UNIQUE(variable_id, observed_at)" },
    { name: "macro_links",              desc: "Driver → target macro edges", cols: "elasticity_curated, elasticity_fitted, fit_r2, fit_sample_n, blend_weight_curated, lag_months" },
    { name: "macro_micro_links",        desc: "Macro → Insurance micro edges", cols: "Same shape + business_line" },
    { name: "micro_variable_baselines", desc: "Current real value per micro", cols: "value, unit, as_of_date, source_type, source_doc, source_url, source_page" },
    { name: "shock_scenarios",          desc: "Reusable templates", cols: "name, shocks_json, horizon_months, is_template" },
    { name: "shock_runs",               desc: "Persisted run results", cols: "macro_results, micro_results, summary, narrative, elasticity_snapshot, source_snapshot" },
  ];
  tables.forEach((t, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 0.5 + col * 4.55, y = 1.55 + row * 0.78, w = 4.4, h = 0.7;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.5 }, shadow: cardSh(),
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: 0.08, h, fill: { color: C.accent }, line: { color: C.accent, width: 0 },
    });
    s.addText(t.name, {
      x: x + 0.2, y: y + 0.06, w: w - 0.3, h: 0.28,
      fontSize: 11, fontFace: "Consolas", bold: true, color: C.navy, margin: 0,
    });
    s.addText(t.desc, {
      x: x + 0.2, y: y + 0.06, w: w - 0.3, h: 0.28,
      fontSize: 9, fontFace: "Calibri", color: C.subtle, italic: true, align: "right", margin: 0,
    });
    s.addText(t.cols, {
      x: x + 0.2, y: y + 0.32, w: w - 0.3, h: 0.36,
      fontSize: 9, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // Final row: 7th table spans wide if odd count - already covered above (7th sits alone)
  // Bottom callout
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 4.7, w: 9, h: 0.65,
    fill: { color: C.deepNavy }, line: { color: C.deepNavy, width: 0 }, shadow: cardSh(),
  });
  s.addImage({ data: I.warn, x: 0.7, y: 4.83, w: 0.4, h: 0.4 });
  s.addText("KRIThreshold (existing KRI subsystem table) is reused — the simulator never creates its own threshold table.", {
    x: 1.2, y: 4.7, w: 8.2, h: 0.65,
    fontSize: 11, fontFace: "Calibri", color: C.ice, valign: "middle", margin: 0,
  });

  // ════════════════════════════════════════════════════════════════════
  // 15 — LAYER 5: 12-STEP PIPELINE
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 5 · 12-STEP PIPELINE", "DAG → cascade → composites → bands → narrative → audit");
  addLayerTag(s, pres, 5, "SIMULATOR", C.accent);

  // 12 mini-cards in a 4x3 grid
  const pipe = [
    { n: "1",  title: "Build DAG",        body: "NetworkX DiGraph; topo sort; insertion-order on cycle" },
    { n: "2",  title: "Pick periods",     body: "[0, 3, 6, 12] capped at horizon (3-36); always include 0" },
    { n: "3",  title: "Init grids",       body: "macro_delta + macro_var per (id, period) = 0" },
    { n: "4",  title: "User shocks",      body: "Tier-1 with decay 0.95^(t/3) per quarter" },
    { n: "5",  title: "Macro→macro cascade", body: "topo order · effective β · damping 0.9/qtr · variance accumulator" },
    { n: "6",  title: "Macro→micro cascade", body: "Same math; micros are leaves, no topo needed" },
    { n: "7",  title: "Composite KRIs",   body: "Algebra over constituents (motor, property, life)" },
    { n: "8",  title: "Project values",   body: "v = baseline · (1 + Δ%/100) + ±σ confidence band" },
    { n: "9",  title: "KRI status",       body: "Green / amber / red per direction (higher_is_worse | better)" },
    { n: "10", title: "Headline summary", body: "At horizon t · CRO KPIs · per-category green/amber/red counts" },
    { n: "11", title: "LLM narrative",    body: "GPT-4o → {headline, drivers, watch, caveats}; fail safe" },
    { n: "12", title: "Persist + ledger", body: "ShockRun + elasticity_snapshot_json (every coefficient)" },
  ];
  const pCols = 4, pRows = 3, pW = 2.18, pH = 1.20, pGapX = 0.13, pGapY = 0.13;
  const pStartX = (10 - (pCols * pW + (pCols - 1) * pGapX)) / 2;
  pipe.forEach((p, i) => {
    const col = i % pCols, row = Math.floor(i / pCols);
    const x = pStartX + col * (pW + pGapX);
    const y = 1.55 + row * (pH + pGapY);
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: pW, h: pH, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.5 }, shadow: cardSh(),
    });
    s.addShape(pres.shapes.OVAL, {
      x: x + 0.12, y: y + 0.12, w: 0.32, h: 0.32,
      fill: { color: C.accent }, line: { color: C.accent, width: 0 },
    });
    s.addText(p.n, {
      x: x + 0.12, y: y + 0.12, w: 0.32, h: 0.32,
      fontSize: 11, fontFace: "Trebuchet MS", bold: true, color: C.white,
      align: "center", valign: "middle", margin: 0,
    });
    s.addText(p.title, {
      x: x + 0.5, y: y + 0.1, w: pW - 0.6, h: 0.32,
      fontSize: 11, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
    });
    s.addText(p.body, {
      x: x + 0.18, y: y + 0.45, w: pW - 0.3, h: pH - 0.5,
      fontSize: 9, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // Bottom: math callout
  s.addText("Variance:  Var(driver · β) ≈ driver² · Var(β) + β² · Var(driver)   ·   SE(β) ≈ |β| · √((1−R²)/(R²·(n−2)))", {
    x: 0.5, y: 5.4, w: 9, h: 0.3,
    fontSize: 10, fontFace: "Consolas", color: C.gold, align: "center", margin: 0,
  });

  // ════════════════════════════════════════════════════════════════════
  // 16 — LAYER 5: COMPOSITE KRI RULES
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 5 · COMPOSITE KRIs", "Three CRO headline ratios — algebra over the cascade");
  addLayerTag(s, pres, 5, "SIMULATOR", C.accent);

  const composites = [
    {
      name: "motor_combined_ratio",
      pretty: "Motor Combined Ratio",
      base: "96.5%",
      bandsLabel: "≤ 95 green · ≤ 100 amber · higher_is_worse",
      formula: [
        "0.40 · δ(motor_claims_severity)",
        "0.25 · δ(motor_claims_frequency)",
        "0.10 · δ(vehicle_theft_loss_ratio)",
        "0.25 · δ(operating_expense_ratio)",
      ],
    },
    {
      name: "property_combined_ratio",
      pretty: "Property Combined Ratio",
      base: "92.0%",
      bandsLabel: "≤ 95 green · ≤ 100 amber · higher_is_worse",
      formula: [
        "0.45 · δ(property_repair_cost_index)",
        "0.30 · δ(reinsurance_cost_passthrough)",
        "0.25 · δ(operating_expense_ratio)",
      ],
    },
    {
      name: "life_solvency_capital_ratio",
      pretty: "Life Solvency Capital Ratio",
      base: "165.0%",
      bandsLabel: "≥ 170 green · ≥ 140 amber · higher_is_better",
      formula: [
        "0.55 · δ(life_asset_value)",
        "−0.55 · δ(life_liability_value)",
        "0.10 · δ(investment_portfolio_yield)",
      ],
    },
  ];
  composites.forEach((c, i) => {
    const x = 0.4 + i * 3.1, y = 1.55, w = 3.0, h = 3.55;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h: 0.5, fill: { color: C.navy }, line: { color: C.navy, width: 0 },
    });
    s.addText(c.pretty, {
      x: x + 0.15, y: y + 0.1, w: w - 0.3, h: 0.32,
      fontSize: 12, fontFace: "Trebuchet MS", bold: true, color: C.white, margin: 0,
    });
    s.addText(`baseline ${c.base}`, {
      x: x + 0.15, y: y + 0.55, w: w - 0.3, h: 0.3,
      fontSize: 11, fontFace: "Calibri", bold: true, color: C.gold, margin: 0,
    });
    // formula box
    s.addShape(pres.shapes.RECTANGLE, {
      x: x + 0.15, y: y + 0.95, w: w - 0.3, h: 1.85,
      fill: { color: C.codeBg }, line: { color: C.midNavy, width: 0.5 },
    });
    s.addText(
      c.formula.map((f, j) => ({
        text: f,
        options: { color: C.codeText, breakLine: j < c.formula.length - 1 },
      })),
      {
        x: x + 0.25, y: y + 1.0, w: w - 0.5, h: 1.75,
        fontSize: 10, fontFace: "Consolas", margin: 0,
      }
    );
    s.addText(c.bandsLabel, {
      x: x + 0.15, y: y + 2.95, w: w - 0.3, h: 0.5,
      fontSize: 9, fontFace: "Calibri", color: C.bodyText, italic: true, margin: 0,
    });
  });

  s.addText("Composites are NOT cascade nodes. Sankey synthesises constituent → composite edges separately (macro.py:701-719).", {
    x: 0.5, y: 5.25, w: 9, h: 0.3,
    fontSize: 10, fontFace: "Calibri", color: C.subtle, italic: true, align: "center", margin: 0,
  });

  // ════════════════════════════════════════════════════════════════════
  // 17 — LAYER 6: VARIABLE TAXONOMY (T1 / T2)
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 6 · VARIABLE TAXONOMY", "Tier 1 shockable · Tier 2 derived");
  addLayerTag(s, pres, 6, "TOPOLOGY", C.green);

  // Two tables side by side
  s.addText("TIER 1  ·  exogenous, user-shockable", {
    x: 0.5, y: 1.55, w: 4.4, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.gold,
    charSpacing: 3, margin: 0,
  });

  const t1Rows = [
    [
      { text: "CODE", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "left" } },
      { text: "UNIT", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "SOURCE", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "left" } },
    ],
    [
      { text: "brent_crude", options: { color: C.darkText, fontFace: "Consolas" } },
      { text: "USD/bbl", options: { color: C.bodyText, align: "center" } },
      { text: "yahoo:BZ=F", options: { color: C.subtle, fontFace: "Consolas", fontSize: 10 } },
    ],
    [
      { text: "usd_zar", options: { color: C.darkText, fontFace: "Consolas", fill: { color: C.cardBg } } },
      { text: "ZAR/USD", options: { color: C.bodyText, align: "center", fill: { color: C.cardBg } } },
      { text: "yahoo:ZAR=X", options: { color: C.subtle, fontFace: "Consolas", fontSize: 10, fill: { color: C.cardBg } } },
    ],
    [
      { text: "gpr_index", options: { color: C.darkText, fontFace: "Consolas" } },
      { text: "index", options: { color: C.bodyText, align: "center" } },
      { text: "Caldara-Iacoviello GPR", options: { color: C.subtle, fontSize: 10 } },
    ],
    [
      { text: "global_reins_index", options: { color: C.darkText, fontFace: "Consolas", fill: { color: C.cardBg } } },
      { text: "index", options: { color: C.bodyText, align: "center", fill: { color: C.cardBg } } },
      { text: "Guy Carpenter RoL", options: { color: C.subtle, fontSize: 10, fill: { color: C.cardBg } } },
    ],
  ];
  s.addTable(t1Rows, {
    x: 0.5, y: 1.85, w: 4.4, h: 1.7,
    colW: [1.7, 0.9, 1.8],
    fontFace: "Calibri", fontSize: 10.5,
    border: { type: "solid", pt: 0.5, color: C.cardBorder },
    rowH: 0.32,
  });

  s.addText("TIER 2  ·  derived via cascade", {
    x: 5.1, y: 1.55, w: 4.4, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.green,
    charSpacing: 3, margin: 0,
  });

  const t2Rows = [
    [
      { text: "CODE", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "left" } },
      { text: "UNIT", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "SOURCE", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "left" } },
    ],
    [
      { text: "sa_fuel_pump_price", options: { color: C.darkText, fontFace: "Consolas" } },
      { text: "ZAR/L", options: { color: C.bodyText, align: "center" } },
      { text: "DMRE BFP formula", options: { color: C.subtle, fontSize: 10 } },
    ],
    [
      { text: "sa_cpi_yoy", options: { color: C.darkText, fontFace: "Consolas", fill: { color: C.cardBg } } },
      { text: "%", options: { color: C.bodyText, align: "center", fill: { color: C.cardBg } } },
      { text: "StatsSA P0141", options: { color: C.subtle, fontSize: 10, fill: { color: C.cardBg } } },
    ],
    [
      { text: "sa_repo_rate", options: { color: C.darkText, fontFace: "Consolas" } },
      { text: "%", options: { color: C.bodyText, align: "center" } },
      { text: "SARB MMR001", options: { color: C.subtle, fontSize: 10 } },
    ],
    [
      { text: "sa_10y_bond_yield", options: { color: C.darkText, fontFace: "Consolas", fill: { color: C.cardBg } } },
      { text: "%", options: { color: C.bodyText, align: "center", fill: { color: C.cardBg } } },
      { text: "SARB bond_10y", options: { color: C.subtle, fontSize: 10, fill: { color: C.cardBg } } },
    ],
    [
      { text: "jse_allshare", options: { color: C.darkText, fontFace: "Consolas" } },
      { text: "index", options: { color: C.bodyText, align: "center" } },
      { text: "yahoo:^J203.JO", options: { color: C.subtle, fontFace: "Consolas", fontSize: 10 } },
    ],
    [
      { text: "jse_insurance + sa_unemployment", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10, fill: { color: C.cardBg } } },
      { text: "—", options: { color: C.bodyText, align: "center", fill: { color: C.cardBg } } },
      { text: "Yahoo + StatsSA QLFS", options: { color: C.subtle, fontSize: 10, fill: { color: C.cardBg } } },
    ],
  ];
  s.addTable(t2Rows, {
    x: 5.1, y: 1.85, w: 4.4, h: 2.5,
    colW: [2.0, 0.7, 1.7],
    fontFace: "Calibri", fontSize: 10.5,
    border: { type: "solid", pt: 0.5, color: C.cardBorder },
    rowH: 0.32,
  });

  // Bottom: stat callouts
  const stats = [
    { num: "4", label: "Tier 1 user-shockable" },
    { num: "7", label: "Tier 2 derived" },
    { num: "13", label: "Insurance KRI micros" },
    { num: "11+18", label: "macro→macro + macro→micro edges" },
  ];
  stats.forEach((st, i) => {
    const x = 0.5 + i * 2.27, y = 4.55, w = 2.1, h = 0.85;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.deepNavy },
      line: { color: C.deepNavy, width: 0 }, shadow: cardSh(),
    });
    s.addText(st.num, {
      x, y: y + 0.07, w, h: 0.4,
      fontSize: 22, fontFace: "Trebuchet MS", bold: true, color: C.gold,
      align: "center", margin: 0,
    });
    s.addText(st.label, {
      x: x + 0.1, y: y + 0.5, w: w - 0.2, h: 0.32,
      fontSize: 9, fontFace: "Calibri", color: C.ice, align: "center", margin: 0,
    });
  });

  // ════════════════════════════════════════════════════════════════════
  // 18 — LAYER 6: MACRO→MACRO DAG (sample edges)
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 6 · MACRO→MACRO DAG", "11 elasticities · cited rationale per β");
  addLayerTag(s, pres, 6, "TOPOLOGY", C.green);

  const macroEdges = [
    [
      { text: "DRIVER", options: { bold: true, fill: { color: C.navy }, color: C.white } },
      { text: "→", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "TARGET", options: { bold: true, fill: { color: C.navy }, color: C.white } },
      { text: "β", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "LAG", options: { bold: true, fill: { color: C.navy }, color: C.white, align: "center" } },
      { text: "CHANNEL", options: { bold: true, fill: { color: C.navy }, color: C.white } },
    ],
    [
      { text: "brent_crude", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10 } },
      { text: "→", options: { color: C.accent, align: "center" } },
      { text: "sa_fuel_pump_price", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10 } },
      { text: "0.45", options: { color: C.gold, bold: true, align: "center" } },
      { text: "1m", options: { color: C.bodyText, align: "center" } },
      { text: "DMRE petrol formula (~70% BFP)", options: { color: C.bodyText, fontSize: 10 } },
    ],
    [
      { text: "usd_zar", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10, fill: { color: C.cardBg } } },
      { text: "→", options: { color: C.accent, align: "center", fill: { color: C.cardBg } } },
      { text: "sa_fuel_pump_price", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10, fill: { color: C.cardBg } } },
      { text: "0.55", options: { color: C.gold, bold: true, align: "center", fill: { color: C.cardBg } } },
      { text: "1m", options: { color: C.bodyText, align: "center", fill: { color: C.cardBg } } },
      { text: "BFP in USD then ZAR-converted", options: { color: C.bodyText, fontSize: 10, fill: { color: C.cardBg } } },
    ],
    [
      { text: "sa_fuel_pump_price", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10 } },
      { text: "→", options: { color: C.accent, align: "center" } },
      { text: "sa_cpi_yoy", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10 } },
      { text: "0.045", options: { color: C.gold, bold: true, align: "center" } },
      { text: "1m", options: { color: C.bodyText, align: "center" } },
      { text: "Fuel = 3.93% direct CPI weight", options: { color: C.bodyText, fontSize: 10 } },
    ],
    [
      { text: "usd_zar", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10, fill: { color: C.cardBg } } },
      { text: "→", options: { color: C.accent, align: "center", fill: { color: C.cardBg } } },
      { text: "sa_cpi_yoy", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10, fill: { color: C.cardBg } } },
      { text: "0.14", options: { color: C.gold, bold: true, align: "center", fill: { color: C.cardBg } } },
      { text: "6m", options: { color: C.bodyText, align: "center", fill: { color: C.cardBg } } },
      { text: "ZAR pass-through to CPI", options: { color: C.bodyText, fontSize: 10, fill: { color: C.cardBg } } },
    ],
    [
      { text: "sa_cpi_yoy", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10 } },
      { text: "→", options: { color: C.accent, align: "center" } },
      { text: "sa_repo_rate", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10 } },
      { text: "1.50", options: { color: C.gold, bold: true, align: "center" } },
      { text: "2m", options: { color: C.bodyText, align: "center" } },
      { text: "Taylor rule on inflation gap", options: { color: C.bodyText, fontSize: 10 } },
    ],
    [
      { text: "sa_repo_rate", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10, fill: { color: C.cardBg } } },
      { text: "→", options: { color: C.accent, align: "center", fill: { color: C.cardBg } } },
      { text: "sa_10y_bond_yield", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10, fill: { color: C.cardBg } } },
      { text: "0.45", options: { color: C.gold, bold: true, align: "center", fill: { color: C.cardBg } } },
      { text: "0", options: { color: C.bodyText, align: "center", fill: { color: C.cardBg } } },
      { text: "Repo → long-end transmission", options: { color: C.bodyText, fontSize: 10, fill: { color: C.cardBg } } },
    ],
    [
      { text: "sa_10y_bond_yield", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10 } },
      { text: "→", options: { color: C.accent, align: "center" } },
      { text: "jse_allshare", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10 } },
      { text: "−0.85", options: { color: C.red, bold: true, align: "center" } },
      { text: "0", options: { color: C.bodyText, align: "center" } },
      { text: "Discount-rate compression (~12y duration)", options: { color: C.bodyText, fontSize: 10 } },
    ],
    [
      { text: "gpr_index", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10, fill: { color: C.cardBg } } },
      { text: "→", options: { color: C.accent, align: "center", fill: { color: C.cardBg } } },
      { text: "brent_crude", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10, fill: { color: C.cardBg } } },
      { text: "0.18", options: { color: C.gold, bold: true, align: "center", fill: { color: C.cardBg } } },
      { text: "0", options: { color: C.bodyText, align: "center", fill: { color: C.cardBg } } },
      { text: "War / sanctions premium", options: { color: C.bodyText, fontSize: 10, fill: { color: C.cardBg } } },
    ],
    [
      { text: "gpr_index", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10 } },
      { text: "→", options: { color: C.accent, align: "center" } },
      { text: "global_reins_index", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10 } },
      { text: "0.12", options: { color: C.gold, bold: true, align: "center" } },
      { text: "6m", options: { color: C.bodyText, align: "center" } },
      { text: "RoL reprices at 1/1 or 1/4 renewal", options: { color: C.bodyText, fontSize: 10 } },
    ],
  ];
  s.addTable(macroEdges, {
    x: 0.5, y: 1.55, w: 9, h: 3.4,
    colW: [1.8, 0.3, 1.9, 0.7, 0.5, 3.8],
    fontFace: "Calibri", fontSize: 10.5,
    border: { type: "solid", pt: 0.5, color: C.cardBorder },
    rowH: 0.30,
  });

  s.addText("Showing 9 of 11 edges. Two more (jse → jse_insurance · gpr → usd_zar) shown in Sankey on the dashboard.", {
    x: 0.5, y: 5.20, w: 9, h: 0.3,
    fontSize: 9.5, fontFace: "Calibri", color: C.subtle, italic: true, align: "center", margin: 0,
  });

  // ════════════════════════════════════════════════════════════════════
  // 19 — LAYER 6: MACRO → INSURANCE MICRO (18 EDGES)
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 6 · MACRO→INSURANCE MICRO", "18 edges across 5 business-line groups");
  addLayerTag(s, pres, 6, "TOPOLOGY", C.green);

  // 5 groups as cards in a 2x3 grid (last cell empty for callout)
  const microGroups = [
    {
      title: "MOTOR  (6 edges)",
      bullets: [
        "usd_zar → motor_claims_severity (β=0.25, lag 3)",
        "sa_cpi_yoy → motor_claims_severity (β=0.60, lag 1)",
        "sa_unemployment → vehicle_theft_loss_ratio (β=0.35, lag 3)",
      ],
    },
    {
      title: "PROPERTY  (4 edges)",
      bullets: [
        "usd_zar → property_repair_cost_index (β=0.30, lag 3)",
        "sa_cpi_yoy → property_repair_cost_index (β=0.55, lag 1)",
        "global_reins_index → reinsurance_cost_passthrough (β=0.85, lag 3)",
      ],
    },
    {
      title: "LIFE  (5 edges)",
      bullets: [
        "sa_10y_bond_yield → life_liability_value (β=−8.5, lag 0)",
        "jse_allshare → life_asset_value (β=0.30, lag 0)",
        "sa_unemployment → life_lapse_rate (β=0.40, lag 6)",
      ],
    },
    {
      title: "INVESTMENTS  (1 edge)",
      bullets: [
        "sa_repo_rate → investment_portfolio_yield (β=0.60, lag 1)",
        "New-money repricing on the bond book",
      ],
    },
    {
      title: "CROSS-CUTTING  (2 edges)",
      bullets: [
        "sa_cpi_yoy → operating_expense_ratio (β=0.30, lag 6)",
        "usd_zar → operating_expense_ratio (β=0.05, lag 6)",
      ],
    },
  ];
  microGroups.forEach((g, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 0.4 + col * 3.1, y = 1.55 + row * 1.85, w = 3.0, h = 1.7;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h: 0.32, fill: { color: C.green }, line: { color: C.green, width: 0 },
    });
    s.addText(g.title, {
      x: x + 0.15, y: y + 0.03, w: w - 0.3, h: 0.27,
      fontSize: 11, fontFace: "Trebuchet MS", bold: true, color: C.white, margin: 0,
    });
    s.addText(
      g.bullets.map((b, j) => ({
        text: b,
        options: { bullet: true, color: C.bodyText, breakLine: j < g.bullets.length - 1 },
      })),
      {
        x: x + 0.15, y: y + 0.42, w: w - 0.3, h: h - 0.5,
        fontSize: 9, fontFace: "Calibri", paraSpaceAfter: 4,
      }
    );
  });

  // Last (6th) cell — fan-in callout
  const x6 = 0.4 + 2 * 3.1, y6 = 1.55 + 1 * 1.85, w6 = 3.0, h6 = 1.7;
  s.addShape(pres.shapes.RECTANGLE, {
    x: x6, y: y6, w: w6, h: h6, fill: { color: C.deepNavy },
    line: { color: C.deepNavy, width: 0 }, shadow: cardSh(),
  });
  s.addImage({ data: I.warn, x: x6 + 0.2, y: y6 + 0.2, w: 0.4, h: 0.4 });
  s.addText("Fan-in is real", {
    x: x6 + 0.7, y: y6 + 0.18, w: w6 - 0.85, h: 0.35,
    fontSize: 13, fontFace: "Trebuchet MS", bold: true, color: C.gold, margin: 0,
  });
  s.addText(
    "motor_claims_severity gets 3 inbound edges:\nusd_zar (0.25) + brent (0.05) + cpi (0.60)\n— simulator sums all paths per period.",
    {
      x: x6 + 0.2, y: y6 + 0.65, w: w6 - 0.4, h: h6 - 0.75,
      fontSize: 10, fontFace: "Calibri", color: C.ice, margin: 0,
    }
  );

  // ════════════════════════════════════════════════════════════════════
  // 20 — LAYER 6: WORKED EXAMPLE (climate cluster trace)
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "WORKED EXAMPLE", "Climate cluster · 12-month horizon · traced");
  addLayerTag(s, pres, 6, "TOPOLOGY", C.green);

  // Three columns: Inputs → T2 cascade → Insurance micros
  // Col 1: Tier-1 shocks after decay
  const colW2 = 2.95, colGap = 0.13, colY = 1.55, colH = 3.55;
  const col1X = 0.4, col2X = col1X + colW2 + colGap, col3X = col2X + colW2 + colGap;

  // Col 1
  s.addShape(pres.shapes.RECTANGLE, {
    x: col1X, y: colY, w: colW2, h: colH, fill: { color: C.cardBg },
    line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
  });
  s.addShape(pres.shapes.RECTANGLE, {
    x: col1X, y: colY, w: colW2, h: 0.4, fill: { color: C.gold }, line: { color: C.gold, width: 0 },
  });
  s.addText("INPUTS  (after decay 0.95⁴)", {
    x: col1X + 0.15, y: colY + 0.06, w: colW2 - 0.3, h: 0.28,
    fontSize: 10, fontFace: "Trebuchet MS", bold: true, color: C.deepNavy, margin: 0,
  });
  s.addText([
    { text: "Climate cluster Prism rules emit:", options: { color: C.subtle, italic: true, breakLine: true } },
    { text: "", options: { breakLine: true } },
    { text: "brent_crude  +5%  → +4.07%", options: { color: C.darkText, breakLine: true } },
    { text: "usd_zar  +8%  → +6.52%", options: { color: C.darkText, breakLine: true } },
    { text: "global_reins_index  +25%  → +20.36%", options: { color: C.darkText, breakLine: true } },
    { text: "gpr_index  neutral → DROPPED", options: { color: C.muted, italic: true, breakLine: true } },
    { text: "", options: { breakLine: true } },
    { text: "Decay = 0.95^(12/3) = 0.8145", options: { color: C.gold, italic: true } },
  ], {
    x: col1X + 0.2, y: colY + 0.55, w: colW2 - 0.4, h: colH - 0.7,
    fontSize: 10.5, fontFace: "Consolas", paraSpaceAfter: 2,
  });

  // Col 2 — Tier-2 cascade
  s.addShape(pres.shapes.RECTANGLE, {
    x: col2X, y: colY, w: colW2, h: colH, fill: { color: C.cardBg },
    line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
  });
  s.addShape(pres.shapes.RECTANGLE, {
    x: col2X, y: colY, w: colW2, h: 0.4, fill: { color: C.accent }, line: { color: C.accent, width: 0 },
  });
  s.addText("TIER-2 CASCADE  at t=12", {
    x: col2X + 0.15, y: colY + 0.06, w: colW2 - 0.3, h: 0.28,
    fontSize: 10, fontFace: "Trebuchet MS", bold: true, color: C.white, margin: 0,
  });
  s.addText([
    { text: "fuel ← brent·0.45 + zar·0.55", options: { color: C.darkText, breakLine: true } },
    { text: "       = +5.42%", options: { color: C.gold, bold: true, breakLine: true } },
    { text: "", options: { breakLine: true } },
    { text: "cpi ← fuel·0.045 + zar·0.14", options: { color: C.darkText, breakLine: true } },
    { text: "       = +1.20pp", options: { color: C.gold, bold: true, breakLine: true } },
    { text: "", options: { breakLine: true } },
    { text: "repo ← cpi·1.5 = +1.80pp", options: { color: C.darkText, breakLine: true } },
    { text: "10y ← repo·0.45 = +0.81pp", options: { color: C.darkText, breakLine: true } },
    { text: "jse ← yield·(−0.85) = −0.69%", options: { color: C.red, bold: true } },
  ], {
    x: col2X + 0.2, y: colY + 0.55, w: colW2 - 0.4, h: colH - 0.7,
    fontSize: 10.5, fontFace: "Consolas", paraSpaceAfter: 0,
  });

  // Col 3 — Insurance micros + KRI status
  s.addShape(pres.shapes.RECTANGLE, {
    x: col3X, y: colY, w: colW2, h: colH, fill: { color: C.cardBg },
    line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
  });
  s.addShape(pres.shapes.RECTANGLE, {
    x: col3X, y: colY, w: colW2, h: 0.4, fill: { color: C.green }, line: { color: C.green, width: 0 },
  });
  s.addText("INSURANCE MICROS  + KRI", {
    x: col3X + 0.15, y: colY + 0.06, w: colW2 - 0.3, h: 0.28,
    fontSize: 10, fontFace: "Trebuchet MS", bold: true, color: C.white, margin: 0,
  });
  s.addText([
    { text: "motor_severity = +2.55%", options: { color: C.darkText, breakLine: true } },
    { text: "  → 39,481 ZAR  ", options: { color: C.darkText, breakLine: false } },
    { text: " GREEN", options: { color: C.green, bold: true, breakLine: true } },
    { text: "", options: { breakLine: true } },
    { text: "reins_passthrough = +20.92%", options: { color: C.darkText, breakLine: true } },
    { text: "  → 22.37%  ", options: { color: C.darkText, breakLine: false } },
    { text: " AMBER", options: { color: C.amber, bold: true, breakLine: true } },
    { text: "", options: { breakLine: true } },
    { text: "property_combined = +6.66pp", options: { color: C.darkText, breakLine: true } },
    { text: "  → 98.66%  ", options: { color: C.darkText, breakLine: false } },
    { text: " AMBER", options: { color: C.amber, bold: true } },
  ], {
    x: col3X + 0.2, y: colY + 0.55, w: colW2 - 0.4, h: colH - 0.7,
    fontSize: 10.5, fontFace: "Consolas", paraSpaceAfter: 0,
  });

  // Bottom: narrative summary
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 5.25, w: 9, h: 0.32,
    fill: { color: C.deepNavy }, line: { color: C.deepNavy, width: 0 },
  });
  s.addText("Property book absorbs the dominant impact via reinsurance pass-through.  Motor remains green.  SCR weakens on duration risk.", {
    x: 0.6, y: 5.25, w: 8.8, h: 0.32,
    fontSize: 10, fontFace: "Calibri", italic: true, color: C.ice,
    align: "center", valign: "middle", margin: 0,
  });

  // ════════════════════════════════════════════════════════════════════
  // 21 — LAYER 7: PROVENANCE + FAILURE MODES
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "LAYER 7 · CROSS-CUTTING", "Provenance everywhere · graceful degradation always");
  addLayerTag(s, pres, 7, "AUDIT", C.red);

  // Left: provenance chain
  s.addText("PROVENANCE CHAIN", {
    x: 0.5, y: 1.55, w: 4.4, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 3, margin: 0,
  });

  const provRows = [
    [
      { text: "LAYER", options: { bold: true, fill: { color: C.navy }, color: C.white } },
      { text: "PROVENANCE", options: { bold: true, fill: { color: C.navy }, color: C.white } },
    ],
    [
      { text: "RawSignal", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10 } },
      { text: "source_url + published_at + feed_name", options: { color: C.bodyText, fontSize: 10 } },
    ],
    [
      { text: "RiskItem", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10, fill: { color: C.cardBg } } },
      { text: "agent_used + per-domain reasoning", options: { color: C.bodyText, fontSize: 10, fill: { color: C.cardBg } } },
    ],
    [
      { text: "Cluster", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10 } },
      { text: "risk_ids + all_regions + trend math", options: { color: C.bodyText, fontSize: 10 } },
    ],
    [
      { text: "Prism", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10, fill: { color: C.cardBg } } },
      { text: "rule YAML rationale OR LLM raw response", options: { color: C.bodyText, fontSize: 10, fill: { color: C.cardBg } } },
    ],
    [
      { text: "ShockRun", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10 } },
      { text: "elasticity_snapshot + source_snapshot_json", options: { color: C.bodyText, fontSize: 10 } },
    ],
    [
      { text: "Coefficients", options: { color: C.darkText, fontFace: "Consolas", fontSize: 10, fill: { color: C.cardBg } } },
      { text: "rationale + literature_ref per β", options: { color: C.bodyText, fontSize: 10, fill: { color: C.cardBg } } },
    ],
  ];
  s.addTable(provRows, {
    x: 0.5, y: 1.85, w: 4.4, h: 2.6,
    colW: [1.5, 2.9],
    fontFace: "Calibri", fontSize: 10,
    border: { type: "solid", pt: 0.5, color: C.cardBorder },
    rowH: 0.36,
  });

  // Right: failure modes
  s.addText("GRACEFUL DEGRADATION", {
    x: 5.1, y: 1.55, w: 4.4, h: 0.3,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 3, margin: 0,
  });

  const failRows = [
    [
      { text: "FAILURE", options: { bold: true, fill: { color: C.navy }, color: C.white } },
      { text: "BEHAVIOUR", options: { bold: true, fill: { color: C.navy }, color: C.white } },
    ],
    [
      { text: "RSS bozo", options: { color: C.darkText, fontSize: 10 } },
      { text: "Log + skip, return empty", options: { color: C.bodyText, fontSize: 10 } },
    ],
    [
      { text: "Qdrant down", options: { color: C.darkText, fontSize: 10, fill: { color: C.cardBg } } },
      { text: "Skip semantic dedup, hash-only", options: { color: C.bodyText, fontSize: 10, fill: { color: C.cardBg } } },
    ],
    [
      { text: "Specialist agent", options: { color: C.darkText, fontSize: 10 } },
      { text: "Log + continue with the rest", options: { color: C.bodyText, fontSize: 10 } },
    ],
    [
      { text: "Domain LLM", options: { color: C.darkText, fontSize: 10, fill: { color: C.cardBg } } },
      { text: "domain_scores={} — risk persists", options: { color: C.bodyText, fontSize: 10, fill: { color: C.cardBg } } },
    ],
    [
      { text: "Prism LLM", options: { color: C.darkText, fontSize: 10 } },
      { text: "Neutral stub, panel still renders", options: { color: C.bodyText, fontSize: 10 } },
    ],
    [
      { text: "Macro graph cycle", options: { color: C.darkText, fontSize: 10, fill: { color: C.cardBg } } },
      { text: "Insertion-order fallback + warning", options: { color: C.bodyText, fontSize: 10, fill: { color: C.cardBg } } },
    ],
  ];
  s.addTable(failRows, {
    x: 5.1, y: 1.85, w: 4.4, h: 2.6,
    colW: [1.6, 2.8],
    fontFace: "Calibri", fontSize: 10,
    border: { type: "solid", pt: 0.5, color: C.cardBorder },
    rowH: 0.36,
  });

  // Bottom: design principle callout
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 4.7, w: 9, h: 0.85,
    fill: { color: C.deepNavy }, line: { color: C.deepNavy, width: 0 }, shadow: cardSh(),
  });
  s.addImage({ data: I.shield, x: 0.7, y: 4.85, w: 0.55, h: 0.55 });
  s.addText("No layer is allowed to take the system down.", {
    x: 1.45, y: 4.78, w: 7.95, h: 0.3,
    fontSize: 13, fontFace: "Trebuchet MS", bold: true, color: C.gold, margin: 0,
  });
  s.addText("Every external dependency has a defined fallback. Every persisted artefact carries enough context to reconstruct the run.", {
    x: 1.45, y: 5.13, w: 7.95, h: 0.4,
    fontSize: 10.5, fontFace: "Calibri", color: C.ice, italic: true, margin: 0,
  });

  // ════════════════════════════════════════════════════════════════════
  // 22 — CLOSING / FULL DATA FLOW
  // ════════════════════════════════════════════════════════════════════
  s = pres.addSlide();
  s.background = { color: C.deepNavy };

  s.addText("END-TO-END DATA FLOW", {
    x: 0.5, y: 0.45, w: 9, h: 0.3,
    fontSize: 11, fontFace: "Calibri", color: C.accentBright, bold: true,
    charSpacing: 6, margin: 0,
  });
  s.addText("Every output traceable to a real source", {
    x: 0.5, y: 0.75, w: 9, h: 0.55,
    fontSize: 22, fontFace: "Trebuchet MS", bold: true, color: C.white, margin: 0,
  });

  // Vertical chain on the left
  const chain = [
    { label: "External feeds", sub: "RSS · NewsAPI · CSV", color: C.accent },
    { label: "RawSignal (Postgres)", sub: "hash + semantic dedup", color: C.accent },
    { label: "LangGraph orchestrator", sub: "7 nodes × 4 specialists × 6 sub-nodes", color: C.gold },
    { label: "RiskItem (Postgres)", sub: "+ Qdrant embed + Neo4j (Phase 4)", color: C.gold },
    { label: "Cluster + Prism enrichment", sub: "rules → LLM fallback", color: C.green },
    { label: "Macro Shock Simulator", sub: "DAG → cascade → composites", color: C.accent },
    { label: "ShockRun (Postgres)", sub: "elasticity_snapshot + source_snapshot", color: C.accent },
    { label: "UI: macro/micro grids · Sankey · narrative", color: C.gold },
  ];
  chain.forEach((step, i) => {
    const x = 0.6, y = 1.55 + i * 0.45, w = 5.5, h = 0.4;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h,
      fill: { color: C.midNavy }, line: { color: step.color, width: 0.5 },
    });
    s.addShape(pres.shapes.OVAL, {
      x: x + 0.1, y: y + 0.08, w: 0.24, h: 0.24,
      fill: { color: step.color }, line: { color: step.color, width: 0 },
    });
    s.addText(`${i + 1}`, {
      x: x + 0.1, y: y + 0.08, w: 0.24, h: 0.24,
      fontSize: 9, fontFace: "Trebuchet MS", bold: true, color: C.deepNavy,
      align: "center", valign: "middle", margin: 0,
    });
    s.addText(step.label, {
      x: x + 0.42, y: y, w: w - 0.5, h: 0.2,
      fontSize: 10, fontFace: "Trebuchet MS", bold: true, color: C.white,
      valign: "middle", margin: 0,
    });
    if (step.sub) {
      s.addText(step.sub, {
        x: x + 0.42, y: y + 0.2, w: w - 0.5, h: 0.18,
        fontSize: 8.5, fontFace: "Calibri", color: C.ice, valign: "middle", margin: 0,
      });
    }
  });

  // Right side: key numbers
  const keyNums = [
    { num: "34", label: "ingestion sources" },
    { num: "28", label: "LLM calls per signal" },
    { num: "11", label: "macro→macro edges" },
    { num: "18", label: "macro→Insurance edges" },
    { num: "13", label: "Insurance KRI micros" },
  ];
  keyNums.forEach((k, i) => {
    const x = 6.55, y = 1.55 + i * 0.7, w = 2.95, h = 0.6;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h,
      fill: { color: C.midNavy }, line: { color: C.gold, width: 0.5 },
    });
    s.addText(k.num, {
      x: x + 0.15, y: y + 0.05, w: 0.9, h: 0.5,
      fontSize: 22, fontFace: "Trebuchet MS", bold: true, color: C.gold,
      align: "center", valign: "middle", margin: 0,
    });
    s.addText(k.label, {
      x: x + 1.1, y: y + 0.05, w: w - 1.25, h: 0.5,
      fontSize: 10.5, fontFace: "Calibri", color: C.white, valign: "middle", margin: 0,
    });
  });

  s.addText("Risk Nexus · Technical Architecture · 2026", {
    x: 0.5, y: 5.4, w: 9, h: 0.25,
    fontSize: 9, fontFace: "Calibri", color: C.ice, align: "center", margin: 0,
  });

  // ─── Save ───────────────────────────────────────────────────────────
  await pres.writeFile({ fileName: "Risk_Nexus_Technical_Architecture.pptx" });
  console.log("WROTE: Risk_Nexus_Technical_Architecture.pptx");
}

buildDeck().catch((err) => { console.error(err); process.exit(1); });

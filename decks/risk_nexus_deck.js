// Risk Nexus — Solution Overview deck
// Generates: decks/Risk_Nexus_Solution_Overview.pptx
// Convention: matches executive_deck.js palette + structure for visual consistency.

const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");

const {
  FaShieldAlt, FaBrain, FaBolt, FaChartLine, FaExclamationTriangle, FaRocket,
  FaCogs, FaCheckCircle, FaEye, FaClock, FaGlobe, FaDatabase, FaSearch,
  FaProjectDiagram, FaComments, FaBell, FaChartBar, FaFileAlt, FaSatellite,
  FaUsersCog, FaLayerGroup, FaScroll, FaWaveSquare,
} = require("react-icons/fa");

// ─── Palette: Midnight Executive (matches existing decks/) ─────────────
const C = {
  navy: "1E2761",
  deepNavy: "141C3D",
  ice: "CADCFC",
  white: "FFFFFF",
  accent: "4A90D9",
  accentBright: "5BA3F5",
  gold: "F5B041",
  red: "E74C3C",
  green: "27AE60",
  muted: "8899BB",
  lightBg: "F0F4FA",
  cardBg: "F7F9FC",
  cardBorder: "DDE5F0",
  darkText: "1A1A2E",
  bodyText: "3A3A5C",
  subtle: "6B7896",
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

// ─── Shadow factory (NEVER reuse) ──────────────────────────────────────
const sh = () => ({ type: "outer", blur: 8, offset: 3, angle: 135, color: "000000", opacity: 0.12 });
const cardSh = () => ({ type: "outer", blur: 6, offset: 2, angle: 135, color: "000000", opacity: 0.10 });

// ─── Reusable slide title bar (no decorative line under) ───────────────
function addSlideHeader(slide, eyebrow, title) {
  slide.addText(eyebrow, {
    x: 0.5, y: 0.32, w: 9, h: 0.3,
    fontSize: 11, fontFace: "Calibri", color: C.accent, bold: true,
    charSpacing: 6, margin: 0,
  });
  slide.addText(title, {
    x: 0.5, y: 0.62, w: 9, h: 0.7,
    fontSize: 30, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
  });
}

async function buildDeck() {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_16x9";
  pres.author = "Risk Nexus";
  pres.title = "Risk Nexus — Solution Overview";

  const I = {
    shield: await iconPng(FaShieldAlt, C.white),
    shieldAccent: await iconPng(FaShieldAlt, C.accent),
    brain: await iconPng(FaBrain, C.white),
    brainAccent: await iconPng(FaBrain, C.accent),
    bolt: await iconPng(FaBolt, C.white),
    boltAccent: await iconPng(FaBolt, C.accent),
    chart: await iconPng(FaChartLine, C.white),
    chartAccent: await iconPng(FaChartLine, C.accent),
    warning: await iconPng(FaExclamationTriangle, C.gold),
    warningRed: await iconPng(FaExclamationTriangle, C.red),
    rocket: await iconPng(FaRocket, C.white),
    cogs: await iconPng(FaCogs, C.white),
    cogsAccent: await iconPng(FaCogs, C.accent),
    check: await iconPng(FaCheckCircle, C.green),
    eye: await iconPng(FaEye, C.accent),
    clock: await iconPng(FaClock, C.accent),
    globe: await iconPng(FaGlobe, C.accent),
    db: await iconPng(FaDatabase, C.accent),
    search: await iconPng(FaSearch, C.accent),
    graph: await iconPng(FaProjectDiagram, C.accent),
    chat: await iconPng(FaComments, C.accent),
    bell: await iconPng(FaBell, C.accent),
    barchart: await iconPng(FaChartBar, C.accent),
    file: await iconPng(FaFileAlt, C.accent),
    satellite: await iconPng(FaSatellite, C.white),
    users: await iconPng(FaUsersCog, C.accent),
    layer: await iconPng(FaLayerGroup, C.accent),
    scroll: await iconPng(FaScroll, C.accent),
    wave: await iconPng(FaWaveSquare, C.accent),
  };

  // ============================================================
  // 1 ─ TITLE
  // ============================================================
  let s = pres.addSlide();
  s.background = { color: C.deepNavy };

  s.addImage({ data: I.shield, x: 4.5, y: 0.7, w: 1, h: 1 });

  s.addText("Risk Nexus", {
    x: 0.5, y: 2.0, w: 9, h: 0.9,
    fontSize: 56, fontFace: "Trebuchet MS", bold: true, color: C.white,
    align: "center", margin: 0,
  });
  s.addText("AI-powered early warning & continuous risk intelligence", {
    x: 0.5, y: 3.0, w: 9, h: 0.5,
    fontSize: 18, fontFace: "Calibri", color: C.ice, align: "center", margin: 0,
  });

  s.addShape(pres.shapes.LINE, {
    x: 4, y: 3.7, w: 2, h: 0,
    line: { color: C.accent, width: 2 },
  });

  s.addText("FROM SIGNAL TO ACTION", {
    x: 0.5, y: 3.95, w: 9, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.gold,
    align: "center", charSpacing: 8, margin: 0,
  });

  s.addText("Solution Overview", {
    x: 0.5, y: 4.7, w: 9, h: 0.4,
    fontSize: 14, fontFace: "Calibri", color: C.muted,
    align: "center", italic: true, margin: 0,
  });
  s.addText("April 2026", {
    x: 7.5, y: 5.15, w: 2, h: 0.3,
    fontSize: 10, fontFace: "Calibri", color: C.muted, align: "right", margin: 0,
  });

  // ============================================================
  // 2 ─ THE PROBLEM
  // ============================================================
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "THE PROBLEM", "Risk teams are drowning in fragmented signals");

  // 3 stat cards
  const statCard = (x, num, label, sub) => {
    s.addShape(pres.shapes.RECTANGLE, {
      x, y: 1.7, w: 2.9, h: 1.6,
      fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 },
      shadow: cardSh(),
    });
    s.addText(num, {
      x, y: 1.75, w: 2.9, h: 0.7,
      fontSize: 36, fontFace: "Trebuchet MS", bold: true, color: C.navy,
      align: "center", margin: 0,
    });
    s.addText(label, {
      x: x + 0.1, y: 2.45, w: 2.7, h: 0.4,
      fontSize: 12, fontFace: "Calibri", bold: true, color: C.darkText,
      align: "center", margin: 0,
    });
    s.addText(sub, {
      x: x + 0.1, y: 2.85, w: 2.7, h: 0.4,
      fontSize: 10, fontFace: "Calibri", color: C.subtle, align: "center", margin: 0,
    });
  };
  statCard(0.5, "R2.7B", "SABRIC banking-fraud losses", "South Africa, 2024");
  statCard(3.55, "ZAR 10M", "Maximum POPIA fine", "per violation, enforcement ramping");
  statCard(6.6, "July 2026", "SARB AI governance paper", "compliance window closing");

  // Pain points
  s.addText("Today's reality for second-line risk", {
    x: 0.5, y: 3.55, w: 9, h: 0.35,
    fontSize: 14, fontFace: "Calibri", bold: true, color: C.darkText, margin: 0,
  });
  s.addText([
    { text: "Dozens of fragmented sources — RSS, regulator websites, news, internal incidents — monitored manually by analysts who can't keep up", options: { bullet: true, breakLine: true, color: C.bodyText } },
    { text: "Time-to-detect emerging risk is measured in weeks; by then the regulator, the press, or the loss has already moved", options: { bullet: true, breakLine: true, color: C.bodyText } },
    { text: "Each risk loses its provenance — no clear line back from the alert on the desk to the signal that produced it", options: { bullet: true, breakLine: true, color: C.bodyText } },
    { text: "Pan-African footprint multiplies the surface area: 12 countries, multiple regulators, divergent threat profiles", options: { bullet: true, color: C.bodyText } },
  ], {
    x: 0.5, y: 3.95, w: 9, h: 1.5,
    fontSize: 12, fontFace: "Calibri", paraSpaceAfter: 6,
  });

  // ============================================================
  // 3 ─ WHY NOW
  // ============================================================
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "WHY NOW", "Three forces compress the risk timeline");

  const forces = [
    { icon: I.scroll, title: "Regulatory clock",
      body: "SARB AI governance paper lands July 2026. FATF re-evaluation mid-2026 after SA's grey-list exit. POPIA enforcement now active — fines up to ZAR 10M per violation." },
    { icon: I.boltAccent, title: "Threat velocity",
      body: "SABRIC reports R2.7B in banking-fraud losses for 2024. Synthetic-ID, AI-enabled phishing, and load-shedding-correlated cyber bursts are accelerating faster than headcount can scale." },
    { icon: I.globe, title: "Geographic complexity",
      body: "ABSA operates across 12 African countries, each with its own regulator, currency dynamics, and political-risk surface. Manual monitoring stops scaling at country #3." },
  ];
  forces.forEach((f, i) => {
    const x = 0.5, y = 1.5 + i * 1.25, w = 9, h = 1.05;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    // accent left bar
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: 0.08, h, fill: { color: C.accent }, line: { color: C.accent, width: 0 },
    });
    s.addImage({ data: f.icon, x: x + 0.3, y: y + 0.27, w: 0.55, h: 0.55 });
    s.addText(f.title, {
      x: x + 1.0, y: y + 0.15, w: w - 1.2, h: 0.35,
      fontSize: 15, fontFace: "Calibri", bold: true, color: C.darkText, margin: 0,
    });
    s.addText(f.body, {
      x: x + 1.0, y: y + 0.5, w: w - 1.2, h: 0.55,
      fontSize: 11, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // ============================================================
  // 4 ─ THE SOLUTION
  // ============================================================
  s = pres.addSlide();
  s.background = { color: C.deepNavy };
  s.addText("THE SOLUTION", {
    x: 0.5, y: 0.5, w: 9, h: 0.3,
    fontSize: 11, fontFace: "Calibri", color: C.accentBright, bold: true,
    charSpacing: 6, margin: 0,
  });
  s.addText("Risk Nexus turns 34 noisy sources into one prioritised intelligence stream", {
    x: 0.5, y: 0.85, w: 9, h: 1.2,
    fontSize: 26, fontFace: "Trebuchet MS", bold: true, color: C.white, margin: 0,
  });

  // 4 pillars
  const pillars = [
    { icon: I.satellite, title: "Sense", body: "Continuous ingestion from 34 curated regulatory, market, fraud, climate and pan-African sources." },
    { icon: I.brain, title: "Reason", body: "LangGraph orchestrator with 4 specialist agents: classify, route, score, assess impact." },
    { icon: I.shield, title: "Decide", body: "AI-narrated briefings, knowledge-graph correlation, source-traceable evidence — every alert comes with the 'so what'." },
    { icon: I.rocket, title: "Act", body: "Watchlists, daily digests, scenario simulators, and an AI Copilot that answers grounded questions in seconds." },
  ];
  pillars.forEach((p, i) => {
    const x = 0.5 + i * 2.27, y = 2.4, w = 2.1, h = 2.6;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h,
      fill: { color: C.navy }, line: { color: C.accent, width: 0.75 },
    });
    s.addImage({ data: p.icon, x: x + (w - 0.7) / 2, y: y + 0.3, w: 0.7, h: 0.7 });
    s.addText(p.title, {
      x, y: y + 1.05, w, h: 0.4,
      fontSize: 16, fontFace: "Trebuchet MS", bold: true, color: C.white,
      align: "center", margin: 0,
    });
    s.addText(p.body, {
      x: x + 0.15, y: y + 1.45, w: w - 0.3, h: 1.05,
      fontSize: 10, fontFace: "Calibri", color: C.ice, align: "center", margin: 0,
    });
  });

  s.addText("One pane of glass for the second-line risk function.", {
    x: 0.5, y: 5.15, w: 9, h: 0.3,
    fontSize: 12, fontFace: "Calibri", color: C.ice, align: "center", italic: true, margin: 0,
  });

  // ============================================================
  // 5 ─ HOW IT WORKS (architecture flow)
  // ============================================================
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "HOW IT WORKS", "From raw signal to actionable intelligence");

  // 5-stage horizontal flow
  const stages = [
    { label: "INGEST", sub: "34 sources", icon: I.satellite, fill: C.accent },
    { label: "CLASSIFY", sub: "8 categories", icon: I.layer, fill: C.accent },
    { label: "REASON", sub: "4 AI agents", icon: I.brain, fill: C.accent },
    { label: "CORRELATE", sub: "graph + vectors", icon: I.graph, fill: C.accent },
    { label: "DELIVER", sub: "alerts · briefs · copilot", icon: I.bell, fill: C.accent },
  ];
  const stageW = 1.55, gap = 0.27;
  const totalW = stages.length * stageW + (stages.length - 1) * gap;
  const startX = (10 - totalW) / 2;
  stages.forEach((st, i) => {
    const x = startX + i * (stageW + gap), y = 1.85;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: stageW, h: 1.55,
      fill: { color: C.navy }, line: { color: C.navy, width: 0 }, shadow: cardSh(),
    });
    // icon: render in white via inline ico-on-dark
    s.addImage({ data: I.satellite /* placeholder, replaced below */, x: x + (stageW - 0.5) / 2, y: y + 0.22, w: 0.5, h: 0.5 });
    s.addText(st.label, {
      x, y: y + 0.85, w: stageW, h: 0.35,
      fontSize: 12, fontFace: "Trebuchet MS", bold: true, color: C.white,
      align: "center", margin: 0,
    });
    s.addText(st.sub, {
      x, y: y + 1.18, w: stageW, h: 0.3,
      fontSize: 9, fontFace: "Calibri", color: C.ice, align: "center", margin: 0,
    });
    // arrow
    if (i < stages.length - 1) {
      const ax = x + stageW + 0.04;
      s.addShape(pres.shapes.RIGHT_TRIANGLE, {
        x: ax, y: y + 0.62, w: 0.18, h: 0.3,
        fill: { color: C.accent }, line: { color: C.accent, width: 0 }, rotate: 90,
      });
    }
  });

  // Replace placeholder icons with the right ones (overwrite at correct positions)
  const stageIcons = [I.satellite, I.layer, I.brain, I.graph, I.bell];
  // Note: re-render proper white icons over each card centre
  for (let i = 0; i < stages.length; i++) {
    const x = startX + i * (stageW + gap);
    const y = 1.85;
    // White-on-dark version of each icon
    let whiteIcon = I.satellite;
    if (i === 0) whiteIcon = await iconPng(FaSatellite, C.white);
    if (i === 1) whiteIcon = await iconPng(FaLayerGroup, C.white);
    if (i === 2) whiteIcon = await iconPng(FaBrain, C.white);
    if (i === 3) whiteIcon = await iconPng(FaProjectDiagram, C.white);
    if (i === 4) whiteIcon = await iconPng(FaBell, C.white);
    // Cover prior placeholder with proper icon
    s.addImage({ data: whiteIcon, x: x + (stageW - 0.5) / 2, y: y + 0.22, w: 0.5, h: 0.5 });
  }

  // Storage layer below the flow
  s.addText("Persistence", {
    x: 0.5, y: 3.7, w: 9, h: 0.3,
    fontSize: 11, fontFace: "Calibri", bold: true, color: C.subtle,
    charSpacing: 4, margin: 0,
  });

  const stores = [
    { name: "PostgreSQL", desc: "Risks · alerts · audit log · governance" },
    { name: "Neo4j", desc: "Knowledge graph of entities + correlations" },
    { name: "Qdrant", desc: "Vector store for RAG-grounded copilot" },
    { name: "Redis", desc: "Pipeline broker · cache · pub/sub" },
  ];
  stores.forEach((st, i) => {
    const x = 0.5 + i * 2.27, y = 4.05, w = 2.1, h = 1.05;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    s.addText(st.name, {
      x: x + 0.15, y: y + 0.15, w: w - 0.3, h: 0.35,
      fontSize: 13, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
    });
    s.addText(st.desc, {
      x: x + 0.15, y: y + 0.5, w: w - 0.3, h: 0.55,
      fontSize: 9.5, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // ============================================================
  // 6 ─ WHAT'S DIFFERENT (4 differentiators)
  // ============================================================
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "WHAT'S DIFFERENT", "Four ideas that make Risk Nexus a fit for ABSA");

  const diffs = [
    { icon: I.eye,  title: "Source traceability", body: "Every alert, every briefing line, every dossier links back to the original signal. No black-box AI in the audit pack." },
    { icon: I.globe, title: "Region-aware by default", body: "A persistent regional filter scopes the entire experience. SA today, Mozambique tomorrow, group-wide on Friday — same UI." },
    { icon: I.brainAccent, title: "AI you can argue with", body: "The Copilot is RAG-grounded; the Briefing is editable + sign-off-able; the Knowledge Graph is inspectable. Analysts stay in control." },
    { icon: I.shieldAccent, title: "Built for the local market", body: "POPIA, SARB AI guidance, FATF, FSCA, SARS — ingested as first-class sources, not afterthoughts. Risk taxonomy reflects SADC realities." },
  ];
  diffs.forEach((d, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 0.5 + col * 4.55, y = 1.7 + row * 1.85, w = 4.4, h = 1.65;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    // icon circle
    s.addShape(pres.shapes.OVAL, {
      x: x + 0.25, y: y + 0.3, w: 0.7, h: 0.7,
      fill: { color: C.lightBg }, line: { color: C.accent, width: 1 },
    });
    s.addImage({ data: d.icon, x: x + 0.37, y: y + 0.42, w: 0.46, h: 0.46 });
    s.addText(d.title, {
      x: x + 1.1, y: y + 0.3, w: w - 1.25, h: 0.35,
      fontSize: 14, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
    });
    s.addText(d.body, {
      x: x + 1.1, y: y + 0.7, w: w - 1.25, h: 0.95,
      fontSize: 10.5, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // ============================================================
  // 7 ─ FEATURE SPOTLIGHT 1 — Knowledge Graph + AI Copilot
  // ============================================================
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "FEATURE SPOTLIGHT", "Investigate fast: graph + grounded Q&A");

  // Two big feature cards
  const fs1 = [
    {
      icon: I.graph, title: "Knowledge Graph",
      bullets: [
        "Force-graph view of entities (regulators, banks, jurisdictions, themes) and the risks linking them",
        "Click any node to drill into its full dossier; expand neighbours to investigate spread and contagion",
        "Backed by Neo4j; agents reason over the same graph that analysts navigate",
      ],
    },
    {
      icon: I.chat, title: "AI Copilot",
      bullets: [
        "Ask in plain English — 'What's our exposure to ZAR depreciation right now?' — and get cited answers",
        "Retrieval-augmented over signals + risks + policies; refuses to hallucinate when evidence is thin",
        "Conversation history and exportable transcripts for audit",
      ],
    },
  ];
  fs1.forEach((f, i) => {
    const x = 0.5 + i * 4.55, y = 1.6, w = 4.4, h = 3.3;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h: 0.08, fill: { color: C.accent }, line: { color: C.accent, width: 0 },
    });
    s.addImage({ data: f.icon, x: x + 0.3, y: y + 0.3, w: 0.55, h: 0.55 });
    s.addText(f.title, {
      x: x + 1.0, y: y + 0.32, w: w - 1.15, h: 0.5,
      fontSize: 18, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
    });
    s.addText(
      f.bullets.map((b, j) => ({
        text: b,
        options: { bullet: true, color: C.bodyText, breakLine: j < f.bullets.length - 1 },
      })),
      {
        x: x + 0.3, y: y + 1.0, w: w - 0.5, h: h - 1.1,
        fontSize: 12, fontFace: "Calibri", paraSpaceAfter: 18,
      }
    );
  });

  s.addText("Both pull from the same persistent state — graph and copilot answers always agree.", {
    x: 0.5, y: 5.3, w: 9, h: 0.3,
    fontSize: 11, fontFace: "Calibri", color: C.subtle, align: "center", italic: true, margin: 0,
  });

  // ============================================================
  // 8 ─ FEATURE SPOTLIGHT 2 — Briefings + Macro Shock
  // ============================================================
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "FEATURE SPOTLIGHT", "Decide fast: AI briefings + scenario simulation");

  const fs2 = [
    {
      icon: I.file, title: "Risk Briefing",
      bullets: [
        "AI-narrated daily briefing: cluster headlines, surface trend reversals, flag deadlines",
        "Editable + sign-off-able; goes from automated draft to board-ready in minutes",
        "Exports to PDF, email digest, or directly into the daily executive packet",
      ],
    },
    {
      icon: I.wave, title: "Macro Shock Simulator",
      bullets: [
        "Apply shocks to interest rates, ZAR FX, GDP, unemployment; see projected impact on risk posture",
        "Calibrated to ABSA AR2024 baselines + multi-region SADC macro series",
        "Save scenarios, compare side-by-side, export results into committee packs",
      ],
    },
  ];
  fs2.forEach((f, i) => {
    const x = 0.5 + i * 4.55, y = 1.6, w = 4.4, h = 3.3;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h: 0.08, fill: { color: C.gold }, line: { color: C.gold, width: 0 },
    });
    s.addImage({ data: f.icon, x: x + 0.3, y: y + 0.3, w: 0.55, h: 0.55 });
    s.addText(f.title, {
      x: x + 1.0, y: y + 0.32, w: w - 1.15, h: 0.5,
      fontSize: 18, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
    });
    s.addText(
      f.bullets.map((b, j) => ({
        text: b,
        options: { bullet: true, color: C.bodyText, breakLine: j < f.bullets.length - 1 },
      })),
      {
        x: x + 0.3, y: y + 1.0, w: w - 0.5, h: h - 1.1,
        fontSize: 12, fontFace: "Calibri", paraSpaceAfter: 18,
      }
    );
  });

  s.addText("From daily situational awareness to board-grade what-if analysis — same platform.", {
    x: 0.5, y: 5.3, w: 9, h: 0.3,
    fontSize: 11, fontFace: "Calibri", color: C.subtle, align: "center", italic: true, margin: 0,
  });

  // ============================================================
  // 9 ─ FEATURE GRID — everything else (compact reference)
  // ============================================================
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "FEATURE OVERVIEW", "Full functional surface");

  const grid = [
    { icon: I.barchart, title: "Dashboards & KRIs",  body: "Posture at a glance with drill-down" },
    { icon: I.search,   title: "Risk dossier",        body: "Source · timeline · linked risks · actions" },
    { icon: I.bell,     title: "Alerts & SLAs",       body: "Multi-channel routing with ownership" },
    { icon: I.eye,      title: "Watchlists",          body: "Per-user + team-shared focus sets" },
    { icon: I.layer,    title: "Daily digest",        body: "AI-curated, watchlist-personalised" },
    { icon: I.scroll,   title: "Regulatory tracker",  body: "Consultations, deadlines, evidence" },
    { icon: I.users,    title: "Model & input governance", body: "SR 11-7-aligned workflows" },
    { icon: I.cogsAccent, title: "Pipeline operator", body: "Source health, retries, replay" },
    { icon: I.db,       title: "Audit log",            body: "Who did what, when — append-only" },
  ];
  grid.forEach((g, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 0.5 + col * 3.05, y = 1.6 + row * 1.25, w = 2.95, h = 1.1;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    s.addImage({ data: g.icon, x: x + 0.2, y: y + 0.32, w: 0.45, h: 0.45 });
    s.addText(g.title, {
      x: x + 0.8, y: y + 0.18, w: w - 0.95, h: 0.35,
      fontSize: 12, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
    });
    s.addText(g.body, {
      x: x + 0.8, y: y + 0.5, w: w - 0.95, h: 0.55,
      fontSize: 10, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // ============================================================
  // 10 ─ BUILT FOR ABSA / SA MARKET
  // ============================================================
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "BUILT FOR THIS MARKET", "Calibrated to ABSA's regulatory + geographic reality");

  // Left column: Coverage (3 sub-blocks)
  s.addText("Coverage", {
    x: 0.5, y: 1.55, w: 4.4, h: 0.35,
    fontSize: 14, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
  });

  const coverage = [
    { label: "Regulatory", body: "SARB · BIS · ECB · FSB · Basel · FSCA · SARS · National Treasury" },
    { label: "Local & Pan-African", body: "ABSA News · SABRIC · AfDB · pan-African banking · POPIA" },
    { label: "Threat & Climate", body: "SA banking fraud · cyber threats · just-energy-transition · ZAR FX · SA credit risk" },
  ];
  coverage.forEach((c, i) => {
    const x = 0.5, y = 1.95 + i * 1.0, w = 4.4, h = 0.85;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: 0.08, h, fill: { color: C.accent }, line: { color: C.accent, width: 0 },
    });
    s.addText(c.label, {
      x: x + 0.25, y: y + 0.1, w: w - 0.4, h: 0.3,
      fontSize: 12, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
    });
    s.addText(c.body, {
      x: x + 0.25, y: y + 0.42, w: w - 0.4, h: 0.4,
      fontSize: 10, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // Right column: Compliance & Context callouts
  s.addText("Compliance & context", {
    x: 5.1, y: 1.55, w: 4.4, h: 0.35,
    fontSize: 14, fontFace: "Trebuchet MS", bold: true, color: C.darkText, margin: 0,
  });

  const compliance = [
    { num: "12", label: "African countries in ABSA's footprint, all surfaced via the region filter" },
    { num: "8",  label: "Risk categories — credit · fraud · market · operational · model · regulatory · climate · cyber" },
    { num: "2026", label: "Compliance horizon — SARB AI paper (July) + FATF re-evaluation (mid-year)" },
  ];
  compliance.forEach((c, i) => {
    const x = 5.1, y = 1.95 + i * 1.0, w = 4.4, h = 0.85;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    s.addText(c.num, {
      x: x + 0.15, y: y + 0.1, w: 1.3, h: 0.7,
      fontSize: 24, fontFace: "Trebuchet MS", bold: true, color: C.navy,
      align: "center", valign: "middle", margin: 0,
    });
    s.addText(c.label, {
      x: x + 1.5, y: y + 0.1, w: w - 1.65, h: 0.7,
      fontSize: 10.5, fontFace: "Calibri", color: C.bodyText, valign: "middle", margin: 0,
    });
  });

  // ============================================================
  // 11 ─ ROADMAP
  // ============================================================
  s = pres.addSlide();
  s.background = { color: C.white };
  addSlideHeader(s, "ROADMAP", "From in-place today to embedded in workflow");

  const phases = [
    {
      label: "Today", colour: C.green,
      items: [
        "20 frontend pages live: dashboard, risk dossier, briefing, graph, copilot, macro shock, governance",
        "34 sources ingested on cadence; 4-agent LangGraph orchestrator running",
        "Audit log + source traceability across the platform",
      ],
    },
    {
      label: "Next quarter", colour: C.gold,
      items: [
        "SSO (SAML/OIDC), team watchlists, alert SLAs + ownership",
        "Notification adapters: Slack, Teams, email digest",
        "Phase-12 risk subcategories surfaced in UI; deadline burn-down on dashboard",
      ],
    },
    {
      label: "Quarter +2", colour: C.accent,
      items: [
        "Additional what-if scenarios (credit · fraud · cyber) sharing the macro-shock UI",
        "ABSA-tenant data partitioning + hosted deployment story",
        "Automated regulator-evidence packs (SR 11-7, POPIA) on demand",
      ],
    },
  ];
  phases.forEach((p, i) => {
    const x = 0.5 + i * 3.05, y = 1.6, w = 2.95, h = 3.7;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h, fill: { color: C.cardBg },
      line: { color: C.cardBorder, width: 0.75 }, shadow: cardSh(),
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h: 0.4, fill: { color: p.colour }, line: { color: p.colour, width: 0 },
    });
    s.addText(p.label, {
      x, y: y + 0.05, w, h: 0.3,
      fontSize: 13, fontFace: "Trebuchet MS", bold: true, color: C.white,
      align: "center", margin: 0,
    });
    s.addText(
      p.items.map((it, j) => ({
        text: it,
        options: { bullet: true, color: C.bodyText, breakLine: j < p.items.length - 1 },
      })),
      {
        x: x + 0.2, y: y + 0.6, w: w - 0.35, h: h - 0.75,
        fontSize: 10.5, fontFace: "Calibri", paraSpaceAfter: 8,
      }
    );
  });

  // ============================================================
  // 12 ─ CLOSING / NEXT STEPS
  // ============================================================
  s = pres.addSlide();
  s.background = { color: C.deepNavy };

  s.addImage({ data: I.shield, x: 4.5, y: 0.6, w: 1, h: 1 });

  s.addText("From signal to action", {
    x: 0.5, y: 1.85, w: 9, h: 0.7,
    fontSize: 36, fontFace: "Trebuchet MS", bold: true, color: C.white,
    align: "center", margin: 0,
  });
  s.addText("In weeks, not quarters.", {
    x: 0.5, y: 2.55, w: 9, h: 0.4,
    fontSize: 16, fontFace: "Calibri", italic: true, color: C.ice,
    align: "center", margin: 0,
  });

  s.addShape(pres.shapes.LINE, {
    x: 4, y: 3.15, w: 2, h: 0,
    line: { color: C.accent, width: 2 },
  });

  // Three "next steps" cards
  const nexts = [
    { title: "Pilot scoping", body: "30-day pilot on a single risk category (suggest fraud or regulatory) with weekly reviews." },
    { title: "Tenant setup", body: "Provision an ABSA-only environment, ingest internal incident feeds, configure region defaults." },
    { title: "Workflow embed", body: "Wire alerts into existing GRC tooling; publish daily briefing into Microsoft Teams." },
  ];
  nexts.forEach((n, i) => {
    const x = 0.5 + i * 3.05, y = 3.5, w = 2.95, h = 1.7;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w, h,
      fill: { color: C.navy }, line: { color: C.accent, width: 0.75 },
    });
    s.addText(n.title, {
      x: x + 0.2, y: y + 0.18, w: w - 0.4, h: 0.4,
      fontSize: 14, fontFace: "Trebuchet MS", bold: true, color: C.white, margin: 0,
    });
    s.addText(n.body, {
      x: x + 0.2, y: y + 0.62, w: w - 0.4, h: 1.0,
      fontSize: 10.5, fontFace: "Calibri", color: C.ice, margin: 0,
    });
  });

  s.addText("Risk Nexus · Solution Overview · April 2026", {
    x: 0.5, y: 5.35, w: 9, h: 0.25,
    fontSize: 9, fontFace: "Calibri", color: C.ice, align: "center", margin: 0,
  });

  // ─── Save ───────────────────────────────────────────────────────
  await pres.writeFile({ fileName: "Risk_Nexus_Solution_Overview.pptx" });
  console.log("WROTE: Risk_Nexus_Solution_Overview.pptx");
}

buildDeck().catch((err) => { console.error(err); process.exit(1); });

const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");

const { FaShieldAlt, FaBrain, FaBolt, FaChartLine, FaExclamationTriangle, FaRocket, FaCogs, FaCheckCircle, FaEye, FaClock, FaGlobe, FaDatabase, FaServer, FaLock, FaNetworkWired, FaLayerGroup, FaSync, FaFilter, FaProjectDiagram, FaStream, FaHistory, FaTrashAlt } = require("react-icons/fa");

// --- Color Palette: Ocean Gradient ---
const C = {
  deep: "0A1628",
  navy: "0F2744",
  teal: "065A82",
  mid: "1C7293",
  light: "21295C",
  white: "FFFFFF",
  accent: "00B4D8",
  accentDark: "0096B7",
  gold: "FFB703",
  red: "E74C3C",
  green: "06D6A0",
  muted: "7B96B5",
  lightBg: "F0F7FA",
  cardBg: "F5F9FC",
  bodyText: "2C3E50",
  darkText: "0A1628",
  codeBg: "1B2838",
};

function renderIconSvg(IconComponent, color = "#FFFFFF", size = 256) {
  return ReactDOMServer.renderToStaticMarkup(
    React.createElement(IconComponent, { color, size: String(size) })
  );
}

async function iconToBase64Png(IconComponent, color, size = 256) {
  const svg = renderIconSvg(IconComponent, `#${color}`, size);
  const pngBuffer = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + pngBuffer.toString("base64");
}

const makeShadow = () => ({ type: "outer", blur: 6, offset: 2, angle: 135, color: "000000", opacity: 0.1 });

async function buildDeck() {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_16x9";
  pres.author = "AI Risk Intelligence Platform";
  pres.title = "AI Risk Intelligence Platform - Technical Architecture";

  // Pre-render icons
  const I = {
    shield: await iconToBase64Png(FaShieldAlt, C.white),
    brain: await iconToBase64Png(FaBrain, C.white),
    bolt: await iconToBase64Png(FaBolt, C.white),
    chart: await iconToBase64Png(FaChartLine, C.white),
    cogs: await iconToBase64Png(FaCogs, C.white),
    server: await iconToBase64Png(FaServer, C.white),
    lock: await iconToBase64Png(FaLock, C.white),
    network: await iconToBase64Png(FaNetworkWired, C.white),
    layers: await iconToBase64Png(FaLayerGroup, C.white),
    sync: await iconToBase64Png(FaSync, C.white),
    filter: await iconToBase64Png(FaFilter, C.white),
    graph: await iconToBase64Png(FaProjectDiagram, C.white),
    stream: await iconToBase64Png(FaStream, C.white),
    history: await iconToBase64Png(FaHistory, C.white),
    trash: await iconToBase64Png(FaTrashAlt, C.white),
    db: await iconToBase64Png(FaDatabase, C.white),
    eye: await iconToBase64Png(FaEye, C.white),
    warning: await iconToBase64Png(FaExclamationTriangle, C.white),
    check: await iconToBase64Png(FaCheckCircle, C.white),
    globe: await iconToBase64Png(FaGlobe, C.white),
    // Accent versions
    brainA: await iconToBase64Png(FaBrain, C.accent),
    dbA: await iconToBase64Png(FaDatabase, C.accent),
    cogsA: await iconToBase64Png(FaCogs, C.accent),
    chartA: await iconToBase64Png(FaChartLine, C.accent),
    serverA: await iconToBase64Png(FaServer, C.accent),
    lockA: await iconToBase64Png(FaLock, C.accent),
    networkA: await iconToBase64Png(FaNetworkWired, C.accent),
    streamA: await iconToBase64Png(FaStream, C.accent),
    syncA: await iconToBase64Png(FaSync, C.accent),
    filterA: await iconToBase64Png(FaFilter, C.accent),
    graphA: await iconToBase64Png(FaProjectDiagram, C.accent),
    layersA: await iconToBase64Png(FaLayerGroup, C.accent),
    historyA: await iconToBase64Png(FaHistory, C.accent),
    trashA: await iconToBase64Png(FaTrashAlt, C.accent),
    shieldA: await iconToBase64Png(FaShieldAlt, C.accent),
    eyeA: await iconToBase64Png(FaEye, C.accent),
    warningA: await iconToBase64Png(FaExclamationTriangle, C.gold),
    checkA: await iconToBase64Png(FaCheckCircle, C.green),
    boltA: await iconToBase64Png(FaBolt, C.accent),
    globeA: await iconToBase64Png(FaGlobe, C.accent),
  };

  // Helper: section header bar
  function addHeader(sl, title) {
    sl.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.accent } });
    sl.addText(title, {
      x: 0.7, y: 0.25, w: 8, h: 0.65,
      fontSize: 30, fontFace: "Trebuchet MS", bold: true, color: C.navy, margin: 0,
    });
  }

  // ============================================================
  // SLIDE 1: Title
  // ============================================================
  let slide = pres.addSlide();
  slide.background = { color: C.deep };
  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.accent } });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 5.565, w: 10, h: 0.06, fill: { color: C.accent } });

  slide.addImage({ data: I.cogs, x: 4.5, y: 0.6, w: 1, h: 1 });

  slide.addText("AI Risk Intelligence Platform", {
    x: 0.8, y: 1.8, w: 8.4, h: 1,
    fontSize: 36, fontFace: "Trebuchet MS", bold: true, color: C.white, align: "center", margin: 0,
  });
  slide.addText("Technical Architecture & System Design", {
    x: 1.5, y: 2.8, w: 7, h: 0.5,
    fontSize: 19, fontFace: "Calibri", color: C.muted, align: "center", margin: 0,
  });
  slide.addShape(pres.shapes.LINE, { x: 3.5, y: 3.5, w: 3, h: 0, line: { color: C.accent, width: 2 } });
  slide.addText("DETAILED TECHNICAL DECK", {
    x: 2, y: 3.8, w: 6, h: 0.5,
    fontSize: 14, fontFace: "Calibri", color: C.muted, align: "center", charSpacing: 4, margin: 0,
  });
  slide.addText("April 2026", {
    x: 7, y: 5.1, w: 2.5, h: 0.4,
    fontSize: 11, fontFace: "Calibri", color: C.muted, align: "right", margin: 0,
  });

  // ============================================================
  // SLIDE 2: System Architecture Overview
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "System Architecture");

  slide.addText("Multi-layer architecture with async processing, AI agents, and real-time dashboards", {
    x: 0.7, y: 0.9, w: 8.6, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // Architecture layers - stacked horizontal bars
  const layers = [
    { label: "Frontend", tech: "Next.js 15 + React 19 + Tailwind + shadcn/ui + Zustand", color: "0891B2", icon: I.eye },
    { label: "API Layer", tech: "FastAPI (async) + SSE Streaming + JWT Auth", color: "0E7490", icon: I.server },
    { label: "AI Pipeline", tech: "LangGraph Orchestrator + Multi-Agent LLM (GPT-4o)", color: "155E75", icon: I.brain },
    { label: "Task Queue", tech: "Celery + Redis + Beat Scheduler (10 registered tasks)", color: "164E63", icon: I.sync },
    { label: "Data Stores", tech: "PostgreSQL + Neo4j (Graph) + Qdrant (Vectors) + Redis (Cache)", color: "1E3A5F", icon: I.db },
  ];

  layers.forEach((l, i) => {
    const ly = 1.5 + i * 0.78;
    slide.addShape(pres.shapes.RECTANGLE, {
      x: 0.7, y: ly, w: 8.6, h: 0.65,
      fill: { color: l.color },
      shadow: makeShadow(),
    });
    slide.addImage({ data: l.icon, x: 0.9, y: ly + 0.1, w: 0.4, h: 0.4 });
    slide.addText(l.label, {
      x: 1.5, y: ly, w: 2.0, h: 0.65,
      fontSize: 14, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
    });
    slide.addText(l.tech, {
      x: 3.5, y: ly, w: 5.6, h: 0.65,
      fontSize: 11.5, fontFace: "Calibri", color: "D0E8F0", valign: "middle", margin: 0,
    });
  });

  // Arrows between layers
  for (let i = 0; i < 4; i++) {
    slide.addText("\u25BC", {
      x: 4.8, y: 1.5 + (i + 1) * 0.78 - 0.2, w: 0.4, h: 0.2,
      fontSize: 10, color: C.accent, align: "center", margin: 0,
    });
  }

  // ============================================================
  // SLIDE 3: Full System Architecture Diagram
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.deep };
  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.accent } });
  slide.addText("System Architecture Diagram", {
    x: 0.4, y: 0.15, w: 6, h: 0.5,
    fontSize: 22, fontFace: "Trebuchet MS", bold: true, color: C.white, margin: 0,
  });

  // --- Helper for diagram boxes ---
  function dBox(sl, x, y, w, h, label, color, iconData, fontSize) {
    sl.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color }, shadow: makeShadow() });
    if (iconData) {
      sl.addImage({ data: iconData, x: x + 0.08, y: y + (h/2 - 0.15), w: 0.3, h: 0.3 });
      sl.addText(label, {
        x: x + 0.42, y, w: w - 0.5, h,
        fontSize: fontSize || 9, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
      });
    } else {
      sl.addText(label, {
        x, y, w, h,
        fontSize: fontSize || 9, fontFace: "Calibri", bold: true, color: C.white, align: "center", valign: "middle", margin: 0,
      });
    }
  }

  function dArrow(sl, x, y, dir, len) {
    if (dir === "down") {
      sl.addShape(pres.shapes.LINE, { x, y, w: 0, h: len, line: { color: C.accent, width: 1.5 } });
      sl.addText("\u25BC", { x: x - 0.1, y: y + len - 0.15, w: 0.2, h: 0.15, fontSize: 8, color: C.accent, align: "center", margin: 0 });
    } else if (dir === "right") {
      sl.addShape(pres.shapes.LINE, { x, y, w: len, h: 0, line: { color: C.accent, width: 1.5 } });
      sl.addText("\u25B6", { x: x + len - 0.12, y: y - 0.08, w: 0.15, h: 0.15, fontSize: 8, color: C.accent, align: "center", margin: 0 });
    } else if (dir === "left") {
      sl.addShape(pres.shapes.LINE, { x, y, w: len, h: 0, line: { color: C.accent, width: 1.5 } });
      sl.addText("\u25C0", { x: x - 0.03, y: y - 0.08, w: 0.15, h: 0.15, fontSize: 8, color: C.accent, align: "center", margin: 0 });
    }
  }

  // ---- ROW 1: External Sources (top) ----
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.3, y: 0.72, w: 9.4, h: 0.55, fill: { color: "0D1F33" } });
  slide.addText("EXTERNAL SOURCES", {
    x: 0.4, y: 0.72, w: 1.8, h: 0.55,
    fontSize: 8, fontFace: "Calibri", bold: true, color: C.muted, valign: "middle", margin: 0,
  });
  const extSources = [
    { label: "BIS RSS", x: 2.3 },
    { label: "ECB RSS", x: 3.35 },
    { label: "Reuters RSS", x: 4.4 },
    { label: "SARB RSS", x: 5.45 },
    { label: "FATF RSS", x: 6.5 },
    { label: "NewsAPI", x: 7.55 },
    { label: "CSV Upload", x: 8.6 },
  ];
  extSources.forEach(s => {
    dBox(slide, s.x, 0.78, 0.95, 0.4, s.label, C.teal, null, 7.5);
  });

  // Arrows down from sources to ingestion
  [2.77, 3.82, 4.87, 5.92, 6.97, 8.02, 9.07].forEach(ax => {
    dArrow(slide, ax, 1.18, "down", 0.22);
  });

  // ---- ROW 2: Ingestion Layer ----
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.3, y: 1.42, w: 9.4, h: 0.85, fill: { color: "0D1F33" } });
  slide.addText("INGESTION\nLAYER", {
    x: 0.4, y: 1.42, w: 1.0, h: 0.85,
    fontSize: 8, fontFace: "Calibri", bold: true, color: C.muted, valign: "middle", margin: 0,
  });
  dBox(slide, 1.5, 1.5, 1.7, 0.65, "RSS Fetcher", "155E75", I.globe, 9);
  dBox(slide, 3.4, 1.5, 1.7, 0.65, "NewsAPI Fetcher", "155E75", I.stream, 9);
  dBox(slide, 5.3, 1.5, 1.7, 0.65, "Upload Handler", "155E75", I.layers, 9);

  // Dedup box
  dBox(slide, 7.3, 1.5, 2.3, 0.65, "Dedup Engine\nHash + Semantic", "164E63", I.filter, 8);

  // Arrow from fetchers to dedup
  dArrow(slide, 3.2, 1.83, "right", 0.2);
  dArrow(slide, 5.1, 1.83, "right", 0.2);
  dArrow(slide, 7.0, 1.83, "right", 0.3);

  // Arrow down from ingestion to signal store
  dArrow(slide, 5.0, 2.27, "down", 0.25);

  // ---- ROW 3: Processing Layer (center - the core) ----
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.3, y: 2.55, w: 9.4, h: 1.5, fill: { color: "0D1F33" } });
  slide.addText("PROCESSING\nCORE", {
    x: 0.4, y: 2.55, w: 1.0, h: 1.5,
    fontSize: 8, fontFace: "Calibri", bold: true, color: C.muted, valign: "middle", margin: 0,
  });

  // Raw signals store
  dBox(slide, 1.5, 2.65, 1.5, 0.55, "RawSignal\nQueue (438)", "0E7490", I.db, 8);

  // Arrow to Celery
  dArrow(slide, 3.0, 2.93, "right", 0.3);

  // Celery worker
  dBox(slide, 3.4, 2.65, 1.5, 0.55, "Celery Worker\n(10 tasks)", "155E75", I.sync, 8);

  // Arrow to LangGraph
  dArrow(slide, 4.9, 2.93, "right", 0.3);

  // LangGraph orchestrator (bigger, central)
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.3, y: 2.6, w: 2.2, h: 1.35, fill: { color: C.teal }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.3, y: 2.6, w: 2.2, h: 0.05, fill: { color: C.accent } });
  slide.addImage({ data: I.brain, x: 5.45, y: 2.72, w: 0.35, h: 0.35 });
  slide.addText("LangGraph\nOrchestrator", {
    x: 5.85, y: 2.68, w: 1.5, h: 0.45,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.white, margin: 0,
  });
  slide.addText([
    { text: "Multi-Agent Routing", options: { breakLine: true } },
    { text: "Severity Scoring", options: { breakLine: true } },
    { text: "Recency Weighting", options: { breakLine: true } },
    { text: "Entity Extraction", options: {} },
  ], {
    x: 5.45, y: 3.18, w: 1.9, h: 0.7,
    fontSize: 7, fontFace: "Calibri", color: "A0D0E0", margin: 0,
  });

  // Arrow from LangGraph to output
  dArrow(slide, 7.5, 3.25, "right", 0.4);

  // Risk Item output
  dBox(slide, 7.95, 2.65, 1.65, 0.55, "RiskItem\nCreation", "0E7490", I.check, 8);

  // Side effects below RiskItem
  dBox(slide, 7.95, 3.35, 1.65, 0.55, "Alert Gen\n+ KRI Recalc", "164E63", I.warning, 8);

  // Arrow from RiskItem to side effects
  dArrow(slide, 8.77, 3.2, "down", 0.15);

  // ---- ROW 4: Data Stores ----
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.3, y: 4.1, w: 9.4, h: 0.75, fill: { color: "0D1F33" } });
  slide.addText("DATA\nSTORES", {
    x: 0.4, y: 4.1, w: 1.0, h: 0.75,
    fontSize: 8, fontFace: "Calibri", bold: true, color: C.muted, valign: "middle", margin: 0,
  });

  dBox(slide, 1.5, 4.18, 2.0, 0.55, "PostgreSQL\nRisks, Alerts, Users, KRI", C.navy, I.db, 7.5);
  dBox(slide, 3.7, 4.18, 1.8, 0.55, "Neo4j\nKnowledge Graph", "1A3350", I.graph, 7.5);
  dBox(slide, 5.7, 4.18, 1.8, 0.55, "Qdrant\nVector Embeddings", "1A3350", I.layers, 7.5);
  dBox(slide, 7.7, 4.18, 1.9, 0.55, "Redis\nBroker + Cache", "1A3350", I.bolt, 7.5);

  // Arrows down from processing to stores
  dArrow(slide, 2.25, 3.93, "down", 0.25);
  dArrow(slide, 4.6, 3.93, "down", 0.25);
  dArrow(slide, 6.6, 3.93, "down", 0.25);
  dArrow(slide, 8.65, 3.93, "down", 0.25);

  // Connecting lines from LangGraph down to stores
  slide.addShape(pres.shapes.LINE, { x: 6.4, y: 3.95, w: 0, h: 0.23, line: { color: "2A5A70", width: 1, dashType: "dash" } });

  // ---- ROW 5: API + Frontend ----
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.3, y: 4.9, w: 9.4, h: 0.65, fill: { color: "0D1F33" } });
  slide.addText("PRESENTATION\nLAYER", {
    x: 0.4, y: 4.9, w: 1.0, h: 0.65,
    fontSize: 8, fontFace: "Calibri", bold: true, color: C.muted, valign: "middle", margin: 0,
  });

  dBox(slide, 1.5, 4.95, 2.2, 0.5, "FastAPI + JWT Auth\n22 route modules", "155E75", I.server, 8);

  // Arrow from API to frontend
  dArrow(slide, 3.7, 5.2, "right", 0.3);

  dBox(slide, 4.1, 4.95, 2.4, 0.5, "Next.js 15 + React 19\nTailwind + shadcn/ui", "0E7490", I.eye, 8);

  // Frontend pages
  const fePages = ["Dashboard", "Risks", "Alerts", "Copilot", "KRI", "Scenarios"];
  fePages.forEach((pg, i) => {
    dBox(slide, 6.7 + (i % 3) * 1.05, 4.95 + Math.floor(i / 3) * 0.26, 0.95, 0.22, pg, "164E63", null, 7);
  });

  // Arrows from stores up to API
  dArrow(slide, 2.5, 4.73, "down", 0.22);

  // Celery Beat label on the side
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.3, y: 4.1, w: 0.06, h: 1.45, fill: { color: C.gold } });

  // Beat scheduler annotation
  slide.addText("Celery Beat Scheduler", {
    x: 0.06, y: 4.4, w: 0.3, h: 1.0,
    fontSize: 6.5, fontFace: "Calibri", bold: true, color: C.gold, rotate: 270, margin: 0,
  });

  // ============================================================
  // SLIDE 4: Data Ingestion Pipeline
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "Data Ingestion Pipeline");

  slide.addText("Automated signal collection from diverse sources with deduplication and age filtering", {
    x: 0.7, y: 0.9, w: 8.6, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // Source types - left column
  slide.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.5, w: 2.8, h: 3.6,
    fill: { color: C.lightBg },
    shadow: makeShadow(),
  });
  slide.addText("Data Sources (34)", {
    x: 0.5, y: 1.5, w: 2.8, h: 0.45,
    fontSize: 13, fontFace: "Calibri", bold: true, color: C.white, align: "center", valign: "middle",
    fill: { color: C.teal }, margin: 0,
  });

  const sources = [
    "BIS (Bank for Int'l Settlements)",
    "ECB (European Central Bank)",
    "Reuters Financial RSS",
    "SARB (South African Reserve Bank)",
    "FATF (Financial Action Task Force)",
    "NewsAPI (Multi-keyword)",
    "Custom RSS feeds",
    "CSV/File uploads",
  ];
  sources.forEach((s, i) => {
    slide.addText(s, {
      x: 0.7, y: 2.1 + i * 0.36, w: 2.4, h: 0.32,
      fontSize: 10, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // Processing steps - middle
  slide.addText("\u25B6", {
    x: 3.4, y: 2.8, w: 0.4, h: 0.4,
    fontSize: 24, color: C.accent, align: "center", valign: "middle", margin: 0,
  });

  slide.addShape(pres.shapes.RECTANGLE, {
    x: 3.9, y: 1.5, w: 2.6, h: 3.6,
    fill: { color: C.lightBg },
    shadow: makeShadow(),
  });
  slide.addText("Ingestion Filters", {
    x: 3.9, y: 1.5, w: 2.6, h: 0.45,
    fontSize: 13, fontFace: "Calibri", bold: true, color: C.white, align: "center", valign: "middle",
    fill: { color: C.mid }, margin: 0,
  });

  const filters = [
    { label: "Content Hash Dedup", desc: "SHA-256 exact match" },
    { label: "Semantic Dedup", desc: "Qdrant cosine > 0.92" },
    { label: "Age Gate", desc: "Reject if > 90 days old" },
    { label: "Published Date Parse", desc: "Extract before insert" },
    { label: "Source Tracking", desc: "Link to DataSource record" },
  ];
  filters.forEach((f, i) => {
    slide.addText(f.label, {
      x: 4.1, y: 2.1 + i * 0.55, w: 2.2, h: 0.25,
      fontSize: 10.5, fontFace: "Calibri", bold: true, color: C.teal, margin: 0,
    });
    slide.addText(f.desc, {
      x: 4.1, y: 2.35 + i * 0.55, w: 2.2, h: 0.2,
      fontSize: 9, fontFace: "Calibri", color: C.muted, margin: 0,
    });
  });

  // Output - right column
  slide.addText("\u25B6", {
    x: 6.6, y: 2.8, w: 0.4, h: 0.4,
    fontSize: 24, color: C.accent, align: "center", valign: "middle", margin: 0,
  });

  slide.addShape(pres.shapes.RECTANGLE, {
    x: 7.0, y: 1.5, w: 2.5, h: 3.6,
    fill: { color: C.lightBg },
    shadow: makeShadow(),
  });
  slide.addText("RawSignal Record", {
    x: 7.0, y: 1.5, w: 2.5, h: 0.45,
    fontSize: 13, fontFace: "Calibri", bold: true, color: C.white, align: "center", valign: "middle",
    fill: { color: C.teal }, margin: 0,
  });
  const fields = ["title", "content", "source (enum)", "source_url", "published_at", "content_hash", "metadata_json", "is_processed"];
  fields.forEach((f, i) => {
    slide.addText(f, {
      x: 7.2, y: 2.1 + i * 0.36, w: 2.1, h: 0.32,
      fontSize: 10, fontFace: "Consolas", color: C.bodyText, margin: 0,
    });
  });

  // Schedule info
  slide.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 5.25, w: 9.0, h: 0.3,
    fill: { color: C.deep },
  });
  slide.addText("Celery Beat: RSS every 30 min  |  NewsAPI every 60 min  |  Processing every 10 min  |  Newest signals first", {
    x: 0.5, y: 5.25, w: 9.0, h: 0.3,
    fontSize: 9.5, fontFace: "Calibri", color: C.accent, align: "center", valign: "middle", margin: 0,
  });

  // ============================================================
  // SLIDE 4: AI Processing Pipeline
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "AI Processing Pipeline");

  slide.addText("LangGraph-based orchestrator with multi-agent analysis for comprehensive risk extraction", {
    x: 0.7, y: 0.9, w: 8.6, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // Pipeline flow - horizontal steps
  const steps = [
    { title: "RawSignal\nInput", sub: "Newest first\n(COALESCE sort)", color: C.teal },
    { title: "LangGraph\nOrchestrator", sub: "Route to agents\nby complexity", color: "0E7490" },
    { title: "Agent\nAnalysis", sub: "GPT-4o extraction\nmulti/single path", color: "155E75" },
    { title: "Severity\nScoring", sub: "Recency modifier\n(+1 to -2)", color: "164E63" },
    { title: "RiskItem\nCreation", sub: "Category, entities\ndomain impacts", color: C.navy },
  ];

  steps.forEach((s, i) => {
    const sx = 0.35 + i * 1.95;
    slide.addShape(pres.shapes.RECTANGLE, {
      x: sx, y: 1.5, w: 1.7, h: 1.7,
      fill: { color: s.color },
      shadow: makeShadow(),
    });
    slide.addText(s.title, {
      x: sx + 0.1, y: 1.6, w: 1.5, h: 0.7,
      fontSize: 12, fontFace: "Calibri", bold: true, color: C.white, align: "center", valign: "middle", margin: 0,
    });
    slide.addText(s.sub, {
      x: sx + 0.1, y: 2.4, w: 1.5, h: 0.7,
      fontSize: 9, fontFace: "Calibri", color: "B0D0E0", align: "center", valign: "top", margin: 0,
    });
    if (i < 4) {
      slide.addText("\u25B6", {
        x: sx + 1.7, y: 2.0, w: 0.25, h: 0.4,
        fontSize: 14, color: C.accent, align: "center", valign: "middle", margin: 0,
      });
    }
  });

  // Recency modifier detail box
  slide.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 3.55, w: 9.0, h: 1.8,
    fill: { color: C.codeBg },
    shadow: makeShadow(),
  });
  slide.addText("Recency-Weighted Severity Scoring", {
    x: 0.7, y: 3.65, w: 4.0, h: 0.35,
    fontSize: 13, fontFace: "Calibri", bold: true, color: C.accent, margin: 0,
  });
  const recencyRows = [
    ["Signal Age", "Modifier", "Effect"],
    ["\u2264 2 days", "+1", "Breaking news boost"],
    ["3-30 days", "0", "Normal scoring"],
    ["31-60 days", "-1", "Aging penalty"],
    ["> 60 days", "-2", "Stale signal"],
  ];
  slide.addTable(recencyRows, {
    x: 0.7, y: 4.05, w: 3.8,
    colW: [1.4, 0.9, 1.5],
    border: { pt: 0.5, color: "2A3A4A" },
    rowH: 0.27,
    fontSize: 10, fontFace: "Calibri", color: "B0D0E0",
    autoPage: false,
  });

  // Side effects
  slide.addText("Post-Processing Side Effects", {
    x: 5.2, y: 3.65, w: 4.0, h: 0.35,
    fontSize: 13, fontFace: "Calibri", bold: true, color: C.accent, margin: 0,
  });
  const sideEffects = [
    "Alert creation (severity \u2265 threshold)",
    "Entity extraction (NER)",
    "Domain impact scoring (5 domains)",
    "Regulation mapping (15 regs)",
    "Qdrant vector embedding storage",
    "Neo4j knowledge graph update",
    "Auto KRI recalculation",
  ];
  sideEffects.forEach((s, i) => {
    slide.addText("\u2022  " + s, {
      x: 5.4, y: 4.1 + i * 0.25, w: 3.8, h: 0.22,
      fontSize: 10, fontFace: "Calibri", color: "B0D0E0", margin: 0,
    });
  });

  // ============================================================
  // DEEP DIVE A: Signal Classification & Agent Routing
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "Deep Dive: Signal Classification & Routing");

  slide.addText("LLM classifier analyzes each signal and routes to one or more specialist agents for parallel analysis", {
    x: 0.7, y: 0.9, w: 8.6, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // Left: Classification logic
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.5, w: 4.3, h: 3.8, fill: { color: C.lightBg }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.5, w: 4.3, h: 0.45, fill: { color: C.teal } });
  slide.addImage({ data: I.brain, x: 0.65, y: 1.55, w: 0.3, h: 0.3 });
  slide.addText("Classification Prompt", {
    x: 1.0, y: 1.5, w: 3.6, h: 0.45,
    fontSize: 13, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });

  slide.addText("The CLASSIFY_SIGNAL_PROMPT sends the signal title + content to GPT-4o, which returns:", {
    x: 0.7, y: 2.1, w: 3.9, h: 0.4,
    fontSize: 10, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  const classifyOutputs = [
    { label: "selected_agents", desc: "Array of 1+ agents to route to" },
    { label: "routing_reason", desc: "Why each agent was selected" },
    { label: "complexity", desc: "\"simple\" (1 agent) or \"complex\" (multi)" },
    { label: "urgency", desc: "\"immediate\", \"24h\", \"48h\", \"monitor\"" },
  ];
  classifyOutputs.forEach((co, i) => {
    slide.addText(co.label, {
      x: 0.7, y: 2.55 + i * 0.5, w: 3.9, h: 0.22,
      fontSize: 10.5, fontFace: "Consolas", bold: true, color: C.teal, margin: 0,
    });
    slide.addText(co.desc, {
      x: 0.7, y: 2.77 + i * 0.5, w: 3.9, h: 0.22,
      fontSize: 9.5, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  slide.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: 4.65, w: 3.9, h: 0.5, fill: { color: C.codeBg } });
  slide.addText("Multi-agent: All matching agents run in parallel, then results are aggregated by LLM", {
    x: 0.8, y: 4.65, w: 3.7, h: 0.5,
    fontSize: 9, fontFace: "Calibri", italic: true, color: C.accent, valign: "middle", margin: 0,
  });

  // Right: 4 Agent cards
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.2, y: 1.5, w: 4.3, h: 3.8, fill: { color: C.lightBg }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.2, y: 1.5, w: 4.3, h: 0.45, fill: { color: "155E75" } });
  slide.addImage({ data: I.network, x: 5.35, y: 1.55, w: 0.3, h: 0.3 });
  slide.addText("Specialist Agents (4)", {
    x: 5.7, y: 1.5, w: 3.6, h: 0.45,
    fontSize: 13, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });

  const agents = [
    { name: "news_analyst", scope: "General financial news, market risks, regulatory announcements", output: "Category, severity, entities, sentiment, summary" },
    { name: "regulatory_analyst", scope: "Compliance changes, fines, Basel/Solvency updates, sanctions", output: "Regulatory classification, affected jurisdictions, deadlines" },
    { name: "fraud_analyst", scope: "Financial crime, AML/KYC violations, money laundering, synthetic ID", output: "Fraud typology, threat vectors, affected products" },
    { name: "internal_risk_analyst", scope: "Internal data, model validation, operational risk signals", output: "Operational impact, control gaps, remediation urgency" },
  ];
  agents.forEach((ag, i) => {
    const ay = 2.1 + i * 0.78;
    slide.addShape(pres.shapes.RECTANGLE, { x: 5.4, y: ay, w: 3.9, h: 0.68, fill: { color: C.white } });
    slide.addShape(pres.shapes.RECTANGLE, { x: 5.4, y: ay, w: 0.05, h: 0.68, fill: { color: C.accent } });
    slide.addText(ag.name, {
      x: 5.6, y: ay + 0.02, w: 3.5, h: 0.22,
      fontSize: 10.5, fontFace: "Consolas", bold: true, color: C.teal, margin: 0,
    });
    slide.addText(ag.scope, {
      x: 5.6, y: ay + 0.24, w: 3.5, h: 0.2,
      fontSize: 8, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
    slide.addText("Output: " + ag.output, {
      x: 5.6, y: ay + 0.44, w: 3.5, h: 0.2,
      fontSize: 7.5, fontFace: "Calibri", italic: true, color: C.muted, margin: 0,
    });
  });

  // ============================================================
  // DEEP DIVE B: Severity Scoring & Recency Weighting
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "Deep Dive: Severity Scoring");

  slide.addText("Two-stage scoring: Agent-level severity (LLM) + Recency modifier (algorithmic), clamped to 1-10", {
    x: 0.7, y: 0.9, w: 8.6, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // Left: Agent severity scale
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.5, w: 4.8, h: 3.8, fill: { color: C.lightBg }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.5, w: 4.8, h: 0.45, fill: { color: C.teal } });
  slide.addText("Stage 1: Agent Severity Scale (LLM-assigned)", {
    x: 0.6, y: 1.5, w: 4.6, h: 0.45,
    fontSize: 12, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });

  const sevScale = [
    { range: "1-2", label: "Informational", desc: "No action required, background noise", color: "27AE60" },
    { range: "3-4", label: "Low Risk", desc: "Monitor only, periodic review", color: "2ECC71" },
    { range: "5-6", label: "Medium Risk", desc: "Review within 48 hours, assess exposure", color: C.gold },
    { range: "7-8", label: "High Risk", desc: "Prompt attention, evaluate mitigation", color: "E67E22" },
    { range: "9-10", label: "Critical", desc: "Immediate action, escalate to leadership", color: C.red },
  ];
  sevScale.forEach((sv, i) => {
    const sy = 2.1 + i * 0.6;
    slide.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: sy, w: 0.7, h: 0.48, fill: { color: sv.color } });
    slide.addText(sv.range, {
      x: 0.7, y: sy, w: 0.7, h: 0.48,
      fontSize: 14, fontFace: "Calibri", bold: true, color: C.white, align: "center", valign: "middle", margin: 0,
    });
    slide.addText(sv.label, {
      x: 1.55, y: sy + 0.02, w: 2.0, h: 0.22,
      fontSize: 11, fontFace: "Calibri", bold: true, color: C.teal, margin: 0,
    });
    slide.addText(sv.desc, {
      x: 1.55, y: sy + 0.24, w: 3.5, h: 0.2,
      fontSize: 9, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // Assessment criteria
  slide.addText("LLM assesses: Financial impact, Regulatory implications, Breadth of entities, Time sensitivity, Historical precedent", {
    x: 0.7, y: 5.15, w: 4.4, h: 0.25,
    fontSize: 8, fontFace: "Calibri", italic: true, color: C.muted, margin: 0,
  });

  // Right: Recency modifier
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.7, y: 1.5, w: 3.8, h: 3.8, fill: { color: C.lightBg }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.7, y: 1.5, w: 3.8, h: 0.45, fill: { color: "155E75" } });
  slide.addText("Stage 2: Recency Modifier (Algorithmic)", {
    x: 5.8, y: 1.5, w: 3.6, h: 0.45,
    fontSize: 12, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });

  const recencyTable = [
    [
      { text: "Signal Age", options: { bold: true, color: C.white, fill: { color: C.teal } } },
      { text: "Modifier", options: { bold: true, color: C.white, fill: { color: C.teal } } },
      { text: "Rationale", options: { bold: true, color: C.white, fill: { color: C.teal } } },
    ],
    ["\u2264 2 days", "+1", "Breaking news boost"],
    ["3 - 30 days", "0", "Normal window"],
    ["31 - 60 days", "-1", "Aging penalty"],
    ["> 60 days", "-2", "Stale signal"],
  ];
  slide.addTable(recencyTable, {
    x: 5.9, y: 2.15, w: 3.4,
    colW: [1.0, 0.8, 1.6],
    border: { pt: 0.5, color: "D0D8E0" },
    rowH: 0.32,
    fontSize: 9.5, fontFace: "Calibri", color: C.bodyText,
    autoPage: false,
  });

  // Formula box
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.9, y: 3.95, w: 3.4, h: 1.2, fill: { color: C.codeBg } });
  slide.addText("Formula:", {
    x: 6.05, y: 4.0, w: 3.1, h: 0.22,
    fontSize: 9, fontFace: "Calibri", bold: true, color: C.accent, margin: 0,
  });
  slide.addText([
    { text: "final = agent_severity + recency_mod", options: { fontFace: "Consolas", breakLine: true } },
    { text: "final = clamp(final, 1, 10)", options: { fontFace: "Consolas", breakLine: true } },
    { text: "", options: { breakLine: true } },
    { text: "Example: Agent scores 8", options: { breakLine: true } },
    { text: "  Signal is 1 day old \u2192 +1 \u2192 Final: 9", options: { breakLine: true } },
    { text: "  Signal is 45 days old \u2192 -1 \u2192 Final: 7", options: {} },
  ], {
    x: 6.05, y: 4.25, w: 3.1, h: 0.85,
    fontSize: 8, fontFace: "Calibri", color: "B0D0E0", margin: 0,
  });

  // ============================================================
  // DEEP DIVE C: Domain Impact Scoring
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "Deep Dive: Domain Impact Scoring");

  slide.addText("Each risk is scored across 5 business domains with per-variable impact analysis by GPT-4o", {
    x: 0.7, y: 0.9, w: 8.6, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // Domain cards with micro-variables
  const domainDetails = [
    { name: "Retail Banking", slug: "retail_banking", vars: "arrears_rate, ltv_ratio, affordability_index, card_fraud_rate, npl_ratio, digital_adoption_rate, consumer_confidence, branch_footfall", count: 8 },
    { name: "Corporate Banking", slug: "corporate_banking", vars: "credit_utilisation, covenant_breach_rate, sector_concentration, trade_finance_volume, syndication_exposure, corporate_default_rate", count: 6 },
    { name: "Insurance", slug: "insurance", vars: "claims_ratio, combined_ratio, reinsurance_cost, policy_lapse_rate, catastrophe_exposure, reserve_adequacy, underwriting_margin", count: 7 },
    { name: "Wealth Mgmt", slug: "wealth_management", vars: "aum_volatility, client_attrition, portfolio_concentration, regulatory_compliance_cost, fee_compression_rate", count: 5 },
    { name: "Treasury", slug: "treasury", vars: "fx_exposure, interest_rate_gap, liquidity_coverage_ratio, counterparty_risk, bond_duration, funding_cost", count: 6 },
  ];

  domainDetails.forEach((d, i) => {
    const dy = 1.5 + i * 0.72;
    slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: dy, w: 5.5, h: 0.62, fill: { color: C.lightBg }, shadow: makeShadow() });
    slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: dy, w: 0.06, h: 0.62, fill: { color: C.accent } });

    slide.addText(d.name + " (" + d.count + " vars)", {
      x: 0.7, y: dy + 0.02, w: 2.0, h: 0.25,
      fontSize: 10.5, fontFace: "Calibri", bold: true, color: C.teal, margin: 0,
    });
    slide.addText(d.vars, {
      x: 0.7, y: dy + 0.28, w: 5.1, h: 0.3,
      fontSize: 7.5, fontFace: "Consolas", color: C.muted, margin: 0,
    });
  });

  // Right side: Scoring output structure
  slide.addShape(pres.shapes.RECTANGLE, { x: 6.3, y: 1.5, w: 3.2, h: 2.2, fill: { color: C.codeBg }, shadow: makeShadow() });
  slide.addText("LLM Output per Domain", {
    x: 6.4, y: 1.55, w: 3.0, h: 0.25,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.accent, margin: 0,
  });
  slide.addText([
    { text: '{ "score": 1-10,', options: { breakLine: true } },
    { text: '  "relevance": "high|med|low",', options: { breakLine: true } },
    { text: '  "impacts": [{', options: { breakLine: true } },
    { text: '    "variable": "npl_ratio",', options: { breakLine: true } },
    { text: '    "direction": "increase",', options: { breakLine: true } },
    { text: '    "magnitude": "high",', options: { breakLine: true } },
    { text: '    "reasoning": "..." }]}', options: {} },
  ], {
    x: 6.4, y: 1.85, w: 3.0, h: 1.7,
    fontSize: 8, fontFace: "Consolas", color: "B0D0E0", margin: 0,
  });

  // Direction & magnitude definitions
  slide.addShape(pres.shapes.RECTANGLE, { x: 6.3, y: 3.85, w: 3.2, h: 1.75, fill: { color: C.lightBg }, shadow: makeShadow() });
  slide.addText("Direction Definitions", {
    x: 6.4, y: 3.9, w: 3.0, h: 0.22,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.teal, margin: 0,
  });
  const dirs = [
    { d: "increase", m: "Variable trending up (pressure)" },
    { d: "decrease", m: "Variable trending down (relief)" },
    { d: "stress", m: "Under stress/volatility" },
    { d: "volatile", m: "Oscillating unpredictably" },
  ];
  dirs.forEach((dr, i) => {
    slide.addText(dr.d + ":", {
      x: 6.5, y: 4.18 + i * 0.28, w: 1.0, h: 0.22,
      fontSize: 9, fontFace: "Consolas", bold: true, color: C.accent, margin: 0,
    });
    slide.addText(dr.m, {
      x: 7.5, y: 4.18 + i * 0.28, w: 1.9, h: 0.22,
      fontSize: 8.5, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // Magnitude line
  slide.addText("Magnitude:  high = significant  |  medium = moderate  |  low = minor", {
    x: 6.4, y: 5.35, w: 3.0, h: 0.2,
    fontSize: 7.5, fontFace: "Calibri", italic: true, color: C.muted, margin: 0,
  });

  // ============================================================
  // DEEP DIVE D: KRI Calculation Engine
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "Deep Dive: KRI Calculation Engine");

  slide.addText("Signal pressure aggregated over 30-day window, converted to KRI values with traffic-light thresholds", {
    x: 0.7, y: 0.9, w: 8.6, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // Pressure calculation - left
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.5, w: 4.8, h: 3.8, fill: { color: C.codeBg }, shadow: makeShadow() });
  slide.addText("Pressure Calculation Formula", {
    x: 0.6, y: 1.55, w: 4.6, h: 0.3,
    fontSize: 12, fontFace: "Calibri", bold: true, color: C.accent, margin: 0,
  });

  slide.addText([
    { text: "For each KRI variable (e.g. npl_ratio):", options: { breakLine: true, color: "90B0C8" } },
    { text: "", options: { breakLine: true } },
    { text: "1. Find all risks mentioning this variable", options: { breakLine: true, color: "B0D0E0" } },
    { text: "   in domain_impacts_json (last 30 days)", options: { breakLine: true, color: "B0D0E0" } },
    { text: "", options: { breakLine: true } },
    { text: "2. For each signal:", options: { breakLine: true, color: "B0D0E0" } },
    { text: "   mag_weight = {high:3, med:1.5, low:0.5}", options: { breakLine: true, fontFace: "Consolas", color: C.accent } },
    { text: "   dir_sign  = {increase:1, stress:1,", options: { breakLine: true, fontFace: "Consolas", color: C.accent } },
    { text: "               volatile:0.6, decrease:-1}", options: { breakLine: true, fontFace: "Consolas", color: C.accent } },
    { text: "   pressure += mag_weight * dir_sign", options: { breakLine: true, fontFace: "Consolas", color: C.gold } },
    { text: "", options: { breakLine: true } },
    { text: "3. baseline = (green_max + amber_max) / 2", options: { breakLine: true, fontFace: "Consolas", color: C.accent } },
    { text: "   range = |amber_max - green_max|", options: { breakLine: true, fontFace: "Consolas", color: C.accent } },
    { text: "   shift = avg_pressure * range * 0.2", options: { breakLine: true, fontFace: "Consolas", color: C.accent } },
    { text: "", options: { breakLine: true } },
    { text: "4. value = clamp(baseline + shift,", options: { breakLine: true, fontFace: "Consolas", color: C.gold } },
    { text: "           0, 2 * amber_max)", options: { fontFace: "Consolas", color: C.gold } },
  ], {
    x: 0.65, y: 1.9, w: 4.5, h: 3.3,
    fontSize: 8, fontFace: "Calibri", margin: 0,
  });

  // Traffic light logic - right top
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.7, y: 1.5, w: 3.8, h: 1.7, fill: { color: C.lightBg }, shadow: makeShadow() });
  slide.addText("Traffic Light Thresholds", {
    x: 5.8, y: 1.55, w: 3.6, h: 0.3,
    fontSize: 12, fontFace: "Calibri", bold: true, color: C.teal, margin: 0,
  });

  // Green
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.9, y: 1.95, w: 3.4, h: 0.35, fill: { color: "27AE60" } });
  slide.addText("GREEN:  value \u2264 green_max", {
    x: 6.0, y: 1.95, w: 3.2, h: 0.35,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });
  // Amber
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.9, y: 2.35, w: 3.4, h: 0.35, fill: { color: "F39C12" } });
  slide.addText("AMBER:  green_max < value \u2264 amber_max", {
    x: 6.0, y: 2.35, w: 3.2, h: 0.35,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });
  // Red
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.9, y: 2.75, w: 3.4, h: 0.35, fill: { color: C.red } });
  slide.addText("RED:    value > amber_max", {
    x: 6.0, y: 2.75, w: 3.2, h: 0.35,
    fontSize: 10, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });

  // Auto-recalc - right bottom
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.7, y: 3.4, w: 3.8, h: 1.9, fill: { color: C.lightBg }, shadow: makeShadow() });
  slide.addText("Auto-Recalculation Trigger", {
    x: 5.8, y: 3.45, w: 3.6, h: 0.3,
    fontSize: 12, fontFace: "Calibri", bold: true, color: C.teal, margin: 0,
  });

  const autoRecalc = [
    { label: "When", desc: "After each process_unprocessed_batch completes" },
    { label: "Frequency", desc: "Every 10 minutes (Celery Beat schedule)" },
    { label: "Window", desc: "30-day lookback for signal aggregation" },
    { label: "Output", desc: "Updates KRIThreshold.current_value in DB" },
    { label: "History", desc: "Creates KRISnapshot row for trend tracking" },
  ];
  autoRecalc.forEach((ar, i) => {
    slide.addText(ar.label + ":", {
      x: 5.9, y: 3.85 + i * 0.28, w: 1.2, h: 0.22,
      fontSize: 9, fontFace: "Calibri", bold: true, color: C.accent, margin: 0,
    });
    slide.addText(ar.desc, {
      x: 7.05, y: 3.85 + i * 0.28, w: 2.3, h: 0.22,
      fontSize: 9, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // ============================================================
  // DEEP DIVE E: Scenario Simulation Engine
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "Deep Dive: Scenario Simulation");

  slide.addText("What-if analysis: matches risks to scenarios, projects KRI impacts, and generates AI narrative", {
    x: 0.7, y: 0.9, w: 8.6, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // Step 1: Risk Matching - top left
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.5, w: 3.0, h: 2.3, fill: { color: C.lightBg }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.5, w: 3.0, h: 0.4, fill: { color: C.teal } });
  slide.addText("1. Risk Matching", {
    x: 0.6, y: 1.5, w: 2.8, h: 0.4,
    fontSize: 11, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });
  const matchSteps = [
    "Query risks by scenario keywords",
    "OR by scenario categories",
    "Filter by region (if context set)",
    "Order by severity DESC",
    "Limit: 500 matched risks",
    "No ID cap (full coverage)",
  ];
  matchSteps.forEach((ms, i) => {
    slide.addText("\u2022  " + ms, {
      x: 0.65, y: 2.0 + i * 0.28, w: 2.7, h: 0.24,
      fontSize: 9, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // Step 2: KRI Projection - top middle
  slide.addShape(pres.shapes.RECTANGLE, { x: 3.7, y: 1.5, w: 3.0, h: 2.3, fill: { color: C.lightBg }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 3.7, y: 1.5, w: 3.0, h: 0.4, fill: { color: "155E75" } });
  slide.addText("2. KRI Projection", {
    x: 3.8, y: 1.5, w: 2.8, h: 0.4,
    fontSize: 11, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });

  const projTable = [
    [
      { text: "Magnitude", options: { bold: true, color: C.white, fill: { color: C.teal }, fontSize: 9 } },
      { text: "% Shift", options: { bold: true, color: C.white, fill: { color: C.teal }, fontSize: 9 } },
    ],
    ["high", "+15%"],
    ["medium", "+8%"],
    ["low", "+3%"],
  ];
  slide.addTable(projTable, {
    x: 3.9, y: 2.0, w: 2.6,
    colW: [1.3, 1.3],
    border: { pt: 0.5, color: "D0D8E0" },
    rowH: 0.28,
    fontSize: 9.5, fontFace: "Calibri", color: C.bodyText,
    autoPage: false,
  });

  slide.addShape(pres.shapes.RECTANGLE, { x: 3.9, y: 3.2, w: 2.6, h: 0.45, fill: { color: C.codeBg } });
  slide.addText("increase/stress \u2192 value * (1 + shift)\ndecrease \u2192 value * (1 - shift)\nvolatile \u2192 value * (1 + shift * 0.5)", {
    x: 4.0, y: 3.2, w: 2.4, h: 0.45,
    fontSize: 7, fontFace: "Consolas", color: C.accent, margin: 0,
  });

  // Step 3: Narrative - top right
  slide.addShape(pres.shapes.RECTANGLE, { x: 6.9, y: 1.5, w: 2.6, h: 2.3, fill: { color: C.lightBg }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 6.9, y: 1.5, w: 2.6, h: 0.4, fill: { color: C.navy } });
  slide.addText("3. AI Narrative", {
    x: 7.0, y: 1.5, w: 2.4, h: 0.4,
    fontSize: 11, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });

  const narSteps = [
    "GPT-4o receives full scenario context",
    "Input: domain results, KRI projections, matched risk count",
    "Output: 3-4 sentence executive summary",
    "Covers: key impacts, recommended actions",
    "Saved with ScenarioRun for history comparison",
  ];
  narSteps.forEach((ns, i) => {
    slide.addText("\u2022  " + ns, {
      x: 7.05, y: 2.0 + i * 0.28, w: 2.3, h: 0.24,
      fontSize: 8, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // Bottom: Output structure
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 4.0, w: 9.0, h: 1.5, fill: { color: C.codeBg }, shadow: makeShadow() });
  slide.addText("Scenario Run Output", {
    x: 0.6, y: 4.05, w: 4.0, h: 0.25,
    fontSize: 11, fontFace: "Calibri", bold: true, color: C.accent, margin: 0,
  });

  slide.addText([
    { text: "matched_risk_count: 73        kri_breaches: 12 (projected to RED)", options: { breakLine: true } },
    { text: "total_degraded: 12            affected_domains: 5 of 5", options: { breakLine: true } },
    { text: "domain_impacts: {retail_banking: {severity: high, variables: [{slug: npl_ratio,", options: { breakLine: true } },
    { text: "  current_value: 4.2, projected_value: 4.83, current_status: amber, projected_status: red}...]}}", options: { breakLine: true } },
    { text: 'narrative: "The credit deterioration scenario indicates significant increase in credit risk..."', options: {} },
  ], {
    x: 0.65, y: 4.35, w: 8.7, h: 1.0,
    fontSize: 7.5, fontFace: "Consolas", color: "B0D0E0", margin: 0,
  });

  // ============================================================
  // DEEP DIVE F: Intelligence Briefings & Clustering
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "Deep Dive: Briefings & Clustering");

  slide.addText("Adaptive entity-based clustering groups related risks, with domain-level aggregation and trend analysis", {
    x: 0.7, y: 0.9, w: 8.6, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // Clustering algorithm - left
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.5, w: 5.0, h: 3.8, fill: { color: C.codeBg }, shadow: makeShadow() });
  slide.addText("Adaptive Clustering Algorithm", {
    x: 0.6, y: 1.55, w: 4.8, h: 0.3,
    fontSize: 12, fontFace: "Calibri", bold: true, color: C.accent, margin: 0,
  });

  slide.addText([
    { text: "1. Build entity index from all risks", options: { breakLine: true, color: "B0D0E0" } },
    { text: "", options: { breakLine: true } },
    { text: "2. Set adaptive thresholds:", options: { breakLine: true, color: "B0D0E0" } },
    { text: "   if risks >= 50:  # Large dataset", options: { breakLine: true, color: C.accent, fontFace: "Consolas" } },
    { text: "     min_shared = 3 (strict)", options: { breakLine: true, color: C.accent, fontFace: "Consolas" } },
    { text: "     min_shared_with_cat = 2", options: { breakLine: true, color: C.accent, fontFace: "Consolas" } },
    { text: "   elif risks >= 10:  # Medium", options: { breakLine: true, color: C.accent, fontFace: "Consolas" } },
    { text: "     min_shared = 2, with_cat = 1", options: { breakLine: true, color: C.accent, fontFace: "Consolas" } },
    { text: "   else:  # Small (<10)", options: { breakLine: true, color: C.accent, fontFace: "Consolas" } },
    { text: "     min_shared = 1, with_cat = 0", options: { breakLine: true, color: C.accent, fontFace: "Consolas" } },
    { text: "", options: { breakLine: true } },
    { text: "3. Merge rule:", options: { breakLine: true, color: "B0D0E0" } },
    { text: "   shared_entities >= min_shared", options: { breakLine: true, color: C.gold, fontFace: "Consolas" } },
    { text: "   OR (shared >= with_cat AND", options: { breakLine: true, color: C.gold, fontFace: "Consolas" } },
    { text: "       same_category == true)", options: { breakLine: true, color: C.gold, fontFace: "Consolas" } },
    { text: "", options: { breakLine: true } },
    { text: "4. Return top 15 clusters", options: { breakLine: true, color: "B0D0E0" } },
    { text: "   sorted by (max_severity, count)", options: { color: "B0D0E0" } },
  ], {
    x: 0.65, y: 1.9, w: 4.7, h: 3.2,
    fontSize: 8, fontFace: "Calibri", margin: 0,
  });

  // Briefing components - right
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.8, y: 1.5, w: 3.7, h: 3.8, fill: { color: C.lightBg }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.8, y: 1.5, w: 3.7, h: 0.4, fill: { color: C.teal } });
  slide.addText("Briefing Components", {
    x: 5.9, y: 1.5, w: 3.5, h: 0.4,
    fontSize: 12, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });

  const briefComps = [
    { title: "Narrative", desc: "Story-driven 3-4 sentence summary covering total risks, top cluster, escalating threats, trends" },
    { title: "Clusters", desc: "Grouped risks by shared entities, with severity trend (escalating / de-escalating / stable)" },
    { title: "Trends", desc: "Category comparison: this week vs last week. Direction: up (>10%), down (<-10%), stable, new" },
    { title: "Actions", desc: "Prioritized items: URGENT (sev \u2265 8), REVIEW (sev \u2265 6), MONITOR (others)" },
    { title: "Domain Agg.", desc: "Per micro-variable: signal count, dominant direction/magnitude, unique reasonings" },
    { title: "Severity Trend", desc: "Per cluster: compare 1st vs 2nd half severity to detect escalation" },
  ];
  briefComps.forEach((bc, i) => {
    const by = 2.05 + i * 0.52;
    slide.addText(bc.title, {
      x: 6.0, y: by, w: 3.3, h: 0.2,
      fontSize: 10, fontFace: "Calibri", bold: true, color: C.teal, margin: 0,
    });
    slide.addText(bc.desc, {
      x: 6.0, y: by + 0.2, w: 3.3, h: 0.28,
      fontSize: 8, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // ============================================================
  // DEEP DIVE G: Alert System & Semantic Deduplication
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "Deep Dive: Alerts & Deduplication");

  slide.addText("Severity-driven alert generation with status workflow, and dual-layer deduplication at ingestion", {
    x: 0.7, y: 0.9, w: 8.6, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // Alert system - left
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.5, w: 4.3, h: 3.8, fill: { color: C.lightBg }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.5, w: 4.3, h: 0.45, fill: { color: C.teal } });
  slide.addImage({ data: I.warning, x: 0.65, y: 1.55, w: 0.3, h: 0.3 });
  slide.addText("Alert Generation Rules", {
    x: 1.0, y: 1.5, w: 3.6, h: 0.45,
    fontSize: 12, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });

  // Alert level thresholds
  const alertLevels = [
    { level: "info", range: "Severity 1-3", desc: "Low priority, routine monitoring", color: "3498DB" },
    { level: "warning", range: "Severity 4-6", desc: "Medium, attention within 24-48h", color: C.gold },
    { level: "critical", range: "Severity 7-10", desc: "High, immediate action required", color: C.red },
  ];
  alertLevels.forEach((al, i) => {
    const aly = 2.1 + i * 0.55;
    slide.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: aly, w: 3.9, h: 0.45, fill: { color: al.color } });
    slide.addText(al.level.toUpperCase() + "  |  " + al.range, {
      x: 0.8, y: aly, w: 2.2, h: 0.22,
      fontSize: 10, fontFace: "Calibri", bold: true, color: C.white, margin: 0,
    });
    slide.addText(al.desc, {
      x: 0.8, y: aly + 0.22, w: 3.7, h: 0.2,
      fontSize: 9, fontFace: "Calibri", color: "F0F0F0", margin: 0,
    });
  });

  // Status workflow
  slide.addText("Status Workflow", {
    x: 0.7, y: 3.85, w: 3.9, h: 0.25,
    fontSize: 11, fontFace: "Calibri", bold: true, color: C.teal, margin: 0,
  });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: 4.15, w: 3.9, h: 0.95, fill: { color: C.codeBg } });
  slide.addText([
    { text: "NEW \u2192 ACKNOWLEDGED \u2192 INVESTIGATING \u2192 RESOLVED", options: { breakLine: true, color: C.accent, fontFace: "Consolas" } },
    { text: "  \u2514\u2192 ESCALATED (severity +1, alert_level \u2192 critical)", options: { breakLine: true, color: C.gold, fontFace: "Consolas" } },
    { text: "", options: { breakLine: true } },
    { text: "Escalation: bumps linked risk severity by +1 (max 10)", options: { color: "B0D0E0" } },
  ], {
    x: 0.8, y: 4.2, w: 3.7, h: 0.85,
    fontSize: 8, fontFace: "Calibri", margin: 0,
  });

  // Dedup - right
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.2, y: 1.5, w: 4.3, h: 3.8, fill: { color: C.lightBg }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.2, y: 1.5, w: 4.3, h: 0.45, fill: { color: "155E75" } });
  slide.addImage({ data: I.filter, x: 5.35, y: 1.55, w: 0.3, h: 0.3 });
  slide.addText("Dual-Layer Deduplication", {
    x: 5.7, y: 1.5, w: 3.6, h: 0.45,
    fontSize: 12, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });

  // Layer 1
  slide.addText("Layer 1: Content Hash (Exact Match)", {
    x: 5.4, y: 2.1, w: 3.9, h: 0.25,
    fontSize: 10.5, fontFace: "Calibri", bold: true, color: C.teal, margin: 0,
  });
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.4, y: 2.4, w: 3.9, h: 0.7, fill: { color: C.codeBg } });
  slide.addText([
    { text: 'input = f"{title.lower()}|{content.lower()}"', options: { breakLine: true } },
    { text: "hash = SHA-256(input)", options: { breakLine: true } },
    { text: "if hash exists in DB \u2192 SKIP signal", options: {} },
  ], {
    x: 5.5, y: 2.45, w: 3.7, h: 0.6,
    fontSize: 8, fontFace: "Consolas", color: C.accent, margin: 0,
  });

  // Layer 2
  slide.addText("Layer 2: Semantic Similarity (Near Match)", {
    x: 5.4, y: 3.25, w: 3.9, h: 0.25,
    fontSize: 10.5, fontFace: "Calibri", bold: true, color: C.teal, margin: 0,
  });
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.4, y: 3.55, w: 3.9, h: 1.55, fill: { color: C.codeBg } });
  slide.addText([
    { text: "1. Embed: text-embedding-3-small", options: { breakLine: true, color: "B0D0E0" } },
    { text: '   input = f"{title}. {content[:500]}"', options: { breakLine: true, fontFace: "Consolas", color: C.accent } },
    { text: "", options: { breakLine: true } },
    { text: "2. Search Qdrant:", options: { breakLine: true, color: "B0D0E0" } },
    { text: "   metric: cosine similarity", options: { breakLine: true, fontFace: "Consolas", color: C.accent } },
    { text: "   threshold: 0.92", options: { breakLine: true, fontFace: "Consolas", color: C.gold } },
    { text: "   limit: 1 (only need best match)", options: { breakLine: true, fontFace: "Consolas", color: C.accent } },
    { text: "", options: { breakLine: true } },
    { text: "3. If match found \u2192 SKIP signal", options: { color: C.gold } },
  ], {
    x: 5.5, y: 3.6, w: 3.7, h: 1.4,
    fontSize: 7.5, fontFace: "Calibri", margin: 0,
  });

  // ============================================================
  // (original) SLIDE: Data Model & Storage
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "Data Model & Storage");

  // 4 database sections
  const dbs = [
    {
      title: "PostgreSQL (Primary)",
      icon: I.db,
      items: ["RawSignal (2,585 records)", "RiskItem (1,928 records)", "Alert (1,928 records)", "User + AuditLog", "KRIThreshold + KRISnapshot", "Scenario + ScenarioRun", "Regulation (15)", "Domain + MicroVariables", "PipelineJob, Notification", "SystemConfig, DailyDigest"],
    },
    {
      title: "Neo4j (Knowledge Graph)",
      icon: I.graph,
      items: ["Risk \u2192 Entity relationships", "Entity \u2192 Entity connections", "Region/Industry mapping", "Cross-risk correlation", "Traversal-based discovery"],
    },
    {
      title: "Qdrant (Vector DB)",
      icon: I.layers,
      items: ["text-embedding-3-small", "Risk embedding storage", "Semantic similarity search", "Duplicate detection (0.92)", "Copilot context retrieval"],
    },
    {
      title: "Redis",
      icon: I.bolt,
      items: ["Celery task broker (db1)", "Task results backend (db2)", "Session/cache layer (db0)", "Queue depth monitoring"],
    },
  ];

  dbs.forEach((d, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = 0.5 + col * 4.7;
    const cy = 1.1 + row * 2.2;
    const cw = 4.3;
    const ch = 2.0;

    slide.addShape(pres.shapes.RECTANGLE, {
      x: cx, y: cy, w: cw, h: ch,
      fill: { color: C.lightBg },
      shadow: makeShadow(),
    });
    slide.addShape(pres.shapes.RECTANGLE, { x: cx, y: cy, w: cw, h: 0.4, fill: { color: C.teal } });

    slide.addImage({ data: d.icon, x: cx + 0.15, y: cy + 0.05, w: 0.3, h: 0.3 });
    slide.addText(d.title, {
      x: cx + 0.5, y: cy, w: cw - 0.6, h: 0.4,
      fontSize: 12, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
    });

    d.items.forEach((item, j) => {
      slide.addText("\u2022  " + item, {
        x: cx + 0.2, y: cy + 0.5 + j * 0.28, w: cw - 0.4, h: 0.25,
        fontSize: 9.5, fontFace: "Calibri", color: C.bodyText, margin: 0,
      });
    });
  });

  // ============================================================
  // SLIDE 6: KRI & Scenario Engine
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "KRI Monitoring & Scenario Engine");

  // KRI section - left
  slide.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.1, w: 4.3, h: 4.2,
    fill: { color: C.lightBg },
    shadow: makeShadow(),
  });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.1, w: 4.3, h: 0.45, fill: { color: C.teal } });
  slide.addImage({ data: I.chart, x: 0.65, y: 1.15, w: 0.3, h: 0.3 });
  slide.addText("Key Risk Indicators (24 metrics)", {
    x: 1.0, y: 1.1, w: 3.6, h: 0.45,
    fontSize: 13, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });

  const kriDetails = [
    { label: "Traffic Light System", desc: "Green / Amber / Red thresholds per variable" },
    { label: "Auto Recalculation", desc: "Triggered after each batch processing run" },
    { label: "Snapshot History", desc: "KRISnapshot table for trend tracking over time" },
    { label: "Domain Scoping", desc: "KRIs per domain (Retail, Corporate, Insurance, etc.)" },
    { label: "API Endpoint", desc: "GET /kri/history with variable, domain, days filters" },
    { label: "Breach Detection", desc: "Automatic breach alerts when thresholds exceeded" },
  ];
  kriDetails.forEach((k, i) => {
    slide.addText(k.label, {
      x: 0.7, y: 1.7 + i * 0.58, w: 3.9, h: 0.25,
      fontSize: 11, fontFace: "Calibri", bold: true, color: C.teal, margin: 0,
    });
    slide.addText(k.desc, {
      x: 0.7, y: 1.95 + i * 0.58, w: 3.9, h: 0.25,
      fontSize: 9.5, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // Scenario section - right
  slide.addShape(pres.shapes.RECTANGLE, {
    x: 5.2, y: 1.1, w: 4.3, h: 4.2,
    fill: { color: C.lightBg },
    shadow: makeShadow(),
  });
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.2, y: 1.1, w: 4.3, h: 0.45, fill: { color: "155E75" } });
  slide.addImage({ data: I.warning, x: 5.35, y: 1.15, w: 0.3, h: 0.3 });
  slide.addText("Scenario Simulation (8 scenarios)", {
    x: 5.7, y: 1.1, w: 3.6, h: 0.45,
    fontSize: 13, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });

  const scenarios = [
    "Credit Deterioration",
    "FATF Grey List Re-entry",
    "Load Shedding Stage 6",
    "Major Cyber Breach",
    "SARB Rate Hike (+25/+100 bps)",
    "ZAR Depreciation (-10%/-20%)",
  ];
  scenarios.forEach((s, i) => {
    slide.addText("\u2022  " + s, {
      x: 5.4, y: 1.7 + i * 0.32, w: 3.9, h: 0.28,
      fontSize: 10.5, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  const scenFeatures = [
    { label: "Region-Aware", desc: "Filters risks by region context" },
    { label: "KRI Projections", desc: "Shows projected breach impacts" },
    { label: "AI Narrative", desc: "GPT-4o generated impact analysis" },
    { label: "Run History", desc: "ScenarioRun table for comparison" },
  ];
  scenFeatures.forEach((sf, i) => {
    slide.addText(sf.label, {
      x: 5.4, y: 3.75 + i * 0.4, w: 3.9, h: 0.2,
      fontSize: 10, fontFace: "Calibri", bold: true, color: "155E75", margin: 0,
    });
    slide.addText(sf.desc, {
      x: 5.4, y: 3.95 + i * 0.4, w: 3.9, h: 0.2,
      fontSize: 9, fontFace: "Calibri", color: C.muted, margin: 0,
    });
  });

  // ============================================================
  // SLIDE 7: Celery Task System
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "Async Task System (Celery)");

  slide.addText("10 registered tasks managed by Celery with Redis broker and automated Beat scheduling", {
    x: 0.7, y: 0.9, w: 8.6, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // Tasks table
  const taskRows = [
    [
      { text: "Task", options: { bold: true, color: C.white, fill: { color: C.teal } } },
      { text: "Schedule", options: { bold: true, color: C.white, fill: { color: C.teal } } },
      { text: "Purpose", options: { bold: true, color: C.white, fill: { color: C.teal } } },
    ],
    ["ingest_all_rss_feeds", "Every 30 min", "Fetch signals from 34 RSS sources"],
    ["ingest_newsapi", "Every 60 min", "Fetch from NewsAPI with risk keywords"],
    ["process_unprocessed_batch", "Every 10 min", "Process 10 signals through AI pipeline"],
    ["generate_daily_digest", "6:00 AM UTC", "Generate daily risk summary"],
    ["generate_daily_briefing", "6:30 AM UTC", "Generate intelligence briefing"],
    ["enforce_retention_policy", "Midnight UTC", "Delete old risks/signals per retention policy"],
    ["run_pipeline_ingest", "On demand", "Manual ingestion with progress tracking"],
    ["run_pipeline_process", "On demand", "Manual processing with progress tracking"],
    ["run_pipeline_digest", "On demand", "Manual digest with progress tracking"],
    ["process_signal", "On demand", "Process single signal through LangGraph"],
  ];
  slide.addTable(taskRows, {
    x: 0.5, y: 1.5, w: 9.0,
    colW: [2.8, 1.5, 4.7],
    border: { pt: 0.5, color: "D0D8E0" },
    rowH: 0.34,
    fontSize: 9.5, fontFace: "Calibri", color: C.bodyText,
    autoPage: false,
  });

  // ============================================================
  // SLIDE 8: Authentication & Security
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "Authentication & Audit Trail");

  // Auth section - left
  slide.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.1, w: 4.3, h: 4.0,
    fill: { color: C.lightBg },
    shadow: makeShadow(),
  });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.1, w: 4.3, h: 0.45, fill: { color: C.teal } });
  slide.addImage({ data: I.lock, x: 0.65, y: 1.15, w: 0.3, h: 0.3 });
  slide.addText("JWT Authentication", {
    x: 1.0, y: 1.1, w: 3.6, h: 0.45,
    fontSize: 13, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });

  const authFeatures = [
    { label: "User Model", desc: "Email, hashed password (bcrypt), full name, role, active flag" },
    { label: "Role-Based Access", desc: "Admin / Analyst / Viewer roles with dependency injection" },
    { label: "JWT Tokens", desc: "HS256 signed, 8-hour expiry, configurable secret" },
    { label: "First-User Bootstrap", desc: "First registration auto-promotes to Admin" },
    { label: "Auth Dependencies", desc: "require_auth, require_admin, require_analyst" },
    { label: "Graceful Migration", desc: "Existing endpoints work without tokens (opt-in auth)" },
  ];
  authFeatures.forEach((af, i) => {
    slide.addText(af.label, {
      x: 0.7, y: 1.7 + i * 0.55, w: 3.9, h: 0.22,
      fontSize: 10.5, fontFace: "Calibri", bold: true, color: C.teal, margin: 0,
    });
    slide.addText(af.desc, {
      x: 0.7, y: 1.92 + i * 0.55, w: 3.9, h: 0.28,
      fontSize: 9, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // Audit section - right
  slide.addShape(pres.shapes.RECTANGLE, {
    x: 5.2, y: 1.1, w: 4.3, h: 4.0,
    fill: { color: C.lightBg },
    shadow: makeShadow(),
  });
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.2, y: 1.1, w: 4.3, h: 0.45, fill: { color: "155E75" } });
  slide.addImage({ data: I.history, x: 5.35, y: 1.15, w: 0.3, h: 0.3 });
  slide.addText("Audit Trail", {
    x: 5.7, y: 1.1, w: 3.6, h: 0.45,
    fontSize: 13, fontFace: "Calibri", bold: true, color: C.white, valign: "middle", margin: 0,
  });

  const auditItems = [
    { label: "AuditLog Model", desc: "user_id, action, resource_type, resource_id, details (JSONB), IP" },
    { label: "Tracked Actions", desc: "user_registered, user_login, alert_status_change, settings_update" },
    { label: "Admin Endpoint", desc: "GET /audit with action, resource, user filters" },
    { label: "IP Tracking", desc: "Client IP recorded on every audited action" },
    { label: "Alert Mutations", desc: "Tracks previous/new status, description, user" },
    { label: "Settings Changes", desc: "Logs all processing and schedule config changes" },
  ];
  auditItems.forEach((ai, i) => {
    slide.addText(ai.label, {
      x: 5.4, y: 1.7 + i * 0.55, w: 3.9, h: 0.22,
      fontSize: 10.5, fontFace: "Calibri", bold: true, color: "155E75", margin: 0,
    });
    slide.addText(ai.desc, {
      x: 5.4, y: 1.92 + i * 0.55, w: 3.9, h: 0.28,
      fontSize: 9, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // ============================================================
  // SLIDE 9: Data Retention & Maintenance
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "Data Retention & Maintenance");

  slide.addText("Automated data lifecycle management with configurable retention policies", {
    x: 0.7, y: 0.9, w: 8.6, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // Retention policies
  const retentionCards = [
    { title: "Unprocessed Signals", policy: "> 90 days", action: "Auto-delete", config: "MAX_SIGNAL_AGE_DAYS setting", icon: I.streamA },
    { title: "Old Risks + Alerts", policy: "> 1 year", action: "Cascade delete with alerts", config: "Enforced daily at midnight", icon: I.trashA },
    { title: "Orphaned Signals", policy: "Processed, no risk", action: "Cleanup stale references", config: "Part of retention task", icon: I.filterA },
    { title: "Ingestion Gate", policy: "> 90 days old", action: "Reject at ingestion time", config: "Pre-insert age check", icon: I.syncA },
  ];

  retentionCards.forEach((rc, i) => {
    const cx = 0.5 + (i % 2) * 4.7;
    const cy = 1.5 + Math.floor(i / 2) * 1.95;
    const cw = 4.3;

    slide.addShape(pres.shapes.RECTANGLE, {
      x: cx, y: cy, w: cw, h: 1.7,
      fill: { color: C.lightBg },
      shadow: makeShadow(),
    });
    slide.addShape(pres.shapes.RECTANGLE, { x: cx, y: cy, w: 0.06, h: 1.7, fill: { color: C.accent } });

    slide.addImage({ data: rc.icon, x: cx + 0.25, y: cy + 0.2, w: 0.35, h: 0.35 });
    slide.addText(rc.title, {
      x: cx + 0.75, y: cy + 0.15, w: cw - 1.0, h: 0.3,
      fontSize: 13, fontFace: "Calibri", bold: true, color: C.teal, margin: 0,
    });
    slide.addText("Policy: " + rc.policy, {
      x: cx + 0.25, y: cy + 0.6, w: cw - 0.5, h: 0.25,
      fontSize: 10, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
    slide.addText("Action: " + rc.action, {
      x: cx + 0.25, y: cy + 0.85, w: cw - 0.5, h: 0.25,
      fontSize: 10, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
    slide.addText(rc.config, {
      x: cx + 0.25, y: cy + 1.15, w: cw - 0.5, h: 0.25,
      fontSize: 9, fontFace: "Calibri", italic: true, color: C.muted, margin: 0,
    });
  });

  // ============================================================
  // SLIDE 10: Frontend Architecture
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "Frontend Architecture");

  slide.addText("Next.js 15 with React 19, Tailwind CSS, shadcn/ui components, and Zustand state management", {
    x: 0.7, y: 0.9, w: 8.6, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // Pages grid
  const pages = [
    { name: "Dashboard", desc: "Risk radar, heatmap, severity trends, domain overview" },
    { name: "Risks", desc: "Filterable risk list with region/domain context, pagination" },
    { name: "Alerts", desc: "Status management with escalation, severity bump" },
    { name: "Copilot", desc: "AI chat with streaming responses, context-aware" },
    { name: "KRI", desc: "Traffic light dashboard, threshold config, trend charts" },
    { name: "Scenarios", desc: "Run simulations, view projected impacts, history" },
    { name: "Pipeline", desc: "Job management, SSE progress streaming, health stats" },
    { name: "Settings", desc: "API keys, processing config, schedule management" },
    { name: "Domains", desc: "5 domain views with micro-variable drill-down" },
    { name: "Regulations", desc: "Compliance mapping to risks, coverage tracking" },
    { name: "Sources", desc: "Data source management, fetch status, health" },
    { name: "Briefing", desc: "Daily intelligence briefings, digest archive" },
  ];

  pages.forEach((p, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const cx = 0.4 + col * 2.35;
    const cy = 1.5 + row * 1.35;

    slide.addShape(pres.shapes.RECTANGLE, {
      x: cx, y: cy, w: 2.15, h: 1.15,
      fill: { color: C.cardBg },
      shadow: makeShadow(),
    });
    slide.addShape(pres.shapes.RECTANGLE, { x: cx, y: cy, w: 2.15, h: 0.04, fill: { color: C.accent } });

    slide.addText(p.name, {
      x: cx + 0.12, y: cy + 0.1, w: 1.9, h: 0.3,
      fontSize: 11.5, fontFace: "Calibri", bold: true, color: C.teal, margin: 0,
    });
    slide.addText(p.desc, {
      x: cx + 0.12, y: cy + 0.45, w: 1.9, h: 0.6,
      fontSize: 9, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });

  // State management bar
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.4, y: 5.2, w: 9.2, h: 0.35, fill: { color: C.codeBg } });
  slide.addText("Zustand Stores: useRiskStore | useAlertStore | useContextStore (region/domain filters) | useScenarioStore | usePipelineStore", {
    x: 0.5, y: 5.2, w: 9.0, h: 0.35,
    fontSize: 9, fontFace: "Consolas", color: C.accent, valign: "middle", margin: 0,
  });

  // ============================================================
  // SLIDE 11: API Surface
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "API Surface (22 Route Modules)");

  // API routes table
  const apiRows = [
    [
      { text: "Module", options: { bold: true, color: C.white, fill: { color: C.teal } } },
      { text: "Prefix", options: { bold: true, color: C.white, fill: { color: C.teal } } },
      { text: "Key Endpoints", options: { bold: true, color: C.white, fill: { color: C.teal } } },
    ],
    ["/health", "/api/v1", "Service connectivity, readiness"],
    ["/auth", "/auth", "POST login, register | GET me, users"],
    ["/risks", "/risks", "GET list (filtered), GET by ID"],
    ["/alerts", "/alerts", "GET list, PATCH status, GET counts"],
    ["/dashboard", "/dashboard", "summary, radar, heatmap, trends"],
    ["/kri", "/kri", "GET thresholds, values, history"],
    ["/scenarios", "/scenarios", "POST run, GET history"],
    ["/copilot", "/copilot", "POST chat (SSE streaming)"],
    ["/pipeline", "/pipeline", "POST jobs, GET stream (SSE), cancel"],
    ["/signals", "/signals", "GET list, POST process"],
    ["/audit", "/audit", "GET logs (admin only, filterable)"],
    ["/settings", "/settings", "GET/PUT processing, schedule, health"],
    ["/briefing", "/briefing", "GET latest, generate"],
    ["/export", "/export", "GET CSV/JSON risk exports"],
  ];
  slide.addTable(apiRows, {
    x: 0.5, y: 1.1, w: 9.0,
    colW: [1.5, 1.2, 6.3],
    border: { pt: 0.5, color: "D0D8E0" },
    rowH: 0.29,
    fontSize: 9.5, fontFace: "Calibri", color: C.bodyText,
    autoPage: false,
  });

  // ============================================================
  // SLIDE 12: AWS Deployment Architecture
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.deep };
  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.accent } });
  slide.addText("AWS Deployment Architecture", {
    x: 0.4, y: 0.15, w: 6, h: 0.5,
    fontSize: 22, fontFace: "Trebuchet MS", bold: true, color: C.white, margin: 0,
  });
  slide.addText("Production-grade deployment with managed services, auto-scaling, and high availability", {
    x: 0.4, y: 0.6, w: 9, h: 0.3,
    fontSize: 10, fontFace: "Calibri", color: C.muted, margin: 0,
  });

  // --- AWS colors ---
  const aws = {
    orange: "FF9900",
    darkOrange: "E88B00",
    vpcBg: "0F1B2D",
    subnetPub: "1A3050",
    subnetPriv: "152540",
    service: "1A4A6E",
    managed: "1B5E3B",
    compute: "1C5278",
    storage: "6B3FA0",
    network: "8C4FFF",
  };

  // --- VPC boundary ---
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.3, y: 0.95, w: 9.4, h: 4.6, fill: { color: aws.vpcBg } });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.3, y: 0.95, w: 9.4, h: 0.04, fill: { color: aws.orange } });
  slide.addText("AWS VPC", {
    x: 0.45, y: 1.0, w: 1.5, h: 0.25,
    fontSize: 9, fontFace: "Calibri", bold: true, color: aws.orange, margin: 0,
  });

  // --- Public Subnet ---
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.3, w: 9.0, h: 1.15, fill: { color: aws.subnetPub } });
  slide.addText("Public Subnet", {
    x: 0.6, y: 1.32, w: 1.5, h: 0.22,
    fontSize: 7.5, fontFace: "Calibri", bold: true, color: "5599BB", margin: 0,
  });

  // CloudFront → ALB → ECS containers
  dBox(slide, 0.7, 1.6, 1.3, 0.7, "CloudFront\nCDN", aws.network, null, 8);
  dArrow(slide, 2.0, 1.95, "right", 0.3);

  dBox(slide, 2.4, 1.6, 1.5, 0.7, "ALB\nLoad Balancer", aws.network, null, 8);
  dArrow(slide, 3.9, 1.95, "right", 0.3);

  // ECS Fargate cluster
  slide.addShape(pres.shapes.RECTANGLE, { x: 4.3, y: 1.55, w: 5.0, h: 0.82, fill: { color: "122A40" } });
  slide.addText("ECS Fargate Cluster (Auto-scaling)", {
    x: 4.4, y: 1.55, w: 4.8, h: 0.22,
    fontSize: 7.5, fontFace: "Calibri", bold: true, color: aws.orange, margin: 0,
  });

  // ECS services
  dBox(slide, 4.45, 1.82, 1.5, 0.48, "FastAPI\n(2-4 tasks)", aws.compute, null, 7.5);
  dBox(slide, 6.1, 1.82, 1.5, 0.48, "Next.js\n(2 tasks)", aws.compute, null, 7.5);
  dBox(slide, 7.75, 1.82, 1.4, 0.48, "Celery Worker\n(2-6 tasks)", aws.compute, null, 7.5);

  // --- Private Subnet ---
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 2.6, w: 9.0, h: 2.8, fill: { color: aws.subnetPriv } });
  slide.addText("Private Subnet", {
    x: 0.6, y: 2.62, w: 1.5, h: 0.22,
    fontSize: 7.5, fontFace: "Calibri", bold: true, color: "5599BB", margin: 0,
  });

  // Arrows from ECS down to private subnet services
  dArrow(slide, 5.2, 2.3, "down", 0.35);
  dArrow(slide, 6.85, 2.3, "down", 0.35);
  dArrow(slide, 8.45, 2.3, "down", 0.35);

  // Row 1 of private subnet: Managed databases
  slide.addText("Managed Database Services", {
    x: 0.7, y: 2.88, w: 3.0, h: 0.22,
    fontSize: 8, fontFace: "Calibri", bold: true, color: C.accent, margin: 0,
  });

  // RDS PostgreSQL
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: 3.15, w: 2.1, h: 1.0, fill: { color: aws.service }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: 3.15, w: 2.1, h: 0.04, fill: { color: aws.orange } });
  slide.addText("RDS PostgreSQL", {
    x: 0.8, y: 3.22, w: 1.9, h: 0.22,
    fontSize: 9, fontFace: "Calibri", bold: true, color: C.white, margin: 0,
  });
  slide.addText([
    { text: "db.r6g.large (Multi-AZ)", options: { breakLine: true } },
    { text: "Risks, Alerts, Users, KRI", options: { breakLine: true } },
    { text: "Auto backups + snapshots", options: {} },
  ], {
    x: 0.8, y: 3.48, w: 1.9, h: 0.6,
    fontSize: 7, fontFace: "Calibri", color: "90B0C8", margin: 0,
  });

  // ElastiCache Redis
  slide.addShape(pres.shapes.RECTANGLE, { x: 3.0, y: 3.15, w: 2.1, h: 1.0, fill: { color: aws.service }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 3.0, y: 3.15, w: 2.1, h: 0.04, fill: { color: aws.orange } });
  slide.addText("ElastiCache Redis", {
    x: 3.1, y: 3.22, w: 1.9, h: 0.22,
    fontSize: 9, fontFace: "Calibri", bold: true, color: C.white, margin: 0,
  });
  slide.addText([
    { text: "cache.r6g.large (cluster)", options: { breakLine: true } },
    { text: "Celery broker + results", options: { breakLine: true } },
    { text: "Session cache layer", options: {} },
  ], {
    x: 3.1, y: 3.48, w: 1.9, h: 0.6,
    fontSize: 7, fontFace: "Calibri", color: "90B0C8", margin: 0,
  });

  // Neptune (Neo4j alternative) or EC2 Neo4j
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.3, y: 3.15, w: 2.1, h: 1.0, fill: { color: aws.service }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.3, y: 3.15, w: 2.1, h: 0.04, fill: { color: aws.orange } });
  slide.addText("EC2 - Neo4j", {
    x: 5.4, y: 3.22, w: 1.9, h: 0.22,
    fontSize: 9, fontFace: "Calibri", bold: true, color: C.white, margin: 0,
  });
  slide.addText([
    { text: "r6i.xlarge (EBS gp3)", options: { breakLine: true } },
    { text: "Knowledge graph DB", options: { breakLine: true } },
    { text: "Entity relationships", options: {} },
  ], {
    x: 5.4, y: 3.48, w: 1.9, h: 0.6,
    fontSize: 7, fontFace: "Calibri", color: "90B0C8", margin: 0,
  });

  // EC2 Qdrant
  slide.addShape(pres.shapes.RECTANGLE, { x: 7.6, y: 3.15, w: 1.8, h: 1.0, fill: { color: aws.service }, shadow: makeShadow() });
  slide.addShape(pres.shapes.RECTANGLE, { x: 7.6, y: 3.15, w: 1.8, h: 0.04, fill: { color: aws.orange } });
  slide.addText("EC2 - Qdrant", {
    x: 7.7, y: 3.22, w: 1.6, h: 0.22,
    fontSize: 9, fontFace: "Calibri", bold: true, color: C.white, margin: 0,
  });
  slide.addText([
    { text: "r6i.large (EBS gp3)", options: { breakLine: true } },
    { text: "Vector embeddings", options: { breakLine: true } },
    { text: "Semantic search", options: {} },
  ], {
    x: 7.7, y: 3.48, w: 1.6, h: 0.6,
    fontSize: 7, fontFace: "Calibri", color: "90B0C8", margin: 0,
  });

  // Row 2: Supporting services
  slide.addText("Supporting Services", {
    x: 0.7, y: 4.25, w: 3.0, h: 0.22,
    fontSize: 8, fontFace: "Calibri", bold: true, color: C.accent, margin: 0,
  });

  const supportServices = [
    { label: "S3\nCSV Uploads\n+ Backups", x: 0.7 },
    { label: "SES\nEmail Alerts\n+ Briefings", x: 2.2 },
    { label: "CloudWatch\nLogs, Metrics\n+ Alarms", x: 3.7 },
    { label: "Secrets Mgr\nAPI Keys\n+ JWT Secret", x: 5.2 },
    { label: "ECR\nContainer\nRegistry", x: 6.7 },
    { label: "Route 53\nDNS +\nHealth Checks", x: 8.1 },
  ];
  supportServices.forEach(svc => {
    slide.addShape(pres.shapes.RECTANGLE, { x: svc.x, y: 4.5, w: 1.3, h: 0.85, fill: { color: aws.managed }, shadow: makeShadow() });
    slide.addText(svc.label, {
      x: svc.x + 0.05, y: 4.52, w: 1.2, h: 0.8,
      fontSize: 7, fontFace: "Calibri", bold: true, color: C.white, align: "center", valign: "middle", margin: 0,
    });
  });

  // ============================================================
  // SLIDE 13: AWS Cost & Scaling Summary
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };
  addHeader(slide, "AWS Sizing & Scaling Strategy");

  // Environment comparison table
  const envRows = [
    [
      { text: "Component", options: { bold: true, color: C.white, fill: { color: C.teal } } },
      { text: "Dev / Staging", options: { bold: true, color: C.white, fill: { color: C.teal } } },
      { text: "Production", options: { bold: true, color: C.white, fill: { color: C.teal } } },
      { text: "Scaling Trigger", options: { bold: true, color: C.white, fill: { color: C.teal } } },
    ],
    ["FastAPI (ECS)", "1 task, 0.5 vCPU, 1GB", "2-4 tasks, 1 vCPU, 2GB", "CPU > 70% avg"],
    ["Next.js (ECS)", "1 task, 0.5 vCPU, 1GB", "2 tasks, 0.5 vCPU, 1GB", "Request count"],
    ["Celery Workers (ECS)", "1 task, 0.5 vCPU, 1GB", "2-6 tasks, 1 vCPU, 2GB", "Queue depth > 50"],
    ["Celery Beat (ECS)", "1 task, 0.25 vCPU, 0.5GB", "1 task, 0.25 vCPU, 0.5GB", "Fixed (singleton)"],
    ["RDS PostgreSQL", "db.t4g.medium", "db.r6g.large Multi-AZ", "Read replicas if needed"],
    ["ElastiCache Redis", "cache.t4g.small", "cache.r6g.large cluster", "Eviction rate > 5%"],
    ["Neo4j (EC2)", "t3.large", "r6i.xlarge", "Query latency > 200ms"],
    ["Qdrant (EC2)", "t3.large", "r6i.large", "Collection size > 1M vectors"],
    ["S3 Storage", "Standard", "Standard + Lifecycle", "Auto (unlimited)"],
    ["CloudFront CDN", "Enabled", "Enabled + WAF", "Auto (edge-cached)"],
  ];
  slide.addTable(envRows, {
    x: 0.4, y: 1.1, w: 9.2,
    colW: [1.8, 2.2, 2.5, 2.7],
    border: { pt: 0.5, color: "D0D8E0" },
    rowH: 0.34,
    fontSize: 9, fontFace: "Calibri", color: C.bodyText,
    autoPage: false,
  });

  // Cost estimate box
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.4, y: 5.0, w: 9.2, h: 0.5, fill: { color: C.codeBg } });
  slide.addText("Est. Monthly Cost:  Dev/Staging ~$250-400  |  Production ~$1,200-1,800  |  Production (high traffic) ~$2,500-4,000", {
    x: 0.5, y: 5.0, w: 9.0, h: 0.5,
    fontSize: 11, fontFace: "Calibri", bold: true, color: C.accent, valign: "middle", margin: 0,
  });

  // ============================================================
  // SLIDE 14: Closing
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.deep };
  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.accent } });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 5.565, w: 10, h: 0.06, fill: { color: C.accent } });

  slide.addImage({ data: I.cogs, x: 4.5, y: 1.0, w: 1, h: 1 });

  slide.addText("End-to-End Risk Intelligence", {
    x: 1, y: 2.2, w: 8, h: 0.8,
    fontSize: 34, fontFace: "Trebuchet MS", bold: true, color: C.white, align: "center", margin: 0,
  });
  slide.addText("From raw signal to executive insight in minutes, not days.", {
    x: 1.5, y: 3.1, w: 7, h: 0.5,
    fontSize: 18, fontFace: "Calibri", italic: true, color: C.muted, align: "center", margin: 0,
  });

  slide.addShape(pres.shapes.LINE, { x: 3.5, y: 3.8, w: 3, h: 0, line: { color: C.accent, width: 2 } });

  // Stats summary
  slide.addText("5 databases  \u2022  10 async tasks  \u2022  22 API modules  \u2022  12 frontend pages  \u2022  24 KRI metrics  \u2022  AWS-ready", {
    x: 1, y: 4.2, w: 8, h: 0.4,
    fontSize: 12, fontFace: "Calibri", color: C.accent, align: "center", margin: 0,
  });

  slide.addText("April 2026", {
    x: 7, y: 5.1, w: 2.5, h: 0.4,
    fontSize: 11, fontFace: "Calibri", color: C.muted, align: "right", margin: 0,
  });

  await pres.writeFile({ fileName: "C:/Vishnu/Claude/ai_risk_intelligence/decks/ARIP_Technical_Architecture_v2.pptx" });
  console.log("Technical deck created successfully!");
}

buildDeck().catch(console.error);

const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");

// ─── EXL Brand Colors ─────────────────────────────────────────────────────
const C = {
  darkBlue:   "1B2A4A",
  accentBlue: "0078D4",
  orange:     "F47920",
  white:      "FFFFFF",
  offWhite:   "F5F7FA",
  lightGray:  "E8ECF1",
  midGray:    "8B95A5",
  darkText:   "1E293B",
  bodyText:   "334155",
  subtleText: "64748B",
};

// ─── Icon Rendering ───────────────────────────────────────────────────────
function renderIconSvg(IconComp, color, size = 256) {
  return ReactDOMServer.renderToStaticMarkup(
    React.createElement(IconComp, { color, size: String(size) })
  );
}

async function iconToBase64(IconComp, color, size = 256) {
  const svg = renderIconSvg(IconComp, color, size);
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}

// ─── Shadow / style helpers (fresh objects to avoid mutation bugs) ────────
const cardShadow = () => ({
  type: "outer", color: "000000", blur: 8, offset: 2, angle: 135, opacity: 0.10,
});
const subtleShadow = () => ({
  type: "outer", color: "000000", blur: 4, offset: 1, angle: 135, opacity: 0.08,
});

// ─── Main ─────────────────────────────────────────────────────────────────
async function main() {
  // Pre-render all icons
  const {
    FaShieldAlt, FaBrain, FaProjectDiagram, FaRobot, FaCogs,
    FaChartLine, FaExclamationTriangle, FaGlobe, FaBolt,
    FaDatabase, FaSearch, FaNetworkWired, FaLightbulb,
    FaCheckCircle, FaRocket, FaClock, FaUsers, FaLock,
    FaTachometerAlt, FaFileAlt, FaSitemap, FaComments,
    FaArrowRight, FaLayerGroup, FaServer, FaChartBar,
    FaCloudUploadAlt, FaRss, FaNewspaper, FaFileCsv,
    FaTable, FaThList, FaCubes,
  } = require("react-icons/fa");

  const icons = {};
  const iconMap = {
    shield:     [FaShieldAlt,          "#FFFFFF"],
    shieldDark: [FaShieldAlt,          "#1B2A4A"],
    brain:      [FaBrain,              "#FFFFFF"],
    brainBlue:  [FaBrain,              "#0078D4"],
    graph:      [FaProjectDiagram,     "#FFFFFF"],
    graphBlue:  [FaProjectDiagram,     "#0078D4"],
    robot:      [FaRobot,              "#FFFFFF"],
    robotBlue:  [FaRobot,              "#0078D4"],
    cogs:       [FaCogs,               "#FFFFFF"],
    cogsBlue:   [FaCogs,               "#0078D4"],
    chart:      [FaChartLine,          "#FFFFFF"],
    chartBlue:  [FaChartLine,          "#0078D4"],
    warning:    [FaExclamationTriangle, "#F47920"],
    globe:      [FaGlobe,              "#FFFFFF"],
    globeBlue:  [FaGlobe,              "#0078D4"],
    bolt:       [FaBolt,               "#F47920"],
    boltWhite:  [FaBolt,               "#FFFFFF"],
    database:   [FaDatabase,           "#0078D4"],
    search:     [FaSearch,             "#0078D4"],
    network:    [FaNetworkWired,       "#0078D4"],
    lightbulb:  [FaLightbulb,          "#F47920"],
    check:      [FaCheckCircle,        "#22C55E"],
    checkWhite: [FaCheckCircle,        "#FFFFFF"],
    rocket:     [FaRocket,             "#FFFFFF"],
    rocketBlue: [FaRocket,             "#0078D4"],
    clock:      [FaClock,              "#F47920"],
    users:      [FaUsers,              "#0078D4"],
    lock:       [FaLock,               "#0078D4"],
    tacho:      [FaTachometerAlt,      "#0078D4"],
    file:       [FaFileAlt,            "#0078D4"],
    sitemap:    [FaSitemap,            "#0078D4"],
    comments:   [FaComments,           "#0078D4"],
    arrow:      [FaArrowRight,         "#FFFFFF"],
    layers:     [FaLayerGroup,         "#0078D4"],
    server:     [FaServer,             "#0078D4"],
    chartBar:   [FaChartBar,           "#FFFFFF"],
    upload:     [FaCloudUploadAlt,     "#0078D4"],
    uploadWh:   [FaCloudUploadAlt,     "#FFFFFF"],
    rss:        [FaRss,                "#F47920"],
    rssBlue:    [FaRss,                "#0078D4"],
    newspaper:  [FaNewspaper,          "#0078D4"],
    csv:        [FaFileCsv,            "#0078D4"],
    csvWhite:   [FaFileCsv,            "#FFFFFF"],
    table:      [FaTable,              "#0078D4"],
    thList:     [FaThList,             "#0078D4"],
    cubes:      [FaCubes,              "#0078D4"],
    cubesWhite: [FaCubes,              "#FFFFFF"],
  };

  for (const [key, [Comp, color]] of Object.entries(iconMap)) {
    icons[key] = await iconToBase64(Comp, color);
  }

  // ─── Create Presentation ──────────────────────────────────────────────
  const pres = new pptxgen();
  pres.layout = "LAYOUT_16x9";
  pres.author = "EXL Service";
  pres.title = "AI Risk Intelligence Platform";

  // ═══════════════════════════════════════════════════════════════════════
  // SLIDE 1: Title Slide
  // ═══════════════════════════════════════════════════════════════════════
  {
    const s = pres.addSlide();
    s.background = { color: C.darkBlue };

    // Top accent bar
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.orange },
    });

    // Left vertical accent
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.7, y: 1.2, w: 0.06, h: 2.6, fill: { color: C.orange },
    });

    // Shield icon
    s.addImage({ data: icons.shield, x: 1.05, y: 1.35, w: 0.65, h: 0.65 });

    // Title
    s.addText("AI Risk Intelligence\nPlatform", {
      x: 1.0, y: 2.1, w: 6.5, h: 1.6, fontSize: 38, fontFace: "Calibri",
      color: C.white, bold: true, lineSpacingMultiple: 1.1, margin: 0,
    });

    // Subtitle
    s.addText("Intelligent Risk Detection, Analysis & Decision Support", {
      x: 1.0, y: 3.75, w: 6.5, h: 0.5, fontSize: 16, fontFace: "Calibri",
      color: C.midGray, margin: 0,
    });

    // Bottom bar
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0, y: 5.0, w: 10, h: 0.625, fill: { color: "15213A" },
    });
    s.addText("Confidential  |  EXL Service", {
      x: 0.7, y: 5.08, w: 4, h: 0.45, fontSize: 10, fontFace: "Calibri",
      color: C.midGray, valign: "middle",
    });

    // Decorative circle cluster (top-right)
    s.addShape(pres.shapes.OVAL, {
      x: 7.8, y: 0.5, w: 2.5, h: 2.5,
      fill: { color: C.accentBlue, transparency: 85 },
    });
    s.addShape(pres.shapes.OVAL, {
      x: 8.5, y: 1.8, w: 1.8, h: 1.8,
      fill: { color: C.orange, transparency: 88 },
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SLIDE 2: The Challenge — Why AI Risk Intelligence Matters
  // ═══════════════════════════════════════════════════════════════════════
  {
    const s = pres.addSlide();
    s.background = { color: C.white };

    // Header bar
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.orange },
    });

    // Title
    s.addText("The Challenge", {
      x: 0.7, y: 0.35, w: 8, h: 0.6, fontSize: 28, fontFace: "Calibri",
      color: C.darkBlue, bold: true, margin: 0,
    });
    s.addText("Why AI Risk Intelligence Matters", {
      x: 0.7, y: 0.85, w: 8, h: 0.4, fontSize: 14, fontFace: "Calibri",
      color: C.subtleText, margin: 0,
    });

    // 4 challenge cards — 2x2 grid
    const challenges = [
      { icon: "warning",  title: "Volume Overload",       body: "Thousands of risk signals daily from regulatory feeds, news, market data, and internal systems" },
      { icon: "clock",    title: "Delayed Response",       body: "Manual analysis creates dangerous lag between emerging threats and organizational awareness" },
      { icon: "globeBlue",title: "Fragmented Landscape",   body: "Risk data scattered across siloed departments with no unified view of interconnected threats" },
      { icon: "lightbulb",title: "Hidden Connections",     body: "Critical relationships between risks, entities, and regions remain invisible in traditional approaches" },
    ];

    const cardW = 4.05, cardH = 1.65, startX = 0.7, gapX = 0.5, startY = 1.55, gapY = 0.35;
    challenges.forEach((c, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const cx = startX + col * (cardW + gapX);
      const cy = startY + row * (cardH + gapY);

      // Card background
      s.addShape(pres.shapes.RECTANGLE, {
        x: cx, y: cy, w: cardW, h: cardH,
        fill: { color: C.offWhite }, shadow: subtleShadow(),
      });
      // Left accent
      s.addShape(pres.shapes.RECTANGLE, {
        x: cx, y: cy, w: 0.06, h: cardH, fill: { color: C.orange },
      });
      // Icon
      s.addImage({ data: icons[c.icon], x: cx + 0.25, y: cy + 0.25, w: 0.35, h: 0.35 });
      // Title
      s.addText(c.title, {
        x: cx + 0.75, y: cy + 0.2, w: cardW - 1.0, h: 0.4,
        fontSize: 14, fontFace: "Calibri", color: C.darkBlue, bold: true, margin: 0,
      });
      // Body
      s.addText(c.body, {
        x: cx + 0.25, y: cy + 0.7, w: cardW - 0.5, h: 0.85,
        fontSize: 11, fontFace: "Calibri", color: C.bodyText, margin: 0,
        lineSpacingMultiple: 1.2,
      });
    });

    // Bottom stat callout
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.7, y: 4.7, w: 8.6, h: 0.65,
      fill: { color: C.darkBlue },
    });
    s.addText([
      { text: "73% ", options: { bold: true, color: C.orange, fontSize: 18 } },
      { text: "of financial institutions report challenges in timely identification of emerging risks", options: { color: C.white, fontSize: 12 } },
    ], {
      x: 1.0, y: 4.72, w: 8, h: 0.6, fontFace: "Calibri", valign: "middle", margin: 0,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SLIDE 3: Platform Overview
  // ═══════════════════════════════════════════════════════════════════════
  {
    const s = pres.addSlide();
    s.background = { color: C.white };

    s.addShape(pres.shapes.RECTANGLE, {
      x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.orange },
    });

    s.addText("Platform Overview", {
      x: 0.7, y: 0.35, w: 8, h: 0.6, fontSize: 28, fontFace: "Calibri",
      color: C.darkBlue, bold: true, margin: 0,
    });
    s.addText("End-to-End AI-Powered Risk Intelligence", {
      x: 0.7, y: 0.85, w: 8, h: 0.4, fontSize: 14, fontFace: "Calibri",
      color: C.subtleText, margin: 0,
    });

    // Pipeline flow — horizontal
    const steps = [
      { icon: "search",   label: "Ingest\nSignals" },
      { icon: "brainBlue", label: "AI\nAnalysis" },
      { icon: "graphBlue", label: "Knowledge\nGraph" },
      { icon: "tacho",    label: "Risk\nDashboard" },
      { icon: "robotBlue", label: "AI\nCopilot" },
    ];

    const pipeY = 1.65, boxW = 1.4, boxH = 1.3, gap = 0.35;
    const totalW = steps.length * boxW + (steps.length - 1) * gap;
    const pipeStartX = (10 - totalW) / 2;

    steps.forEach((st, i) => {
      const bx = pipeStartX + i * (boxW + gap);

      // Box
      s.addShape(pres.shapes.RECTANGLE, {
        x: bx, y: pipeY, w: boxW, h: boxH,
        fill: { color: C.offWhite }, shadow: subtleShadow(),
      });
      // Top accent
      s.addShape(pres.shapes.RECTANGLE, {
        x: bx, y: pipeY, w: boxW, h: 0.05, fill: { color: C.accentBlue },
      });
      // Icon
      s.addImage({ data: icons[st.icon], x: bx + (boxW - 0.4) / 2, y: pipeY + 0.2, w: 0.4, h: 0.4 });
      // Label
      s.addText(st.label, {
        x: bx, y: pipeY + 0.7, w: boxW, h: 0.55,
        fontSize: 11, fontFace: "Calibri", color: C.darkBlue, bold: true,
        align: "center", valign: "top", margin: 0,
      });

      // Arrow between boxes
      if (i < steps.length - 1) {
        s.addShape(pres.shapes.LINE, {
          x: bx + boxW + 0.03, y: pipeY + boxH / 2,
          w: gap - 0.06, h: 0,
          line: { color: C.accentBlue, width: 2 },
        });
      }
    });

    // Description area below
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.7, y: 3.3, w: 8.6, h: 2.0,
      fill: { color: C.offWhite }, shadow: subtleShadow(),
    });

    const descCols = [
      { title: "Automated Ingestion", body: "RSS feeds, regulatory bulletins, and news sources processed by Celery workers on configurable schedules" },
      { title: "AI-Powered Analysis", body: "OpenAI-driven NLP pipeline extracts risk entities, severity, categories, and sentiment from raw signals" },
      { title: "Graph Intelligence", body: "Neo4j knowledge graph maps relationships between risks, entities, regions, and signals for deep analysis" },
    ];

    descCols.forEach((d, i) => {
      const dx = 1.0 + i * 2.85;
      s.addText(d.title, {
        x: dx, y: 3.5, w: 2.55, h: 0.35,
        fontSize: 12, fontFace: "Calibri", color: C.accentBlue, bold: true, margin: 0,
      });
      s.addText(d.body, {
        x: dx, y: 3.85, w: 2.55, h: 1.2,
        fontSize: 10, fontFace: "Calibri", color: C.bodyText, margin: 0,
        lineSpacingMultiple: 1.3,
      });
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SLIDE 4: Key Features
  // ═══════════════════════════════════════════════════════════════════════
  {
    const s = pres.addSlide();
    s.background = { color: C.white };

    s.addShape(pres.shapes.RECTANGLE, {
      x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.orange },
    });

    s.addText("Key Features", {
      x: 0.7, y: 0.35, w: 8, h: 0.6, fontSize: 28, fontFace: "Calibri",
      color: C.darkBlue, bold: true, margin: 0,
    });

    const features = [
      { icon: "tacho",     title: "Risk Dashboard",          body: "Real-time KPIs, severity heatmaps, trend charts, and alerts at a glance" },
      { icon: "file",      title: "Risk Management",         body: "Full CRUD with filtering by severity, category, and alert level" },
      { icon: "graphBlue", title: "Knowledge Graph",         body: "Interactive force-directed graph with search, filtering, and node exploration" },
      { icon: "robotBlue", title: "AI Copilot",              body: "Conversational RAG assistant with SSE streaming and contextual risk answers" },
      { icon: "cogsBlue",  title: "Signal Pipeline",         body: "Celery-powered async processing with configurable RSS sources and schedules" },
      { icon: "network",   title: "Smart Alerts & Digest",   body: "Automated daily/weekly digest emails with configurable alert thresholds" },
    ];

    const fCardW = 2.6, fCardH = 1.7, fStartX = 0.7, fGap = 0.3, fStartY = 1.25;
    features.forEach((f, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      const fx = fStartX + col * (fCardW + fGap);
      const fy = fStartY + row * (fCardH + fGap);

      // Card
      s.addShape(pres.shapes.RECTANGLE, {
        x: fx, y: fy, w: fCardW, h: fCardH,
        fill: { color: C.offWhite }, shadow: subtleShadow(),
      });

      // Icon circle
      s.addShape(pres.shapes.OVAL, {
        x: fx + 0.2, y: fy + 0.2, w: 0.5, h: 0.5,
        fill: { color: "E6F0FA" },
      });
      s.addImage({ data: icons[f.icon], x: fx + 0.28, y: fy + 0.28, w: 0.34, h: 0.34 });

      // Title
      s.addText(f.title, {
        x: fx + 0.2, y: fy + 0.8, w: fCardW - 0.4, h: 0.35,
        fontSize: 13, fontFace: "Calibri", color: C.darkBlue, bold: true, margin: 0,
      });
      // Body
      s.addText(f.body, {
        x: fx + 0.2, y: fy + 1.1, w: fCardW - 0.4, h: 0.55,
        fontSize: 10, fontFace: "Calibri", color: C.bodyText, margin: 0,
        lineSpacingMultiple: 1.2,
      });
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SLIDE 5: Data Ingestion & Document Upload
  // ═══════════════════════════════════════════════════════════════════════
  {
    const s = pres.addSlide();
    s.background = { color: C.white };

    s.addShape(pres.shapes.RECTANGLE, {
      x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.orange },
    });

    s.addText("Data Ingestion & Upload", {
      x: 0.7, y: 0.35, w: 8, h: 0.6, fontSize: 28, fontFace: "Calibri",
      color: C.darkBlue, bold: true, margin: 0,
    });
    s.addText("Flexible Multi-Source Data Collection", {
      x: 0.7, y: 0.85, w: 8, h: 0.4, fontSize: 14, fontFace: "Calibri",
      color: C.subtleText, margin: 0,
    });

    // ── Left: Upload mockup ──────────────────────────────────────────
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.7, y: 1.45, w: 4.3, h: 3.6,
      fill: { color: C.offWhite }, shadow: cardShadow(),
    });

    // Upload header bar
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.7, y: 1.45, w: 4.3, h: 0.5, fill: { color: C.darkBlue },
    });
    s.addImage({ data: icons.uploadWh, x: 0.95, y: 1.52, w: 0.3, h: 0.3 });
    s.addText("Upload Documents & CSV Data", {
      x: 1.35, y: 1.5, w: 3.3, h: 0.4, fontSize: 12, fontFace: "Calibri",
      color: C.white, bold: true, margin: 0, valign: "middle",
    });

    // Drag & drop zone
    s.addShape(pres.shapes.RECTANGLE, {
      x: 1.1, y: 2.2, w: 3.5, h: 1.2,
      fill: { color: C.white },
      line: { color: C.accentBlue, width: 1.5, dashType: "dash" },
    });
    s.addImage({ data: icons.upload, x: 2.55, y: 2.35, w: 0.5, h: 0.5 });
    s.addText("Drag & drop CSV files here", {
      x: 1.1, y: 2.85, w: 3.5, h: 0.3, fontSize: 11, fontFace: "Calibri",
      color: C.accentBlue, align: "center", margin: 0,
    });
    s.addText("or click to browse files", {
      x: 1.1, y: 3.1, w: 3.5, h: 0.25, fontSize: 9, fontFace: "Calibri",
      color: C.subtleText, align: "center", margin: 0,
    });

    // CSV type pills
    const csvTypes = ["Model KPIs", "Fraud Alerts", "Credit Metrics", "Data Quality", "Op. Incidents"];
    const pillStartX = 1.1, pillY = 3.6, pillW = 1.1, pillH = 0.3, pillGap = 0.08;
    csvTypes.forEach((t, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      const px = pillStartX + col * (pillW + pillGap);
      const py = pillY + row * (pillH + 0.08);
      s.addShape(pres.shapes.RECTANGLE, {
        x: px, y: py, w: pillW, h: pillH,
        fill: { color: "E6F0FA" },
      });
      s.addText(t, {
        x: px, y: py, w: pillW, h: pillH,
        fontSize: 8, fontFace: "Calibri", color: C.accentBlue, bold: true,
        align: "center", valign: "middle", margin: 0,
      });
    });

    // Upload stats row
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.7, y: 4.45, w: 4.3, h: 0.55, fill: { color: "E6F0FA" },
    });
    s.addText([
      { text: "Smart Deduplication  ", options: { bold: true, fontSize: 9, color: C.accentBlue } },
      { text: "— automatically detects and skips duplicate signals via content hashing", options: { fontSize: 9, color: C.bodyText } },
    ], {
      x: 1.0, y: 4.48, w: 3.8, h: 0.5, fontFace: "Calibri", margin: 0, valign: "middle",
    });

    // ── Right: Data Sources ──────────────────────────────────────────
    const sources = [
      { icon: "rssBlue",   title: "RSS Feeds",       body: "9 regulatory feeds from BIS, ECB, and Reuters — auto-fetched on configurable schedules", count: "9 feeds" },
      { icon: "newspaper", title: "NewsAPI",          body: "6 risk category queries pulling latest articles across credit, fraud, regulatory, cyber, market, climate", count: "6 queries" },
      { icon: "csv",       title: "CSV Upload",       body: "5 validated signal types with schema enforcement: Model KPIs, Fraud, Credit, Data Quality, Incidents", count: "5 types" },
      { icon: "database",  title: "Data Sources API", body: "RESTful management of all sources — create, toggle, configure intervals, and seed defaults", count: "API" },
    ];

    sources.forEach((src, i) => {
      const sy = 1.45 + i * 0.92;
      s.addShape(pres.shapes.RECTANGLE, {
        x: 5.3, y: sy, w: 4.3, h: 0.82,
        fill: { color: C.offWhite }, shadow: subtleShadow(),
      });
      s.addShape(pres.shapes.RECTANGLE, {
        x: 5.3, y: sy, w: 0.05, h: 0.82, fill: { color: C.orange },
      });
      s.addImage({ data: icons[src.icon], x: 5.55, y: sy + 0.18, w: 0.3, h: 0.3 });
      s.addText(src.title, {
        x: 6.0, y: sy + 0.08, w: 2.6, h: 0.3,
        fontSize: 12, fontFace: "Calibri", color: C.darkBlue, bold: true, margin: 0,
      });
      // Badge
      s.addShape(pres.shapes.RECTANGLE, {
        x: 8.9, y: sy + 0.12, w: 0.55, h: 0.22,
        fill: { color: C.orange },
      });
      s.addText(src.count, {
        x: 8.9, y: sy + 0.12, w: 0.55, h: 0.22,
        fontSize: 7, fontFace: "Calibri", color: C.white, bold: true,
        align: "center", valign: "middle", margin: 0,
      });
      s.addText(src.body, {
        x: 6.0, y: sy + 0.4, w: 3.4, h: 0.38,
        fontSize: 9, fontFace: "Calibri", color: C.bodyText, margin: 0,
      });
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SLIDE 6: Data Points & Intelligence Coverage
  // ═══════════════════════════════════════════════════════════════════════
  {
    const s = pres.addSlide();
    s.background = { color: C.white };

    s.addShape(pres.shapes.RECTANGLE, {
      x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.orange },
    });

    s.addText("Data Points & Intelligence", {
      x: 0.7, y: 0.35, w: 8, h: 0.6, fontSize: 28, fontFace: "Calibri",
      color: C.darkBlue, bold: true, margin: 0,
    });
    s.addText("Comprehensive Data Model Powering Risk Intelligence", {
      x: 0.7, y: 0.85, w: 8, h: 0.4, fontSize: 14, fontFace: "Calibri",
      color: C.subtleText, margin: 0,
    });

    // ── Top: 4 data entity cards ─────────────────────────────────────
    const entities = [
      {
        icon: "thList", title: "Raw Signals",
        fields: ["Source Type (RSS, NewsAPI, CSV)", "Title & Content", "Published Date", "Content Hash (dedup)", "Processing Status", "Metadata JSON"],
        accent: C.accentBlue,
      },
      {
        icon: "shieldDark", title: "Risk Items",
        fields: ["Category (8 types)", "Severity (1–10)", "Confidence (0–1)", "Sentiment (-1 to +1)", "Alert Level", "Entities & Regions"],
        accent: "EF4444",
      },
      {
        icon: "cubes", title: "Entities",
        fields: ["Name & Aliases", "Type (company, regulation,\nregion, industry, person)", "Risk Connections", "Graph Relationships"],
        accent: C.orange,
      },
      {
        icon: "network", title: "Knowledge Graph",
        fields: ["Risk ↔ Entity links", "Entity ↔ Region links", "Signal ↔ Risk links", "Severity propagation", "Cascade analysis", "Neighborhood queries"],
        accent: "22C55E",
      },
    ];

    const eCardW = 2.15, eCardH = 2.9, eStartX = 0.7, eGap = 0.2;
    entities.forEach((ent, i) => {
      const ex = eStartX + i * (eCardW + eGap);
      const ey = 1.4;

      // Card
      s.addShape(pres.shapes.RECTANGLE, {
        x: ex, y: ey, w: eCardW, h: eCardH,
        fill: { color: C.offWhite }, shadow: subtleShadow(),
      });
      // Top accent
      s.addShape(pres.shapes.RECTANGLE, {
        x: ex, y: ey, w: eCardW, h: 0.06, fill: { color: ent.accent },
      });
      // Icon circle
      s.addShape(pres.shapes.OVAL, {
        x: ex + (eCardW - 0.45) / 2, y: ey + 0.2, w: 0.45, h: 0.45,
        fill: { color: "E6F0FA" },
      });
      s.addImage({ data: icons[ent.icon], x: ex + (eCardW - 0.3) / 2, y: ey + 0.28, w: 0.3, h: 0.3 });
      // Title
      s.addText(ent.title, {
        x: ex, y: ey + 0.75, w: eCardW, h: 0.35,
        fontSize: 13, fontFace: "Calibri", color: C.darkBlue, bold: true,
        align: "center", margin: 0,
      });
      // Fields list
      const fieldTexts = ent.fields.map((f, j) => ({
        text: f + (j < ent.fields.length - 1 ? "\n" : ""),
        options: { bullet: true, fontSize: 9, color: C.bodyText, breakLine: j < ent.fields.length - 1 },
      }));
      s.addText(fieldTexts, {
        x: ex + 0.15, y: ey + 1.1, w: eCardW - 0.3, h: 1.7,
        fontFace: "Calibri", margin: 0, lineSpacingMultiple: 1.15, valign: "top",
      });
    });

    // ── Bottom: Risk categories bar ──────────────────────────────────
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.7, y: 4.55, w: 8.6, h: 0.85, fill: { color: C.darkBlue },
    });
    s.addText("8 Risk Categories Tracked", {
      x: 0.7, y: 4.55, w: 8.6, h: 0.3, fontSize: 10, fontFace: "Calibri",
      color: C.midGray, align: "center", margin: 0, bold: true,
    });

    const riskCats = [
      { label: "Credit", c: "3B82F6" },
      { label: "Fraud", c: "EF4444" },
      { label: "Market", c: "F97316" },
      { label: "Operational", c: "EAB308" },
      { label: "Model", c: "8B5CF6" },
      { label: "Regulatory", c: "0078D4" },
      { label: "Climate", c: "22C55E" },
      { label: "Cyber", c: "EC4899" },
    ];

    const catW = 0.95, catGap = 0.1, catTotalW = 8 * catW + 7 * catGap;
    const catStartX = (10 - catTotalW) / 2;
    riskCats.forEach((rc, i) => {
      const cx = catStartX + i * (catW + catGap);
      s.addShape(pres.shapes.RECTANGLE, {
        x: cx, y: 4.88, w: catW, h: 0.4,
        fill: { color: rc.c, transparency: 15 },
      });
      s.addText(rc.label, {
        x: cx, y: 4.88, w: catW, h: 0.4,
        fontSize: 9, fontFace: "Calibri", color: C.white, bold: true,
        align: "center", valign: "middle", margin: 0,
      });
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SLIDE 7: Knowledge Graph Deep Dive
  // ═══════════════════════════════════════════════════════════════════════
  {
    const s = pres.addSlide();
    s.background = { color: C.white };

    s.addShape(pres.shapes.RECTANGLE, {
      x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.orange },
    });

    s.addText("Knowledge Graph", {
      x: 0.7, y: 0.35, w: 5, h: 0.6, fontSize: 28, fontFace: "Calibri",
      color: C.darkBlue, bold: true, margin: 0,
    });
    s.addText("Mapping the Risk Landscape", {
      x: 0.7, y: 0.85, w: 5, h: 0.4, fontSize: 14, fontFace: "Calibri",
      color: C.subtleText, margin: 0,
    });

    // Left column — capabilities list
    const capabilities = [
      "Interactive force-directed visualization with real-time physics",
      "Multi-label node filtering (Risk, Entity, Region, Signal)",
      "Fuzzy search with instant results and pinned filter chips",
      "Node detail panel with severity, category, sentiment data",
      "Neighborhood expansion to explore connected risk clusters",
      "Neo4j-backed graph database with 100+ relationship types",
    ];

    capabilities.forEach((cap, i) => {
      s.addImage({ data: icons.check, x: 0.7, y: 1.5 + i * 0.55, w: 0.22, h: 0.22 });
      s.addText(cap, {
        x: 1.05, y: 1.45 + i * 0.55, w: 4.2, h: 0.45,
        fontSize: 11, fontFace: "Calibri", color: C.bodyText, margin: 0, valign: "middle",
      });
    });

    // Right side — visual representation box
    s.addShape(pres.shapes.RECTANGLE, {
      x: 5.5, y: 1.35, w: 4.0, h: 3.6,
      fill: { color: C.darkBlue }, shadow: cardShadow(),
    });

    // Simulated graph nodes
    const nodePositions = [
      { x: 6.7, y: 2.2, r: 0.25, c: "EF4444", label: "Risk" },
      { x: 7.8, y: 2.9, r: 0.2, c: "0078D4", label: "Entity" },
      { x: 6.2, y: 3.4, r: 0.22, c: "F47920", label: "Signal" },
      { x: 7.4, y: 3.8, r: 0.18, c: "22C55E", label: "Region" },
      { x: 8.2, y: 2.2, r: 0.15, c: "EF4444", label: "" },
      { x: 6.0, y: 2.6, r: 0.15, c: "0078D4", label: "" },
      { x: 8.4, y: 3.5, r: 0.15, c: "F47920", label: "" },
      { x: 7.0, y: 4.1, r: 0.15, c: "EF4444", label: "" },
    ];

    // Lines between some nodes — use absolute coords to avoid negative w/h
    const edges = [[0,1],[0,2],[1,3],[2,3],[0,5],[1,4],[2,7],[3,6],[4,6],[5,2]];
    edges.forEach(([a,b]) => {
      const na = nodePositions[a], nb = nodePositions[b];
      const x1 = na.x + na.r, y1 = na.y + na.r;
      const x2 = nb.x + nb.r, y2 = nb.y + nb.r;
      const lx = Math.min(x1, x2), ly = Math.min(y1, y2);
      const lw = Math.abs(x2 - x1) || 0.01;
      const lh = Math.abs(y2 - y1) || 0.01;
      s.addShape(pres.shapes.LINE, {
        x: lx, y: ly, w: lw, h: lh,
        line: { color: "FFFFFF", width: 0.5, transparency: 60 },
        flipH: x2 < x1, flipV: y2 < y1,
      });
    });

    // Draw nodes
    nodePositions.forEach((n) => {
      s.addShape(pres.shapes.OVAL, {
        x: n.x, y: n.y, w: n.r * 2, h: n.r * 2,
        fill: { color: n.c, transparency: 20 },
      });
      if (n.label) {
        s.addText(n.label, {
          x: n.x - 0.2, y: n.y + n.r * 2 + 0.02, w: n.r * 2 + 0.4, h: 0.25,
          fontSize: 8, fontFace: "Calibri", color: C.white, align: "center", margin: 0,
        });
      }
    });

    // Legend at bottom — inside the dark box
    s.addText("Interactive Graph Visualization", {
      x: 5.5, y: 4.6, w: 4.0, h: 0.3, fontSize: 9, fontFace: "Calibri",
      color: "B8C5D6", align: "center", italic: true, margin: 0,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SLIDE 6: AI Copilot with RAG
  // ═══════════════════════════════════════════════════════════════════════
  {
    const s = pres.addSlide();
    s.background = { color: C.white };

    s.addShape(pres.shapes.RECTANGLE, {
      x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.orange },
    });

    s.addText("AI Copilot", {
      x: 0.7, y: 0.35, w: 8, h: 0.6, fontSize: 28, fontFace: "Calibri",
      color: C.darkBlue, bold: true, margin: 0,
    });
    s.addText("Conversational Risk Intelligence with RAG", {
      x: 0.7, y: 0.85, w: 8, h: 0.4, fontSize: 14, fontFace: "Calibri",
      color: C.subtleText, margin: 0,
    });

    // Left side — chat mockup
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.7, y: 1.45, w: 4.3, h: 3.5,
      fill: { color: C.darkBlue }, shadow: cardShadow(),
    });

    // Chat header
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.7, y: 1.45, w: 4.3, h: 0.5, fill: { color: "15213A" },
    });
    s.addImage({ data: icons.robot, x: 0.9, y: 1.52, w: 0.3, h: 0.3 });
    s.addText("AI Risk Copilot", {
      x: 1.3, y: 1.5, w: 3, h: 0.4, fontSize: 12, fontFace: "Calibri",
      color: C.white, bold: true, margin: 0, valign: "middle",
    });

    // User message
    s.addShape(pres.shapes.RECTANGLE, {
      x: 2.5, y: 2.15, w: 2.2, h: 0.45,
      fill: { color: C.accentBlue },
    });
    s.addText("What are the top critical risks?", {
      x: 2.55, y: 2.18, w: 2.1, h: 0.4, fontSize: 9, fontFace: "Calibri",
      color: C.white, margin: 0, valign: "middle",
    });

    // Bot response
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.9, y: 2.75, w: 3.3, h: 1.8,
      fill: { color: "1E3352" },
    });
    s.addText([
      { text: "Based on your portfolio analysis:\n", options: { bold: true, fontSize: 9, color: C.white, breakLine: true } },
      { text: "1. Cybersecurity — Severity 9/10\n", options: { fontSize: 8, color: "EF4444", breakLine: true } },
      { text: "2. Regulatory Compliance — Severity 8/10\n", options: { fontSize: 8, color: "F97316", breakLine: true } },
      { text: "3. Market Volatility — Severity 7/10\n", options: { fontSize: 8, color: "EAB308", breakLine: true } },
      { text: "\nI recommend prioritizing the cybersecurity ", options: { fontSize: 9, color: "B8C5D6" } },
      { text: "risk cluster as it connects to 12 entities.", options: { fontSize: 9, color: "B8C5D6" } },
    ], {
      x: 1.0, y: 2.85, w: 3.1, h: 1.6, fontFace: "Calibri", margin: 0,
      lineSpacingMultiple: 1.3,
    });

    // Right side — feature list
    const ragFeatures = [
      { icon: "brainBlue",  title: "RAG Architecture",      body: "Retrieval-Augmented Generation using Qdrant vector store for contextual, grounded responses" },
      { icon: "boltWhite",  title: "Real-Time Streaming",   body: "Server-Sent Events (SSE) for token-by-token response streaming with typing indicators" },
      { icon: "graphBlue",  title: "Graph-Aware Context",   body: "Queries enriched with knowledge graph relationships for comprehensive risk analysis" },
      { icon: "database",   title: "Source Attribution",    body: "Every response backed by traceable sources from ingested risk signals and documents" },
    ];

    ragFeatures.forEach((f, i) => {
      const fy = 1.45 + i * 0.88;
      s.addShape(pres.shapes.RECTANGLE, {
        x: 5.3, y: fy, w: 4.3, h: 0.78,
        fill: { color: C.offWhite }, shadow: subtleShadow(),
      });
      s.addShape(pres.shapes.RECTANGLE, {
        x: 5.3, y: fy, w: 0.05, h: 0.78, fill: { color: C.accentBlue },
      });
      s.addImage({ data: icons[f.icon], x: 5.55, y: fy + 0.15, w: 0.3, h: 0.3 });
      s.addText(f.title, {
        x: 6.0, y: fy + 0.08, w: 3.4, h: 0.3,
        fontSize: 12, fontFace: "Calibri", color: C.darkBlue, bold: true, margin: 0,
      });
      s.addText(f.body, {
        x: 6.0, y: fy + 0.38, w: 3.4, h: 0.38,
        fontSize: 9, fontFace: "Calibri", color: C.bodyText, margin: 0,
      });
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SLIDE 7: Technical Architecture
  // ═══════════════════════════════════════════════════════════════════════
  {
    const s = pres.addSlide();
    s.background = { color: C.white };

    s.addShape(pres.shapes.RECTANGLE, {
      x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.orange },
    });

    s.addText("Technical Architecture", {
      x: 0.7, y: 0.35, w: 8, h: 0.6, fontSize: 28, fontFace: "Calibri",
      color: C.darkBlue, bold: true, margin: 0,
    });

    // Three tier rows
    const tiers = [
      {
        label: "Frontend", color: C.accentBlue, y: 1.2,
        items: [
          { name: "Next.js 15", sub: "React Framework" },
          { name: "Tailwind CSS", sub: "Styling" },
          { name: "Zustand", sub: "State Management" },
          { name: "React Force Graph", sub: "Visualization" },
        ],
      },
      {
        label: "Backend", color: C.darkBlue, y: 2.55,
        items: [
          { name: "FastAPI", sub: "REST API" },
          { name: "Celery + Redis", sub: "Task Queue" },
          { name: "OpenAI GPT-4", sub: "AI/NLP Engine" },
          { name: "LangChain", sub: "RAG Pipeline" },
        ],
      },
      {
        label: "Data Layer", color: C.orange, y: 3.9,
        items: [
          { name: "Neo4j", sub: "Graph Database" },
          { name: "Qdrant", sub: "Vector Store" },
          { name: "PostgreSQL", sub: "Relational DB" },
          { name: "Redis", sub: "Cache & Broker" },
        ],
      },
    ];

    tiers.forEach((tier) => {
      // Tier label
      s.addShape(pres.shapes.RECTANGLE, {
        x: 0.7, y: tier.y, w: 1.3, h: 1.0,
        fill: { color: tier.color },
      });
      s.addText(tier.label, {
        x: 0.7, y: tier.y, w: 1.3, h: 1.0,
        fontSize: 12, fontFace: "Calibri", color: C.white, bold: true,
        align: "center", valign: "middle", margin: 0,
      });

      // Items
      const itemW = 1.7, itemGap = 0.2, itemStartX = 2.3;
      tier.items.forEach((item, j) => {
        const ix = itemStartX + j * (itemW + itemGap);
        s.addShape(pres.shapes.RECTANGLE, {
          x: ix, y: tier.y, w: itemW, h: 1.0,
          fill: { color: C.offWhite }, shadow: subtleShadow(),
        });
        s.addText(item.name, {
          x: ix, y: tier.y + 0.15, w: itemW, h: 0.4,
          fontSize: 12, fontFace: "Calibri", color: C.darkBlue, bold: true,
          align: "center", margin: 0,
        });
        s.addText(item.sub, {
          x: ix, y: tier.y + 0.55, w: itemW, h: 0.3,
          fontSize: 9, fontFace: "Calibri", color: C.subtleText,
          align: "center", margin: 0,
        });
      });
    });

    // Connecting arrows between tiers
    [1.2, 2.55].forEach((ty) => {
      s.addShape(pres.shapes.LINE, {
        x: 5, y: ty + 1.0, w: 0, h: 0.35,
        line: { color: C.midGray, width: 1.5 },
      });
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SLIDE 8: Benefits & ROI
  // ═══════════════════════════════════════════════════════════════════════
  {
    const s = pres.addSlide();
    s.background = { color: C.white };

    s.addShape(pres.shapes.RECTANGLE, {
      x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.orange },
    });

    s.addText("Benefits & ROI", {
      x: 0.7, y: 0.35, w: 8, h: 0.6, fontSize: 28, fontFace: "Calibri",
      color: C.darkBlue, bold: true, margin: 0,
    });

    // Big stat callouts — top row
    const stats = [
      { value: "10x",  label: "Faster Risk\nIdentification", color: C.accentBlue },
      { value: "60%",  label: "Reduction in\nManual Analysis", color: C.orange },
      { value: "85%",  label: "Accuracy in Risk\nClassification",  color: "22C55E" },
      { value: "24/7", label: "Continuous\nMonitoring", color: C.darkBlue },
    ];

    const statW = 2.0, statGap = 0.4, statStartX = (10 - 4 * statW - 3 * statGap) / 2;
    stats.forEach((st, i) => {
      const sx = statStartX + i * (statW + statGap);

      s.addShape(pres.shapes.RECTANGLE, {
        x: sx, y: 1.2, w: statW, h: 1.6,
        fill: { color: C.offWhite }, shadow: subtleShadow(),
      });
      s.addShape(pres.shapes.RECTANGLE, {
        x: sx, y: 1.2, w: statW, h: 0.06, fill: { color: st.color },
      });
      s.addText(st.value, {
        x: sx, y: 1.4, w: statW, h: 0.7,
        fontSize: 36, fontFace: "Calibri", color: st.color, bold: true,
        align: "center", margin: 0,
      });
      s.addText(st.label, {
        x: sx, y: 2.15, w: statW, h: 0.55,
        fontSize: 11, fontFace: "Calibri", color: C.bodyText,
        align: "center", margin: 0, lineSpacingMultiple: 1.2,
      });
    });

    // Benefits list — bottom section
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.7, y: 3.15, w: 8.6, h: 2.15,
      fill: { color: C.darkBlue },
    });

    const benefits = [
      "Unified risk view eliminates information silos across departments",
      "AI-powered analysis reduces time-to-insight from days to minutes",
      "Knowledge graph reveals hidden risk interconnections and cascading effects",
      "Proactive alerting enables early intervention before risks materialize",
      "RAG-powered copilot provides instant, contextual answers to risk queries",
    ];

    benefits.forEach((b, i) => {
      s.addImage({ data: icons.checkWhite, x: 1.0, y: 3.3 + i * 0.4, w: 0.2, h: 0.2 });
      s.addText(b, {
        x: 1.35, y: 3.27 + i * 0.4, w: 7.5, h: 0.38,
        fontSize: 11, fontFace: "Calibri", color: C.white, margin: 0, valign: "middle",
      });
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SLIDE 9: Roadmap & Next Steps
  // ═══════════════════════════════════════════════════════════════════════
  {
    const s = pres.addSlide();
    s.background = { color: C.darkBlue };

    s.addShape(pres.shapes.RECTANGLE, {
      x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.orange },
    });

    s.addText("Roadmap & Next Steps", {
      x: 0.7, y: 0.35, w: 8, h: 0.6, fontSize: 28, fontFace: "Calibri",
      color: C.white, bold: true, margin: 0,
    });

    // Timeline phases
    const phases = [
      {
        phase: "Phase 1 — Current", status: "Live",
        items: ["Risk Dashboard & Analytics", "Signal Processing Pipeline", "Knowledge Graph Visualization", "AI Copilot with RAG"],
      },
      {
        phase: "Phase 2 — Q2 2026", status: "Planned",
        items: ["Advanced ML Risk Scoring", "Predictive Risk Modeling", "Custom Report Generation", "Multi-tenant Architecture"],
      },
      {
        phase: "Phase 3 — Q3 2026", status: "Future",
        items: ["Real-time Risk Monitoring", "Integration with GRC Tools", "Mobile App Companion", "Regulatory Auto-Compliance"],
      },
    ];

    const phW = 2.7, phGap = 0.3, phStartX = 0.7;
    phases.forEach((ph, i) => {
      const px = phStartX + i * (phW + phGap);

      // Phase card
      s.addShape(pres.shapes.RECTANGLE, {
        x: px, y: 1.25, w: phW, h: 3.5,
        fill: { color: "1E3352" }, shadow: cardShadow(),
      });

      // Phase header
      s.addShape(pres.shapes.RECTANGLE, {
        x: px, y: 1.25, w: phW, h: 0.65,
        fill: { color: i === 0 ? C.accentBlue : i === 1 ? C.orange : "2E5090" },
      });
      s.addText(ph.phase, {
        x: px + 0.15, y: 1.3, w: phW - 0.3, h: 0.35,
        fontSize: 13, fontFace: "Calibri", color: C.white, bold: true, margin: 0,
      });
      s.addText(ph.status, {
        x: px + 0.15, y: 1.58, w: phW - 0.3, h: 0.25,
        fontSize: 10, fontFace: "Calibri", color: C.midGray, margin: 0,
      });

      // Items
      ph.items.forEach((item, j) => {
        s.addImage({ data: icons.checkWhite, x: px + 0.2, y: 2.15 + j * 0.6, w: 0.18, h: 0.18 });
        s.addText(item, {
          x: px + 0.5, y: 2.1 + j * 0.6, w: phW - 0.7, h: 0.45,
          fontSize: 11, fontFace: "Calibri", color: C.white, margin: 0, valign: "middle",
        });
      });
    });

    // Bottom CTA
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0, y: 5.0, w: 10, h: 0.625, fill: { color: "15213A" },
    });
    s.addImage({ data: icons.rocket, x: 3.3, y: 5.08, w: 0.35, h: 0.35 });
    s.addText("Ready to transform your risk management?", {
      x: 3.75, y: 5.05, w: 4.5, h: 0.5, fontSize: 14, fontFace: "Calibri",
      color: C.white, bold: true, valign: "middle", margin: 0,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SAVE
  // ═══════════════════════════════════════════════════════════════════════
  const outPath = "C:\\Vishnu\\Claude\\ai_risk_intelligence\\AI_Risk_Intelligence_Platform.pptx";
  await pres.writeFile({ fileName: outPath });
  console.log("✅ Presentation saved to:", outPath);
}

main().catch((err) => {
  console.error("❌ Error:", err);
  process.exit(1);
});

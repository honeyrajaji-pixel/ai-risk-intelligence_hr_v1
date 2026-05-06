const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");

// Icon imports
const { FaShieldAlt, FaBrain, FaBolt, FaChartLine, FaExclamationTriangle, FaRocket, FaCogs, FaCheckCircle, FaEye, FaClock, FaGlobe, FaDatabase } = require("react-icons/fa");

// --- Color Palette: Midnight Executive ---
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
  darkText: "1A1A2E",
  bodyText: "3A3A5C",
};

// --- Icon helper ---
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

// --- Shadow factory (never reuse objects) ---
const makeShadow = () => ({ type: "outer", blur: 8, offset: 3, angle: 135, color: "000000", opacity: 0.12 });
const makeCardShadow = () => ({ type: "outer", blur: 6, offset: 2, angle: 135, color: "000000", opacity: 0.1 });

async function buildDeck() {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_16x9";
  pres.author = "AI Risk Intelligence Platform";
  pres.title = "AI Risk Intelligence Platform - Executive Overview";

  // Pre-render icons
  const icons = {
    shield: await iconToBase64Png(FaShieldAlt, C.white),
    brain: await iconToBase64Png(FaBrain, C.white),
    bolt: await iconToBase64Png(FaBolt, C.white),
    chart: await iconToBase64Png(FaChartLine, C.white),
    warning: await iconToBase64Png(FaExclamationTriangle, C.gold),
    rocket: await iconToBase64Png(FaRocket, C.white),
    cogs: await iconToBase64Png(FaCogs, C.white),
    check: await iconToBase64Png(FaCheckCircle, C.green),
    eye: await iconToBase64Png(FaEye, C.accent),
    clock: await iconToBase64Png(FaClock, C.accent),
    globe: await iconToBase64Png(FaGlobe, C.accent),
    db: await iconToBase64Png(FaDatabase, C.white),
    shieldAccent: await iconToBase64Png(FaShieldAlt, C.accent),
    brainAccent: await iconToBase64Png(FaBrain, C.accent),
    boltAccent: await iconToBase64Png(FaBolt, C.accent),
    chartAccent: await iconToBase64Png(FaChartLine, C.accent),
    warningAccent: await iconToBase64Png(FaExclamationTriangle, C.red),
    checkAccent: await iconToBase64Png(FaCheckCircle, C.green),
    rocketAccent: await iconToBase64Png(FaRocket, C.accent),
  };

  // ============================================================
  // SLIDE 1: Title Slide
  // ============================================================
  let slide = pres.addSlide();
  slide.background = { color: C.deepNavy };

  // Decorative shapes
  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.accent } });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 5.565, w: 10, h: 0.06, fill: { color: C.accent } });

  // Shield icon
  slide.addImage({ data: icons.shield, x: 4.5, y: 0.6, w: 1, h: 1 });

  // Title
  slide.addText("AI Risk Intelligence Platform", {
    x: 0.8, y: 1.8, w: 8.4, h: 1,
    fontSize: 38, fontFace: "Trebuchet MS", bold: true,
    color: C.white, align: "center", margin: 0,
  });

  // Subtitle
  slide.addText("Early Warning & Continuous Risk Monitoring", {
    x: 1.5, y: 2.8, w: 7, h: 0.6,
    fontSize: 20, fontFace: "Calibri", color: C.ice, align: "center", margin: 0,
  });

  // Divider
  slide.addShape(pres.shapes.LINE, { x: 3.5, y: 3.6, w: 3, h: 0, line: { color: C.accent, width: 2 } });

  // Tagline
  slide.addText("Executive Overview", {
    x: 2, y: 3.9, w: 6, h: 0.5,
    fontSize: 16, fontFace: "Calibri", color: C.muted, align: "center",
    charSpacing: 4, margin: 0,
  });

  // Date
  slide.addText("April 2026", {
    x: 7, y: 5.1, w: 2.5, h: 0.4,
    fontSize: 11, fontFace: "Calibri", color: C.muted, align: "right", margin: 0,
  });


  // ============================================================
  // SLIDE 2: The Problem
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };

  // Header bar
  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.accent } });

  slide.addText("The Problem", {
    x: 0.7, y: 0.3, w: 8, h: 0.7,
    fontSize: 32, fontFace: "Trebuchet MS", bold: true, color: C.navy, margin: 0,
  });

  slide.addText("Financial institutions face an overwhelming volume of risk signals with limited capacity to respond in real-time.", {
    x: 0.7, y: 1.0, w: 8.6, h: 0.6,
    fontSize: 14, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // Problem cards - 2x2 grid
  const problems = [
    { icon: icons.warningAccent, title: "Information Overload", desc: "Thousands of regulatory updates, news events, and market signals daily across multiple regions and domains" },
    { icon: icons.clock, title: "Delayed Response", desc: "Manual monitoring creates hours-to-days lag between signal emergence and organizational awareness" },
    { icon: icons.globe, title: "Fragmented Coverage", desc: "Risk data spread across siloed teams, tools, and geographies with no unified view" },
    { icon: icons.eye, title: "Blind Spots", desc: "Emerging risks in cyber, climate, and model domains slip through traditional monitoring frameworks" },
  ];

  const cardW = 4.1;
  const cardH = 1.6;
  problems.forEach((p, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = 0.7 + col * 4.4;
    const cy = 1.9 + row * 1.85;

    slide.addShape(pres.shapes.RECTANGLE, {
      x: cx, y: cy, w: cardW, h: cardH,
      fill: { color: C.lightBg },
      shadow: makeCardShadow(),
    });
    slide.addShape(pres.shapes.RECTANGLE, { x: cx, y: cy, w: 0.07, h: cardH, fill: { color: C.accent } });

    slide.addImage({ data: p.icon, x: cx + 0.3, y: cy + 0.25, w: 0.4, h: 0.4 });
    slide.addText(p.title, {
      x: cx + 0.85, y: cy + 0.2, w: cardW - 1.1, h: 0.4,
      fontSize: 15, fontFace: "Calibri", bold: true, color: C.navy, margin: 0,
    });
    slide.addText(p.desc, {
      x: cx + 0.3, y: cy + 0.75, w: cardW - 0.6, h: 0.7,
      fontSize: 11, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });


  // ============================================================
  // SLIDE 3: Our Approach
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };

  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.accent } });

  slide.addText("Our Approach", {
    x: 0.7, y: 0.3, w: 8, h: 0.7,
    fontSize: 32, fontFace: "Trebuchet MS", bold: true, color: C.navy, margin: 0,
  });

  slide.addText("An AI-powered platform that continuously monitors, analyzes, and alerts on risk signals in real-time.", {
    x: 0.7, y: 1.0, w: 8.6, h: 0.5,
    fontSize: 14, fontFace: "Calibri", color: C.bodyText, margin: 0,
  });

  // 3-column approach
  const approaches = [
    { icon: icons.db, title: "Ingest", desc: "Automated collection from 34+ sources including RSS feeds, news APIs, and regulatory bodies" },
    { icon: icons.brainAccent, title: "Analyze", desc: "LLM-powered multi-agent pipeline classifies, scores severity, and maps domain impacts" },
    { icon: icons.boltAccent, title: "Act", desc: "Real-time alerts, KRI breach detection, scenario simulation, and intelligence briefings" },
  ];

  const approachIcons = [icons.db, icons.brain, icons.bolt];
  approaches.forEach((a, i) => {
    const cx = 0.7 + i * 3.1;
    const cw = 2.7;

    // Card
    slide.addShape(pres.shapes.RECTANGLE, {
      x: cx, y: 1.75, w: cw, h: 3.2,
      fill: { color: C.lightBg },
      shadow: makeCardShadow(),
    });

    // Icon circle
    slide.addShape(pres.shapes.OVAL, {
      x: cx + cw / 2 - 0.45, y: 2.0, w: 0.9, h: 0.9,
      fill: { color: C.navy },
    });
    slide.addImage({ data: approachIcons[i], x: cx + cw / 2 - 0.25, y: 2.2, w: 0.5, h: 0.5 });

    // Step number
    slide.addText(`0${i + 1}`, {
      x: cx, y: 3.1, w: cw, h: 0.4,
      fontSize: 12, fontFace: "Calibri", color: C.muted, align: "center", margin: 0,
    });

    // Title
    slide.addText(a.title, {
      x: cx + 0.2, y: 3.45, w: cw - 0.4, h: 0.4,
      fontSize: 18, fontFace: "Trebuchet MS", bold: true, color: C.navy, align: "center", margin: 0,
    });

    // Description
    slide.addText(a.desc, {
      x: cx + 0.25, y: 3.9, w: cw - 0.5, h: 0.9,
      fontSize: 11.5, fontFace: "Calibri", color: C.bodyText, align: "center", margin: 0,
    });

    // Arrow between cards
    if (i < 2) {
      slide.addText("\u25B6", {
        x: cx + cw + 0.05, y: 2.8, w: 0.4, h: 0.4,
        fontSize: 20, color: C.accent, align: "center", valign: "middle", margin: 0,
      });
    }
  });


  // ============================================================
  // SLIDE 4: The Solution - Key Capabilities
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };

  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.accent } });

  slide.addText("The Solution", {
    x: 0.7, y: 0.3, w: 8, h: 0.7,
    fontSize: 32, fontFace: "Trebuchet MS", bold: true, color: C.navy, margin: 0,
  });

  // 6 capability cards in 3x2 grid
  const capabilities = [
    { icon: icons.chartAccent, title: "Live Dashboard", desc: "Real-time risk radar, heatmaps, severity trends, and domain-level drill-downs" },
    { icon: icons.warningAccent, title: "Smart Alerts", desc: "Severity-based alerts with escalation workflows, auto-severity bumps, and notification system" },
    { icon: icons.shieldAccent, title: "KRI Monitoring", desc: "24 Key Risk Indicators with traffic-light thresholds, auto-recalculation, and trend history" },
    { icon: icons.rocketAccent, title: "Scenario Simulation", desc: "8 pre-built what-if scenarios with projected KRI impacts and AI-generated narratives" },
    { icon: icons.brainAccent, title: "AI Copilot", desc: "Natural language chat interface to query risks, compare scenarios, and get instant answers" },
    { icon: icons.checkAccent, title: "Intelligence Briefings", desc: "Automated daily briefings and digests summarizing risk landscape changes" },
  ];

  capabilities.forEach((cap, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const cx = 0.5 + col * 3.15;
    const cy = 1.2 + row * 2.0;
    const cw = 2.85;
    const ch = 1.75;

    slide.addShape(pres.shapes.RECTANGLE, {
      x: cx, y: cy, w: cw, h: ch,
      fill: { color: C.cardBg },
      shadow: makeCardShadow(),
    });

    slide.addImage({ data: cap.icon, x: cx + 0.25, y: cy + 0.2, w: 0.38, h: 0.38 });
    slide.addText(cap.title, {
      x: cx + 0.75, y: cy + 0.18, w: cw - 1.0, h: 0.4,
      fontSize: 14, fontFace: "Calibri", bold: true, color: C.navy, margin: 0,
    });
    slide.addText(cap.desc, {
      x: cx + 0.25, y: cy + 0.7, w: cw - 0.5, h: 0.85,
      fontSize: 11, fontFace: "Calibri", color: C.bodyText, margin: 0,
    });
  });


  // ============================================================
  // SLIDE 5: Platform at a Glance (Key Metrics)
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.deepNavy };

  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.gold } });

  slide.addText("Platform at a Glance", {
    x: 0.7, y: 0.3, w: 8, h: 0.7,
    fontSize: 32, fontFace: "Trebuchet MS", bold: true, color: C.white, margin: 0,
  });

  // Big stat callouts - 2 rows of 3
  const stats = [
    { value: "1,928", label: "Risks Tracked", sub: "Continuously updated" },
    { value: "34", label: "Data Sources", sub: "RSS, NewsAPI, CSV uploads" },
    { value: "5", label: "Risk Domains", sub: "Retail, Corporate, Insurance, Wealth, Treasury" },
    { value: "24", label: "KRI Metrics", sub: "Traffic-light thresholds" },
    { value: "8", label: "Scenarios", sub: "What-if simulations" },
    { value: "15", label: "Regulations", sub: "Compliance mappings" },
  ];

  stats.forEach((s, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const cx = 0.5 + col * 3.15;
    const cy = 1.4 + row * 2.0;

    slide.addShape(pres.shapes.RECTANGLE, {
      x: cx, y: cy, w: 2.85, h: 1.7,
      fill: { color: C.navy },
      shadow: makeCardShadow(),
    });
    slide.addShape(pres.shapes.RECTANGLE, { x: cx, y: cy, w: 2.85, h: 0.06, fill: { color: C.gold } });

    slide.addText(s.value, {
      x: cx, y: cy + 0.2, w: 2.85, h: 0.7,
      fontSize: 40, fontFace: "Trebuchet MS", bold: true, color: C.gold, align: "center", margin: 0,
    });
    slide.addText(s.label, {
      x: cx, y: cy + 0.85, w: 2.85, h: 0.35,
      fontSize: 14, fontFace: "Calibri", bold: true, color: C.white, align: "center", margin: 0,
    });
    slide.addText(s.sub, {
      x: cx, y: cy + 1.2, w: 2.85, h: 0.3,
      fontSize: 10, fontFace: "Calibri", color: C.muted, align: "center", margin: 0,
    });
  });


  // ============================================================
  // SLIDE 6: Value Proposition
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.white };

  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.accent } });

  slide.addText("Why It Matters", {
    x: 0.7, y: 0.3, w: 8, h: 0.7,
    fontSize: 32, fontFace: "Trebuchet MS", bold: true, color: C.navy, margin: 0,
  });

  // Before/After comparison
  // Before column
  slide.addShape(pres.shapes.RECTANGLE, {
    x: 0.7, y: 1.2, w: 4.1, h: 3.8,
    fill: { color: "FFF5F5" },
    shadow: makeCardShadow(),
  });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: 1.2, w: 4.1, h: 0.5, fill: { color: C.red } });
  slide.addText("WITHOUT THE PLATFORM", {
    x: 0.7, y: 1.2, w: 4.1, h: 0.5,
    fontSize: 13, fontFace: "Calibri", bold: true, color: C.white, align: "center", valign: "middle", margin: 0,
  });

  const befores = [
    "Manual scanning of news and regulatory sites",
    "Hours-to-days delay in risk identification",
    "Inconsistent severity assessments across teams",
    "Spreadsheet-based KRI tracking",
    "Reactive crisis management",
    "No cross-domain impact visibility",
  ];
  befores.forEach((b, i) => {
    slide.addText("\u2717  " + b, {
      x: 1.0, y: 1.9 + i * 0.5, w: 3.5, h: 0.4,
      fontSize: 11.5, fontFace: "Calibri", color: C.red, margin: 0,
    });
  });

  // After column
  slide.addShape(pres.shapes.RECTANGLE, {
    x: 5.2, y: 1.2, w: 4.1, h: 3.8,
    fill: { color: "F0FFF4" },
    shadow: makeCardShadow(),
  });
  slide.addShape(pres.shapes.RECTANGLE, { x: 5.2, y: 1.2, w: 4.1, h: 0.5, fill: { color: C.green } });
  slide.addText("WITH THE PLATFORM", {
    x: 5.2, y: 1.2, w: 4.1, h: 0.5,
    fontSize: 13, fontFace: "Calibri", bold: true, color: C.white, align: "center", valign: "middle", margin: 0,
  });

  const afters = [
    "Automated 24/7 monitoring of 34+ sources",
    "Real-time AI-powered signal processing",
    "Consistent severity scoring with recency weighting",
    "Live KRI dashboards with trend analysis",
    "Proactive scenario-based preparedness",
    "Full cross-domain impact mapping across 5 domains",
  ];
  afters.forEach((a, i) => {
    slide.addText("\u2713  " + a, {
      x: 5.5, y: 1.9 + i * 0.5, w: 3.5, h: 0.4,
      fontSize: 11.5, fontFace: "Calibri", color: C.green, margin: 0,
    });
  });


  // ============================================================
  // SLIDE 7: Closing / CTA
  // ============================================================
  slide = pres.addSlide();
  slide.background = { color: C.deepNavy };

  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 0.06, fill: { color: C.accent } });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 5.565, w: 10, h: 0.06, fill: { color: C.accent } });

  slide.addImage({ data: icons.shield, x: 4.5, y: 1.0, w: 1, h: 1 });

  slide.addText("AI-Driven Risk Intelligence", {
    x: 1, y: 2.2, w: 8, h: 0.8,
    fontSize: 34, fontFace: "Trebuchet MS", bold: true, color: C.white, align: "center", margin: 0,
  });

  slide.addText("Turning information overload into actionable insight.", {
    x: 1.5, y: 3.1, w: 7, h: 0.5,
    fontSize: 18, fontFace: "Calibri", italic: true, color: C.ice, align: "center", margin: 0,
  });

  slide.addShape(pres.shapes.LINE, { x: 3.5, y: 3.8, w: 3, h: 0, line: { color: C.accent, width: 2 } });

  slide.addText("Ready for Demo", {
    x: 2.5, y: 4.1, w: 5, h: 0.5,
    fontSize: 16, fontFace: "Calibri", color: C.gold, align: "center", charSpacing: 3, margin: 0,
  });

  slide.addText("April 2026", {
    x: 7, y: 5.1, w: 2.5, h: 0.4,
    fontSize: 11, fontFace: "Calibri", color: C.muted, align: "right", margin: 0,
  });


  // Write file
  await pres.writeFile({ fileName: "C:/Vishnu/Claude/ai_risk_intelligence/decks/ARIP_Executive_Overview.pptx" });
  console.log("Executive deck created successfully!");
}

buildDeck().catch(console.error);

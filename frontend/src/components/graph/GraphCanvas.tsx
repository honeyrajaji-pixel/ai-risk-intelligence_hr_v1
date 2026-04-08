"use client";

import { useRef, useEffect, useCallback, useMemo } from "react";
import ForceGraph2D, {
  type NodeObject,
  type LinkObject,
} from "react-force-graph-2d";
import type { GraphNode, GraphEdge } from "@/lib/types";

/* ── colour palette ──────────────────────────────────────── */
const NODE_COLORS: Record<string, string> = {
  Risk: "#ef4444",
  Entity: "#818cf8", // softer indigo
  Region: "#34d399", // softer green
  Signal: "#c084fc", // softer purple
};
const NODE_COLORS_DIM: Record<string, string> = {
  Risk: "#7f1d1d",
  Entity: "#312e81",
  Region: "#064e3b",
  Signal: "#581c87",
};
const EDGE_COLORS: Record<string, string> = {
  AFFECTS: "rgba(239,68,68,0.35)",
  ORIGINATES_FROM: "rgba(168,85,247,0.3)",
  CORRELATED_WITH: "rgba(245,158,11,0.4)",
};
const DEFAULT_EDGE_COLOR = "rgba(82,82,82,0.25)";

/* ── types ───────────────────────────────────────────────── */
type GNode = NodeObject &
  GraphNode & { x?: number; y?: number };
type GLink = LinkObject & GraphEdge;

interface GraphCanvasProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  selectedNodeId?: string | null;
  onNodeClick?: (node: GraphNode) => void;
  onNodeDoubleClick?: (node: GraphNode) => void;
  width: number;
  height: number;
  isDark?: boolean;
}

export default function GraphCanvas({
  nodes,
  edges,
  selectedNodeId,
  onNodeClick,
  onNodeDoubleClick,
  width,
  height,
  isDark = true,
}: GraphCanvasProps) {
  const fgRef = useRef<any>(undefined);

  /* ── build graph data ─────────────────────────────────── */
  const graphData = useMemo(() => {
    const nodeIds = new Set(nodes.map((n) => n.id || n.name || ""));
    const gNodes: GNode[] = nodes.map((n) => ({
      ...n,
      id: n.id || n.name || "",
    }));
    const gLinks: GLink[] = edges.filter(
      (e) => nodeIds.has(String(e.source)) && nodeIds.has(String(e.target)),
    );
    return { nodes: gNodes, links: gLinks };
  }, [nodes, edges]);

  /* ── warm-up & zoom ───────────────────────────────────── */
  useEffect(() => {
    const fg = fgRef.current;
    if (fg && graphData.nodes.length > 0) {
      setTimeout(() => fg.zoomToFit(400, 80), 800);
      setTimeout(() => fg.zoomToFit(400, 80), 2000);
    }
  }, [graphData.nodes, graphData.links]);

  /* ── node size helper ─────────────────────────────────── */
  const getNodeRadius = useCallback((node: GNode): number => {
    const label = node._labels?.[0];
    if (label === "Risk") {
      const sev = node.severity ?? 5;
      return 5 + (sev / 10) * 8; // 5-13
    }
    if (label === "Entity") {
      const rc = node.risk_count ?? 1;
      return 5 + Math.min(rc, 20) * 0.35; // 5-12
    }
    if (label === "Region") return 7;
    return 5;
  }, []);

  /* ── custom node painter ──────────────────────────────── */
  const paintNode = useCallback(
    (node: GNode, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const label = node._labels?.[0] || "Entity";
      const color = NODE_COLORS[label] || "#818cf8";
      const dimColor = NODE_COLORS_DIM[label] || "#312e81";
      const r = getNodeRadius(node);
      const x = node.x ?? 0;
      const y = node.y ?? 0;
      const isSelected =
        selectedNodeId != null &&
        (node.id === selectedNodeId || node.name === selectedNodeId);

      // ── Outer glow for selected node ──
      if (isSelected) {
        ctx.beginPath();
        ctx.arc(x, y, r + 6, 0, 2 * Math.PI);
        ctx.fillStyle = `${color}22`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, r + 3, 0, 2 * Math.PI);
        ctx.fillStyle = `${color}44`;
        ctx.fill();
      }

      // ── Radial gradient fill ──
      const grad = ctx.createRadialGradient(
        x - r * 0.3,
        y - r * 0.3,
        r * 0.1,
        x,
        y,
        r,
      );
      grad.addColorStop(0, color);
      grad.addColorStop(1, dimColor);

      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = grad;
      ctx.fill();

      // ── Subtle ring ──
      ctx.strokeStyle = isSelected ? color : `${color}66`;
      ctx.lineWidth = isSelected ? 1.5 : 0.5;
      ctx.stroke();

      // ── Severity indicator (inner ring for Risk) ──
      if (label === "Risk" && node.severity != null && node.severity >= 7) {
        ctx.beginPath();
        ctx.arc(x, y, r + 1.5, 0, 2 * Math.PI);
        ctx.strokeStyle = "#fbbf24"; // amber warning ring
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // ── Label ── always show at decent zoom, short labels at low zoom ──
      const displayName = node.title || node.name || node.id || "";
      let showLabel = false;
      let maxLen = 20;

      if (globalScale > 2.5) {
        showLabel = true;
        maxLen = 30;
      } else if (globalScale > 1.2) {
        showLabel = true;
        maxLen = 18;
      } else if (isSelected || r > 8) {
        // Always show label for selected or large nodes
        showLabel = true;
        maxLen = 14;
      }

      if (showLabel) {
        const truncated =
          displayName.length > maxLen
            ? displayName.slice(0, maxLen - 1) + "…"
            : displayName;
        const fontSize = Math.min(Math.max(11 / globalScale, 2.5), 5);
        ctx.font = `500 ${fontSize}px "Inter", system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";

        // Text shadow for readability
        ctx.fillStyle = isDark ? "rgba(0,0,0,0.7)" : "rgba(255,255,255,0.8)";
        ctx.fillText(truncated, x + 0.3, y + r + 2.3);
        ctx.fillStyle = isDark ? "#d4d4d8" : "#27272a";
        ctx.fillText(truncated, x, y + r + 2);
      }
    },
    [selectedNodeId, getNodeRadius, isDark],
  );

  /* ── custom link painter ─────────────────────────────── */
  const paintLink = useCallback(
    (link: GLink, ctx: CanvasRenderingContext2D) => {
      const src = link.source as any;
      const tgt = link.target as any;
      if (!src?.x || !tgt?.x) return;

      const color = EDGE_COLORS[link.type] || DEFAULT_EDGE_COLOR;
      ctx.beginPath();
      ctx.moveTo(src.x, src.y);
      ctx.lineTo(tgt.x, tgt.y);
      ctx.strokeStyle = color;
      ctx.lineWidth = link.type === "CORRELATED_WITH" ? 1.5 : 0.8;
      ctx.stroke();

      // Arrow
      const angle = Math.atan2(tgt.y - src.y, tgt.x - src.x);
      const arrowLen = 4;
      const arrowPos = 0.85;
      const ax = src.x + (tgt.x - src.x) * arrowPos;
      const ay = src.y + (tgt.y - src.y) * arrowPos;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(
        ax - arrowLen * Math.cos(angle - Math.PI / 7),
        ay - arrowLen * Math.sin(angle - Math.PI / 7),
      );
      ctx.lineTo(
        ax - arrowLen * Math.cos(angle + Math.PI / 7),
        ay - arrowLen * Math.sin(angle + Math.PI / 7),
      );
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    },
    [],
  );

  /* ── edge colour (for hover tooltip) ─────────────────── */
  const linkColor = useCallback((link: GLink) => {
    return EDGE_COLORS[link.type] || DEFAULT_EDGE_COLOR;
  }, []);

  /* ── events ───────────────────────────────────────────── */
  const lastClickTime = useRef(0);
  const lastClickId = useRef<string | null>(null);

  const handleNodeClick = useCallback(
    (node: NodeObject) => {
      const now = Date.now();
      const nodeId = (node as GNode).id || (node as GNode).name || "";
      if (
        now - lastClickTime.current < 400 &&
        lastClickId.current === nodeId
      ) {
        onNodeDoubleClick?.(node as GNode);
      } else {
        onNodeClick?.(node as GNode);
      }
      lastClickTime.current = now;
      lastClickId.current = nodeId;
    },
    [onNodeClick, onNodeDoubleClick],
  );

  if (width < 10 || height < 10) return null;

  return (
    <ForceGraph2D
      ref={fgRef}
      graphData={graphData}
      width={width}
      height={height}
      backgroundColor={isDark ? "#09090b" : "#fafafa"}
      nodeCanvasObject={paintNode}
      nodePointerAreaPaint={(node: GNode, color, ctx) => {
        const r = getNodeRadius(node);
        ctx.beginPath();
        ctx.arc(node.x ?? 0, node.y ?? 0, r + 8, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.fill();
      }}
      nodeLabel={(node: GNode) => {
        const label = node._labels?.[0] || "Node";
        const name = node.title || node.name || node.id || "";
        const sev =
          node.severity != null ? ` · Severity: ${node.severity}/10` : "";
        const type = node.type ? ` · ${node.type}` : "";
        return `[${label}] ${name}${sev}${type}`;
      }}
      linkCanvasObject={paintLink}
      linkColor={linkColor as any}
      linkWidth={0.8}
      onNodeClick={handleNodeClick}
      cooldownTicks={80}
      warmupTicks={50}
      d3AlphaDecay={0.025}
      d3VelocityDecay={0.35}
      d3AlphaMin={0.001}
      enableNodeDrag={true}
    />
  );
}

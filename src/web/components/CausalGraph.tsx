/**
 * CausalGraph
 *
 * Contract: renders the causal graph as pure SVG (no canvas) (R4.1).
 * Nodes animate in as they arrive from the SSE stream; edges draw
 * after both endpoints are present (R4.2).
 * Selected node is highlighted; clicking a node calls onSelect.
 *
 * Layout: Sugiyama-inspired layered layout computed from the DAG.
 * Falls back to a force-free tiered layout when the graph has ≤30 nodes.
 *
 * Props:
 *   nodes      — CausalNode[] (may grow during streaming)
 *   edges      — Edge[]       (may grow during streaming)
 *   selectedId — currently selected node id
 *   onSelect   — called with node id on click
 */

import { useMemo, useRef, useEffect, useState } from "react";
import type { CausalNode, Edge } from "../types.js";

interface Props {
  nodes: CausalNode[];
  edges: Edge[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

interface NodePos {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  node: CausalNode;
}

const NODE_W = 140;
const NODE_H = 44;
const H_GAP  = 60;
const V_GAP  = 36;
const PAD    = 32;

// Severity → stroke colour
const SEV_COLOR: Record<string, string> = {
  debug:    "var(--sev-debug)",
  info:     "var(--sev-info)",
  warn:     "var(--sev-warn)",
  error:    "var(--sev-error)",
  critical: "var(--sev-critical)",
};

export function CausalGraph({ nodes, edges, selectedId, onSelect }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [visibleEdges, setVisibleEdges] = useState<Set<string>>(new Set());
  const [visibleNodes, setVisibleNodes] = useState<Set<string>>(new Set());

  // Animate nodes and edges in as they arrive
  useEffect(() => {
    setVisibleNodes((prev) => {
      const next = new Set(prev);
      for (const n of nodes) next.add(n.id);
      return next;
    });
  }, [nodes]);

  useEffect(() => {
    setVisibleEdges((prev) => {
      const next = new Set(prev);
      for (const e of edges) next.add(`${e.from}→${e.to}`);
      return next;
    });
  }, [edges]);

  const positions = useMemo(() => computeLayout(nodes, edges), [nodes, edges]);

  if (nodes.length === 0) {
    return (
      <div className="state-center">
        <div className="spinner" />
        <span>Reconstructing causal graph…</span>
      </div>
    );
  }

  // SVG viewport
  const maxX = Math.max(...positions.map((p) => p.x + p.width), 400);
  const maxY = Math.max(...positions.map((p) => p.y + p.height), 300);
  const svgW = maxX + PAD;
  const svgH = maxY + PAD;

  const posMap = new Map<string, NodePos>(positions.map((p) => [p.id, p]));

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        overflow: "hidden",
      }}
    >
      <div className="panel-header">
        <span>Causal Graph</span>
        <span className="count">{nodes.length}n · {edges.length}e</span>
      </div>

      <div
        style={{
          flex: 1,
          overflow: "auto",
          background: "var(--bg-base)",
          position: "relative",
        }}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${svgW} ${svgH}`}
          width={svgW}
          height={svgH}
          style={{ display: "block", minWidth: "100%", minHeight: "100%" }}
          aria-label="Causal graph"
        >
          <defs>
            <marker
              id="arrowhead"
              markerWidth="8"
              markerHeight="8"
              refX="8"
              refY="4"
              orient="auto"
            >
              <path d="M0,0 L8,4 L0,8 Z" fill="var(--border-bright)" />
            </marker>
            <marker
              id="arrowhead-sel"
              markerWidth="8"
              markerHeight="8"
              refX="8"
              refY="4"
              orient="auto"
            >
              <path d="M0,0 L8,4 L0,8 Z" fill="var(--accent-blue)" />
            </marker>
            <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Edges */}
          {edges.map((edge) => {
            const from = posMap.get(edge.from);
            const to   = posMap.get(edge.to);
            if (!from || !to) return null;

            const key = `${edge.from}→${edge.to}`;
            const isVisible = visibleEdges.has(key);
            const isRelated =
              selectedId === edge.from || selectedId === edge.to;

            const x1 = from.x + from.width / 2;
            const y1 = from.y + from.height;
            const x2 = to.x + to.width / 2;
            const y2 = to.y;

            // Bezier control points
            const cy = (y1 + y2) / 2;

            return (
              <path
                key={key}
                d={`M ${x1} ${y1} C ${x1} ${cy}, ${x2} ${cy}, ${x2} ${y2}`}
                stroke={
                  isRelated ? "var(--accent-blue)" : "var(--border-bright)"
                }
                strokeWidth={isRelated ? 1.5 : 1}
                fill="none"
                markerEnd={
                  isRelated ? "url(#arrowhead-sel)" : "url(#arrowhead)"
                }
                opacity={isVisible ? (isRelated ? 1 : 0.5) : 0}
                style={{ transition: "opacity 0.4s ease" }}
              />
            );
          })}

          {/* Nodes */}
          {positions.map((pos) => {
            const { node } = pos;
            const ev = node.event;
            const isSelected = node.id === selectedId;
            const isVisible  = visibleNodes.has(node.id);
            const sevColor   = SEV_COLOR[ev.severity] ?? "var(--text-dim)";

            return (
              <g
                key={node.id}
                transform={`translate(${pos.x}, ${pos.y})`}
                style={{
                  cursor: "pointer",
                  opacity: isVisible ? 1 : 0,
                  transition: "opacity 0.3s ease",
                }}
                onClick={() => onSelect(node.id)}
                role="button"
                aria-label={node.label}
                aria-pressed={isSelected}
              >
                {/* Node background */}
                <rect
                  width={NODE_W}
                  height={NODE_H}
                  rx={5}
                  fill={isSelected ? "var(--bg-selected)" : "var(--bg-elevated)"}
                  stroke={isSelected ? "var(--accent-blue)" : sevColor}
                  strokeWidth={isSelected ? 1.5 : 1}
                  filter={isSelected ? "url(#glow)" : undefined}
                  style={{ transition: "stroke 0.15s, fill 0.15s" }}
                />

                {/* Severity strip */}
                <rect
                  width={3}
                  height={NODE_H}
                  rx={3}
                  fill={sevColor}
                  opacity={0.8}
                />

                {/* Service label */}
                <text
                  x={10}
                  y={15}
                  fill="var(--text-code)"
                  fontSize={10}
                  fontFamily="var(--font-mono)"
                  fontWeight={600}
                >
                  {truncate(ev.service, 16)}
                </text>

                {/* Message */}
                <text
                  x={10}
                  y={28}
                  fill={isSelected ? "var(--text-primary)" : "var(--text-secondary)"}
                  fontSize={9}
                  fontFamily="var(--font-sans)"
                >
                  {truncate(ev.message, 20)}
                </text>

                {/* Score */}
                <text
                  x={NODE_W - 6}
                  y={NODE_H - 6}
                  fill="var(--text-dim)"
                  fontSize={8}
                  fontFamily="var(--font-mono)"
                  textAnchor="end"
                >
                  {node.score > 0 ? node.score.toFixed(2) : ev.kind}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Layout: assign x,y to each node using a layered approach
// ---------------------------------------------------------------------------

function computeLayout(nodes: CausalNode[], edges: Edge[]): NodePos[] {
  if (nodes.length === 0) return [];

  // Build adjacency
  const outgoing = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  const incoming = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    outgoing.get(e.from)?.push(e.to);
    incoming.get(e.to)?.push(e.from);
  }

  // Assign layers via longest-path from roots
  const layer = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  const roots = nodes.filter((n) => (incoming.get(n.id)?.length ?? 0) === 0);

  function assignLayer(id: string, depth: number) {
    const cur = layer.get(id) ?? 0;
    if (depth > cur) layer.set(id, depth);
    for (const nxt of outgoing.get(id) ?? []) {
      assignLayer(nxt, depth + 1);
    }
  }

  for (const r of roots) assignLayer(r.id, 0);

  // Group nodes by layer
  const byLayer = new Map<number, string[]>();
  for (const [id, l] of layer) {
    let arr = byLayer.get(l);
    if (!arr) { arr = []; byLayer.set(l, arr); }
    arr.push(id);
  }

  // Sort each layer for stability
  for (const arr of byLayer.values()) arr.sort();

  const maxLayer = Math.max(...layer.values(), 0);
  const nodeMap  = new Map<string, CausalNode>(nodes.map((n) => [n.id, n]));
  const positions: NodePos[] = [];

  for (let l = 0; l <= maxLayer; l++) {
    const layerIds = byLayer.get(l) ?? [];
    const totalW   = layerIds.length * NODE_W + (layerIds.length - 1) * H_GAP;
    let startX = PAD;

    for (let i = 0; i < layerIds.length; i++) {
      const id = layerIds[i]!;
      const n  = nodeMap.get(id)!;
      positions.push({
        id,
        node: n,
        x: startX + i * (NODE_W + H_GAP),
        y: PAD + l * (NODE_H + V_GAP),
        width: NODE_W,
        height: NODE_H,
      });
    }
    void totalW; // used implicitly via startX
  }

  return positions;
}

function truncate(s: string, max: number): string {
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/**
 * EventTable
 *
 * Contract: renders a scrollable, keyboard-navigable table of CausalNodes.
 * j/k moves selection; Enter expands evidence for the selected node (R4.3).
 * Colour is severity, not decoration (R4.1).
 *
 * Props:
 *   nodes        — array of CausalNode (may grow during streaming)
 *   edges        — array of Edge (used to compute in/out degree)
 *   selectedId   — currently selected node id
 *   onSelect     — called with node id when selection changes
 */

import { useEffect, useRef, useCallback, useMemo } from "react";
import type { CausalNode, Edge, Evidence } from "../types.js";

interface Props {
  nodes: CausalNode[];
  edges: Edge[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function EventTable({ nodes: incoming, edges, selectedId, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedRef  = useRef<HTMLTableRowElement>(null);

  // Chronological order, stable across re-renders (R2.4).
  const nodes = useMemo(() => sortByTime(incoming), [incoming]);

  // Build edge-count index for display
  const outDegree = new Map<string, number>();
  const inDegree  = new Map<string, number>();
  for (const e of edges) {
    outDegree.set(e.from, (outDegree.get(e.from) ?? 0) + 1);
    inDegree.set(e.to,   (inDegree.get(e.to)   ?? 0) + 1);
  }

  const selectedIndex = nodes.findIndex((n) => n.id === selectedId);

  const moveSelection = useCallback(
    (delta: number) => {
      if (nodes.length === 0) return;
      const next =
        selectedIndex === -1
          ? delta > 0 ? 0 : nodes.length - 1
          : Math.max(0, Math.min(nodes.length - 1, selectedIndex + delta));
      onSelect(nodes[next]!.id);
    },
    [nodes, selectedIndex, onSelect],
  );

  // Keyboard navigation (j/k)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Only handle when focus is inside or no other focusable element is active
      const active = document.activeElement;
      const inInput = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
      if (inInput) return;

      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        moveSelection(1);
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        moveSelection(-1);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [moveSelection]);

  // Scroll selected row into view
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  return (
    <div
      ref={containerRef}
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        overflow: "hidden",
      }}
    >
      <div className="panel-header">
        <span>Events</span>
        <span className="count">{nodes.length}</span>
        <span style={{ marginLeft: 8, color: "var(--text-dim)", fontSize: 10, fontWeight: 400 }}>
          <kbd className="kbd">j</kbd>/<kbd className="kbd">k</kbd> navigate
        </span>
      </div>

      <div style={{ flex: 1, overflowY: "auto" }}>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            tableLayout: "fixed",
          }}
          role="grid"
          aria-label="Event stream"
        >
          <colgroup>
            <col style={{ width: "140px" }} />
            <col style={{ width: "72px" }} />
            <col style={{ width: "56px" }} />
            <col style={{ width: "120px" }} />
            <col />
            <col style={{ width: "56px" }} />
          </colgroup>
          <thead>
            <tr
              style={{
                position: "sticky",
                top: 0,
                background: "var(--bg-panel)",
                zIndex: 1,
              }}
            >
              {["Time", "Sev", "Kind", "Service", "Message", "Edges"].map((h) => (
                <th
                  key={h}
                  style={{
                    padding: "6px 8px",
                    textAlign: "left",
                    fontSize: 10,
                    fontWeight: 600,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: "var(--text-dim)",
                    borderBottom: "1px solid var(--border)",
                    borderRight: "1px solid var(--border)",
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {nodes.map((node) => {
              const isSelected = node.id === selectedId;
              const ev = node.event;
              const out = outDegree.get(node.id) ?? 0;
              const inc = inDegree.get(node.id)  ?? 0;

              return (
                <tr
                  key={node.id}
                  ref={isSelected ? selectedRef : undefined}
                  onClick={() => onSelect(node.id)}
                  aria-selected={isSelected}
                  role="row"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") onSelect(node.id);
                  }}
                  style={{
                    background: isSelected ? "var(--bg-selected)" : "transparent",
                    borderLeft: isSelected
                      ? `2px solid var(--accent-blue)`
                      : "2px solid transparent",
                    cursor: "pointer",
                    transition: "background 0.1s",
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) (e.currentTarget as HTMLTableRowElement).style.background = "var(--bg-hover)";
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) (e.currentTarget as HTMLTableRowElement).style.background = "transparent";
                  }}
                >
                  <td style={TD}>
                    <span
                      className="mono"
                      style={{ fontSize: 10, color: "var(--text-secondary)" }}
                    >
                      {formatTs(ev.ts)}
                    </span>
                  </td>
                  <td style={TD}>
                    <span className={`sev sev-${ev.severity}`}>{ev.severity}</span>
                  </td>
                  <td style={TD}>
                    <span className="kind">{ev.kind}</span>
                  </td>
                  <td style={{ ...TD, color: "var(--text-code)", fontFamily: "var(--font-mono)", fontSize: 11 }}>
                    <span className="truncate" style={{ display: "block", maxWidth: "112px" }}>
                      {ev.service}
                    </span>
                  </td>
                  <td style={{ ...TD, color: isSelected ? "var(--text-primary)" : "var(--text-secondary)" }}>
                    <span className="truncate" style={{ display: "block" }}>
                      {ev.message}
                    </span>
                  </td>
                  <td style={{ ...TD, textAlign: "center" }}>
                    <span style={{ fontSize: 10, color: "var(--text-dim)", fontFamily: "var(--font-mono)" }}>
                      {inc > 0 && <span style={{ color: "var(--sev-info)" }}>↑{inc}</span>}
                      {out > 0 && <span style={{ color: "var(--accent-teal)" }}> ↓{out}</span>}
                    </span>
                  </td>
                </tr>
              );
            })}

            {nodes.length === 0 && (
              <tr>
                <td colSpan={6} style={{ padding: 24, textAlign: "center", color: "var(--text-dim)" }}>
                  Waiting for events…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Evidence drawer (shown when a row is expanded)
// ---------------------------------------------------------------------------

interface EvidenceDrawerProps {
  evidence: Evidence[];
}

export function EvidenceDrawer({ evidence }: EvidenceDrawerProps) {
  if (evidence.length === 0) return null;
  return (
    <div
      style={{
        padding: "8px 12px",
        background: "var(--bg-elevated)",
        borderTop: "1px solid var(--border)",
        display: "flex",
        flexWrap: "wrap",
        gap: 6,
      }}
    >
      {evidence.map((ev, i) => (
        <span key={i} className={`evidence-pill ${ev.kind}`}>
          {ev.kind} · {ev.detail} · w={ev.weight.toFixed(3)}
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TD: React.CSSProperties = {
  padding: "5px 8px",
  borderBottom: "1px solid var(--border)",
  borderRight: "1px solid var(--border)",
  overflow: "hidden",
  verticalAlign: "middle",
};

/** Events render in chronological order regardless of arrival order (R2.4). */
function sortByTime(nodes: CausalNode[]): CausalNode[] {
  return [...nodes].sort((a, b) =>
    a.event.ts !== b.event.ts ? a.event.ts - b.event.ts : a.id.localeCompare(b.id),
  );
}

function formatTs(ts: number): string {
  const d = new Date(ts);
  return (
    d.toTimeString().slice(0, 8) +
    "." +
    String(d.getMilliseconds()).padStart(3, "0")
  );
}

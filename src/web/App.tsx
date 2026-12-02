/**
 * App — root layout component for Séance.
 *
 * Contract: three-column layout (event table | causal graph | narrative).
 * Streams reconstruction via SSE from /api/demo/stream (R4.2).
 * Maintains selected node id and passes it down to all three panes.
 * Keyboard navigation (j/k) is handled in EventTable (R4.3).
 *
 * Layout proportions: 30% | 40% | 30%
 */

import { useState, useMemo } from "react";
import { useReconstruction } from "./hooks/useReconstruction.js";
import { EventTable } from "./components/EventTable.js";
import { CausalGraph } from "./components/CausalGraph.js";
import { NarrativePane } from "./components/NarrativePane.js";
import type { CausalNode } from "./types.js";

// The GitHub Pages build sets VITE_STATIC_DEMO=1: no server exists there, so
// the demo JSON ships beside the bundle and is fetched instead of streamed.
const STATIC_DEMO = import.meta.env["VITE_STATIC_DEMO"] === "1";
const SSE_ENDPOINT = STATIC_DEMO ? "./demo.json" : "/api/demo/stream";

export function App() {
  const { state, restart } = useReconstruction(SSE_ENDPOINT, true, STATIC_DEMO);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const nodeMap = useMemo(
    () => new Map<string, CausalNode>(state.nodes.map((n) => [n.id, n])),
    [state.nodes],
  );

  const handleSelect = (id: string) => setSelectedId((prev) => (prev === id ? null : id));

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        overflow: "hidden",
        background: "var(--bg-base)",
      }}
    >
      {/* ---- Top bar ---- */}
      <header
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "0 20px",
          height: 44,
          borderBottom: "1px solid var(--border)",
          background: "var(--bg-panel)",
          flexShrink: 0,
        }}
      >
        <span
          className="mono"
          style={{
            fontSize: 14,
            fontWeight: 700,
            color: "var(--text-primary)",
            letterSpacing: "0.1em",
          }}
        >
          SÉANCE
        </span>
        <span
          style={{
            fontSize: 11,
            color: "var(--text-dim)",
            borderLeft: "1px solid var(--border)",
            paddingLeft: 12,
          }}
        >
          incident autopsy
        </span>

        <StatusBadge status={state.status} />

        <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
          {state.error && (
            <span style={{ fontSize: 11, color: "var(--sev-error)" }}>
              {state.error}
            </span>
          )}
          <button
            onClick={restart}
            aria-label="Re-run reconstruction"
            style={BTN_STYLE}
          >
            ↺ Re-run
          </button>
        </div>
      </header>

      {/* ---- Three-column body ---- */}
      <main
        style={{
          display: "flex",
          flex: 1,
          overflow: "hidden",
          gap: 0,
        }}
      >
        {/* Left: Event Table */}
        <div
          style={{
            flex: "0 0 30%",
            borderRight: "1px solid var(--border)",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
          data-testid="event-table-panel"
        >
          <EventTable
            nodes={state.nodes}
            edges={state.edges}
            selectedId={selectedId}
            onSelect={handleSelect}
          />
        </div>

        {/* Centre: Causal Graph */}
        <div
          style={{
            flex: "0 0 40%",
            borderRight: "1px solid var(--border)",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
          data-testid="causal-graph-panel"
        >
          <CausalGraph
            nodes={state.nodes}
            edges={state.edges}
            selectedId={selectedId}
            onSelect={handleSelect}
          />
        </div>

        {/* Right: Narrative */}
        <div
          style={{
            flex: "0 0 30%",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
          data-testid="narrative-panel"
        >
          <NarrativePane
            postmortem={state.postmortem}
            hypotheses={state.hypotheses}
            nodeMap={nodeMap}
            onSelectNode={handleSelect}
            streaming={state.status === "streaming"}
          />
        </div>
      </main>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, React.CSSProperties> = {
    idle:      { color: "var(--text-dim)" },
    streaming: { color: "var(--accent-blue)" },
    done:      { color: "var(--accent-teal)" },
    error:     { color: "var(--sev-error)" },
  };
  const labels: Record<string, string> = {
    idle:      "idle",
    streaming: "● streaming",
    done:      "✓ done",
    error:     "✗ error",
  };

  return (
    <span
      className="mono"
      style={{
        fontSize: 10,
        padding: "2px 8px",
        borderRadius: 10,
        background: "var(--bg-elevated)",
        border: "1px solid var(--border)",
        ...(styles[status] ?? {}),
      }}
      data-testid="status-badge"
      data-status={status}
    >
      {labels[status] ?? status}
    </span>
  );
}

const BTN_STYLE: React.CSSProperties = {
  padding: "4px 12px",
  border: "1px solid var(--border-bright)",
  borderRadius: "var(--radius-md)",
  background: "var(--bg-elevated)",
  color: "var(--text-secondary)",
  fontFamily: "var(--font-mono)",
  fontSize: 11,
  cursor: "pointer",
  transition: "background 0.1s, color 0.1s",
};

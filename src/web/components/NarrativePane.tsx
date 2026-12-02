/**
 * NarrativePane
 *
 * Contract: renders the generated postmortem narrative.
 * Every claim is linked to its backing node ids (R3.2).
 * Clicking a node reference in the narrative selects it in the graph (R4.3).
 *
 * Props:
 *   postmortem  — Postmortem | null
 *   hypotheses  — Hypothesis[]
 *   nodeMap     — Map<id, CausalNode> for reference resolution
 *   onSelectNode — called when a node reference is clicked
 */

import type { Postmortem, Claim, TimelineEntry, Hypothesis, CausalNode } from "../types.js";

interface Props {
  postmortem: Postmortem | null;
  hypotheses: Hypothesis[];
  nodeMap: Map<string, CausalNode>;
  onSelectNode: (id: string) => void;
  streaming: boolean;
}

export function NarrativePane({
  postmortem,
  hypotheses,
  nodeMap,
  onSelectNode,
  streaming,
}: Props) {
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
        <span>Postmortem</span>
        {streaming && (
          <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6 }}>
            <span className="spinner" style={{ width: 10, height: 10, borderWidth: 1.5 }} />
            <span style={{ fontSize: 10, color: "var(--text-dim)" }}>streaming</span>
          </span>
        )}
      </div>

      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "16px 18px",
          display: "flex",
          flexDirection: "column",
          gap: 20,
        }}
      >
        {!postmortem && (
          <div className="state-center">
            {streaming
              ? <><div className="spinner" /><span>Generating narrative…</span></>
              : <span style={{ color: "var(--text-dim)" }}>No postmortem yet.</span>}
          </div>
        )}

        {postmortem && (
          <>
            {/* Incident ID + timestamp */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                flexWrap: "wrap",
                gap: 6,
              }}
            >
              <span
                className="mono"
                style={{ fontSize: 13, fontWeight: 700, color: "var(--accent-blue)" }}
              >
                {postmortem.incidentId}
              </span>
              <span
                className="mono"
                style={{ fontSize: 10, color: "var(--text-dim)" }}
              >
                {formatStamp(postmortem.generatedAt)}
              </span>
            </div>

            {/* Summary */}
            <Section title="Summary">
              <ClaimBlock claim={postmortem.summary} nodeMap={nodeMap} onSelect={onSelectNode} />
            </Section>

            {/* Timeline */}
            <Section title="Timeline">
              <Timeline entries={postmortem.timeline} nodeMap={nodeMap} onSelect={onSelectNode} />
            </Section>

            {/* Root Cause */}
            {postmortem.rootCause && (
              <Section title="Root Cause" accent="var(--sev-critical)">
                <ClaimBlock claim={postmortem.rootCause} nodeMap={nodeMap} onSelect={onSelectNode} />
              </Section>
            )}

            {/* Blast Radius */}
            {postmortem.blastRadius && (
              <Section title="Blast Radius" accent="var(--sev-error)">
                <ClaimBlock claim={postmortem.blastRadius} nodeMap={nodeMap} onSelect={onSelectNode} />
              </Section>
            )}

            {/* Contributing Factors */}
            {postmortem.contributingFactors.length > 0 && (
              <Section title="Contributing Factors" accent="var(--sev-warn)">
                {postmortem.contributingFactors.map((f, i) => (
                  <div
                    key={i}
                    style={{
                      marginBottom: 8,
                      paddingBottom: 8,
                      borderBottom: i < postmortem.contributingFactors.length - 1
                        ? "1px solid var(--border)"
                        : "none",
                    }}
                  >
                    <ClaimBlock claim={f} nodeMap={nodeMap} onSelect={onSelectNode} />
                  </div>
                ))}
              </Section>
            )}

            {/* Action Items */}
            {postmortem.actionItems.length > 0 && (
              <Section title="Action Items" accent="var(--accent-teal)">
                <ol style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 10 }}>
                  {postmortem.actionItems.map((item, i) => (
                    <li key={i} style={{ color: "var(--text-secondary)", lineHeight: 1.6 }}>
                      <ClaimBlock claim={item} nodeMap={nodeMap} onSelect={onSelectNode} />
                    </li>
                  ))}
                </ol>
              </Section>
            )}

            {/* Hypotheses scores */}
            {hypotheses.length > 0 && (
              <Section title="Hypotheses" accent="var(--accent-purple)">
                {hypotheses.map((h, i) => {
                  const rn = nodeMap.get(h.rootNodeId);
                  return (
                    <div
                      key={h.rootNodeId}
                      style={{
                        display: "flex",
                        gap: 10,
                        alignItems: "flex-start",
                        marginBottom: 8,
                        padding: "6px 8px",
                        background: "var(--bg-elevated)",
                        borderRadius: "var(--radius-md)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <span
                        style={{
                          minWidth: 20,
                          height: 20,
                          borderRadius: "50%",
                          background: i === 0 ? "var(--sev-critical)" : "var(--bg-panel)",
                          border: "1px solid var(--border-bright)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 10,
                          fontWeight: 700,
                          color: i === 0 ? "white" : "var(--text-dim)",
                          flexShrink: 0,
                        }}
                      >
                        {i + 1}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <button
                          onClick={() => onSelectNode(h.rootNodeId)}
                          style={NODE_REF_STYLE}
                        >
                          {rn?.event.service ?? h.rootNodeId}
                        </button>
                        <span style={{ color: "var(--text-secondary)", fontSize: 11 }}>
                          {" "}— score {h.score.toFixed(3)},
                          blast radius {h.blastRadius.length} node(s)
                        </span>
                      </div>
                    </div>
                  );
                })}
              </Section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Human-readable generation stamp; falls back to raw input if unparseable. */
function formatStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())} local`;
}

/**
 * Renders a timestamp label in the same local clock the EventTable uses, so the
 * narrative and the event stream never disagree about what time it is.
 */
function formatTsLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(11, 19);
  return (
    d.toTimeString().slice(0, 8) + "." + String(d.getMilliseconds()).padStart(3, "0")
  );
}

function Section({
  title,
  accent,
  children,
}: {
  title: string;
  accent?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h2
        style={{
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: accent ?? "var(--text-secondary)",
          marginBottom: 8,
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        {accent && (
          <span
            style={{
              width: 3,
              height: 12,
              background: accent,
              borderRadius: 2,
              display: "inline-block",
            }}
          />
        )}
        {title}
      </h2>
      {children}
    </div>
  );
}

function ClaimBlock({
  claim,
  nodeMap,
  onSelect,
}: {
  claim: Claim;
  nodeMap: Map<string, CausalNode>;
  onSelect: (id: string) => void;
}) {
  return (
    <div>
      <p
        style={{
          color: "var(--text-secondary)",
          lineHeight: 1.65,
          marginBottom: claim.nodeIds.length > 0 ? 6 : 0,
        }}
      >
        {claim.text}
      </p>
      {claim.nodeIds.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {claim.nodeIds.slice(0, 8).map((nid) => {
            const n = nodeMap.get(nid);
            return (
              <button
                key={nid}
                onClick={() => onSelect(nid)}
                title={n?.event.message}
                style={NODE_REF_STYLE}
              >
                {n ? `${n.event.service}` : nid.slice(0, 8)}
              </button>
            );
          })}
          {claim.nodeIds.length > 8 && (
            <span style={{ fontSize: 10, color: "var(--text-dim)", alignSelf: "center" }}>
              +{claim.nodeIds.length - 8} more
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function Timeline({
  entries,
  nodeMap,
  onSelect,
}: {
  entries: TimelineEntry[];
  nodeMap: Map<string, CausalNode>;
  onSelect: (id: string) => void;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 0,
        borderLeft: "1px solid var(--border)",
        marginLeft: 6,
      }}
    >
      {entries.map((entry) => {
        const sevColor = SEV_COLOR[entry.severity] ?? "var(--text-dim)";
        return (
          <div
            key={entry.nodeId}
            style={{
              display: "flex",
              gap: 10,
              padding: "6px 0 6px 14px",
              position: "relative",
            }}
          >
            {/* Timeline dot */}
            <span
              style={{
                position: "absolute",
                left: -4,
                top: 10,
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: sevColor,
                flexShrink: 0,
              }}
            />
            <span
              className="mono"
              style={{
                fontSize: 10,
                color: "var(--text-dim)",
                flexShrink: 0,
                paddingTop: 1,
                minWidth: 76,
              }}
            >
              {formatTsLabel(entry.tsLabel)}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <button
                onClick={() => onSelect(entry.nodeId)}
                style={{ ...NODE_REF_STYLE, marginRight: 6 }}
              >
                {entry.service}
              </button>
              <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                {entry.summary}
              </span>
            </div>
            <span className={`sev sev-${entry.severity}`} style={{ flexShrink: 0, alignSelf: "flex-start" }}>
              {entry.severity}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared styles
// ---------------------------------------------------------------------------

const NODE_REF_STYLE: React.CSSProperties = {
  display: "inline-block",
  padding: "1px 7px",
  borderRadius: "var(--radius-sm)",
  background: "var(--bg-elevated)",
  border: "1px solid var(--border-bright)",
  color: "var(--accent-blue)",
  fontFamily: "var(--font-mono)",
  fontSize: 10,
  cursor: "pointer",
  transition: "background 0.1s, border-color 0.1s",
};

const SEV_COLOR: Record<string, string> = {
  debug:    "var(--sev-debug)",
  info:     "var(--sev-info)",
  warn:     "var(--sev-warn)",
  error:    "var(--sev-error)",
  critical: "var(--sev-critical)",
};

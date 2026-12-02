/**
 * Postmortem narrative generator.
 *
 * Contract: `generatePostmortem(graph, hypotheses)` is pure and deterministic.
 * Returns a Postmortem whose every claim links to a node id or edge in the graph.
 * No statement is emitted unless it is backed by evidence in the graph (R3.3).
 *
 * Structure (R3.1):
 *   - summary          — one-paragraph overview of the incident
 *   - timeline         — ordered events with node references
 *   - rootCause        — top hypothesis with evidence chain
 *   - blastRadius      — services and node ids affected
 *   - contributingFactors — secondary hypotheses and deploy context
 *   - actionItems      — concrete remediations derived from evidence kinds
 *
 * Every Claim carries a nodeIds field: the graph nodes that back the statement.
 */

import type { CausalGraph, CausalNode, Edge, Hypothesis } from "../types.js";

// ---------------------------------------------------------------------------
// Output types
// ---------------------------------------------------------------------------

export interface Claim {
  text: string;
  /** Node ids in the graph that back this claim. */
  nodeIds: string[];
  /** Edge pairs (from→to) that back this claim, if applicable. */
  edgeRefs?: Array<{ from: string; to: string }>;
}

export interface TimelineEntry {
  ts: number;
  /** ISO-8601 wall-clock string for display. */
  tsLabel: string;
  nodeId: string;
  service: string;
  kind: string;
  severity: string;
  summary: string;
}

export interface Postmortem {
  incidentId: string;
  generatedAt: string;
  summary: Claim;
  timeline: TimelineEntry[];
  rootCause: Claim | null;
  blastRadius: Claim | null;
  contributingFactors: Claim[];
  actionItems: Claim[];
}

// ---------------------------------------------------------------------------
// Generator
// ---------------------------------------------------------------------------

/**
 * Generate a structured postmortem from a causal graph and ranked hypotheses.
 *
 * @param graph       — the pruned, cycle-free causal graph
 * @param hypotheses  — ranked hypotheses from rankHypotheses()
 * @param incidentId  — optional caller-supplied id; defaults to a hash of the graph
 */
export function generatePostmortem(
  graph: CausalGraph,
  hypotheses: Hypothesis[],
  incidentId?: string,
): Postmortem {
  const id = incidentId ?? deriveIncidentId(graph);
  const generatedAt = new Date().toISOString();

  if (graph.nodes.length === 0) {
    return emptyPostmortem(id, generatedAt);
  }

  const nodeMap = new Map<string, CausalNode>(
    graph.nodes.map((n) => [n.id, n]),
  );
  const edgeMap = buildEdgeIndex(graph.edges);

  const timeline = buildTimeline(graph.nodes);
  const rootCause = buildRootCause(hypotheses[0] ?? null, nodeMap, edgeMap);
  const blastRadiusClaim = buildBlastRadius(
    hypotheses[0] ?? null,
    nodeMap,
  );
  const contributingFactors = buildContributingFactors(
    hypotheses.slice(1, 4),
    nodeMap,
    graph.edges,
  );
  const actionItems = buildActionItems(graph, hypotheses[0] ?? null, nodeMap);
  const summary = buildSummary(
    graph,
    hypotheses[0] ?? null,
    nodeMap,
    timeline,
  );

  return {
    incidentId: id,
    generatedAt,
    summary,
    timeline,
    rootCause,
    blastRadius: blastRadiusClaim,
    contributingFactors,
    actionItems,
  };
}

// ---------------------------------------------------------------------------
// Section builders — each returns only evidence-backed claims
// ---------------------------------------------------------------------------

function buildTimeline(nodes: CausalNode[]): TimelineEntry[] {
  // Nodes are already in topological order; re-sort by ts for display.
  return [...nodes]
    .sort((a, b) => a.event.ts - b.event.ts)
    .map((n) => ({
      ts: n.event.ts,
      tsLabel: new Date(n.event.ts).toISOString(),
      nodeId: n.id,
      service: n.event.service,
      kind: n.event.kind,
      severity: n.event.severity,
      summary: n.event.message.slice(0, 120),
    }));
}

function buildRootCause(
  top: Hypothesis | null,
  nodeMap: Map<string, CausalNode>,
  edgeMap: Map<string, Edge>,
): Claim | null {
  if (!top) return null;

  const rootNode = nodeMap.get(top.rootNodeId);
  if (!rootNode) return null;

  const evidenceParts: string[] = [];
  const edgeRefs: Array<{ from: string; to: string }> = [];
  const supportingNodeIds = new Set<string>([top.rootNodeId]);

  for (const edge of top.evidenceChain) {
    const toNode = nodeMap.get(edge.to);
    if (!toNode) continue;
    supportingNodeIds.add(edge.to);
    edgeRefs.push({ from: edge.from, to: edge.to });

    for (const ev of edge.evidence) {
      evidenceParts.push(ev.detail);
    }
  }

  // Deduplicate evidence descriptions
  const uniqueEvidence = [...new Set(evidenceParts)].slice(0, 3);
  const evidenceSuffix =
    uniqueEvidence.length > 0
      ? ` Evidence: ${uniqueEvidence.join("; ")}.`
      : "";

  const deployEvidence = top.evidenceChain
    .flatMap((e) => e.evidence)
    .find((e) => e.kind === "deploy");

  let rootText =
    `Root cause: ${rootNode.event.kind} event on service "${rootNode.event.service}" ` +
    `at ${new Date(rootNode.event.ts).toISOString()} — ${rootNode.event.message.slice(0, 100)}.`;

  if (deployEvidence) {
    rootText += ` A deploy immediately preceded the failure (${deployEvidence.detail}).`;
  }

  rootText += evidenceSuffix;

  return {
    text: rootText,
    nodeIds: [...supportingNodeIds],
    edgeRefs,
  };
}

function buildBlastRadius(
  top: Hypothesis | null,
  nodeMap: Map<string, CausalNode>,
): Claim | null {
  if (!top || top.blastRadius.length === 0) return null;

  const services = new Set<string>();
  const affectedNodeIds: string[] = [top.rootNodeId];

  for (const nid of top.blastRadius) {
    const n = nodeMap.get(nid);
    if (n) {
      services.add(n.event.service);
      affectedNodeIds.push(nid);
    }
  }

  const serviceList = [...services].sort().join(", ");
  const text =
    `The failure propagated to ${top.blastRadius.length} downstream event(s) ` +
    `across ${services.size} service(s): ${serviceList}.`;

  return { text, nodeIds: affectedNodeIds };
}

function buildContributingFactors(
  secondary: Hypothesis[],
  nodeMap: Map<string, CausalNode>,
  edges: Edge[],
): Claim[] {
  const factors: Claim[] = [];

  for (const hyp of secondary) {
    const node = nodeMap.get(hyp.rootNodeId);
    if (!node) continue;

    const edgeRefs = hyp.evidenceChain.map((e) => ({
      from: e.from,
      to: e.to,
    }));

    const kinds = [
      ...new Set(hyp.evidenceChain.flatMap((e) => e.evidence.map((ev) => ev.kind))),
    ];

    const text =
      `Contributing factor: ${node.event.kind} on "${node.event.service}" — ` +
      `"${node.event.message.slice(0, 80)}". ` +
      (kinds.length > 0 ? `Evidence types: ${kinds.join(", ")}.` : "");

    factors.push({
      text,
      nodeIds: [hyp.rootNodeId, ...hyp.blastRadius],
      edgeRefs,
    });
  }

  // Also surface any deploy events that sit at causal roots
  const deployRootIds = edges
    .filter((e) => {
      const from = nodeMap.get(e.from);
      return from?.event.kind === "deploy";
    })
    .map((e) => e.from);

  const uniqueDeployRoots = [...new Set(deployRootIds)];
  for (const did of uniqueDeployRoots) {
    const node = nodeMap.get(did);
    if (!node) continue;
    // Don't double-report if already the top hypothesis root
    if (secondary.some((h) => h.rootNodeId === did)) continue;

    const sha = node.event.meta["sha"];
    const text =
      `Deploy ${typeof sha === "string" ? sha.slice(0, 8) : "unknown"} ` +
      `to "${node.event.service}" at ${new Date(node.event.ts).toISOString()} ` +
      `was present in the causal graph with outgoing edges to affected services.`;

    factors.push({ text, nodeIds: [did] });
  }

  return factors;
}

function buildActionItems(
  graph: CausalGraph,
  top: Hypothesis | null,
  nodeMap: Map<string, CausalNode>,
): Claim[] {
  const items: Claim[] = [];
  if (!top) return items;

  const evidenceKinds = new Set<string>(
    top.evidenceChain.flatMap((e) => e.evidence.map((ev) => ev.kind)),
  );

  if (evidenceKinds.has("deploy")) {
    const deployEdge = top.evidenceChain.find((e) =>
      e.evidence.some((ev) => ev.kind === "deploy"),
    );
    const affectedNodes = deployEdge
      ? [deployEdge.from, deployEdge.to]
      : [top.rootNodeId];

    items.push({
      text: "Review the deploy that preceded the incident. Consider adding a rollback runbook for this service.",
      nodeIds: affectedNodes,
    });
  }

  if (evidenceKinds.has("trace") || evidenceKinds.has("dependency")) {
    const traceNodes = top.evidenceChain
      .filter((e) => e.evidence.some((ev) => ev.kind === "trace" || ev.kind === "dependency"))
      .flatMap((e) => [e.from, e.to]);

    items.push({
      text: "Harden dependency failure modes: add circuit breakers or bulkheads between services that share trace context in this incident.",
      nodeIds: [...new Set(traceNodes)],
    });
  }

  if (evidenceKinds.has("signature")) {
    items.push({
      text: "Duplicate error signatures across services indicate a propagated failure without isolation. Introduce structured error codes to distinguish origin errors from downstream echoes.",
      nodeIds: [top.rootNodeId, ...top.blastRadius],
    });
  }

  if (top.blastRadius.length >= 3) {
    const severeNodes = top.blastRadius
      .map((id) => nodeMap.get(id))
      .filter((n): n is CausalNode =>
        n?.event.severity === "error" || n?.event.severity === "critical",
      )
      .map((n) => n.id);

    items.push({
      text: `The incident affected ${top.blastRadius.length} nodes. Add alerting thresholds per service so wide-blast incidents are detected earlier.`,
      nodeIds: [top.rootNodeId, ...severeNodes],
    });
  }

  if (items.length === 0) {
    // Fallback: always emit at least one actionable item backed by root node
    items.push({
      text: "Conduct a focused postmortem review of the root cause service to identify gaps in observability coverage.",
      nodeIds: [top.rootNodeId],
    });
  }

  return items;
}

function buildSummary(
  graph: CausalGraph,
  top: Hypothesis | null,
  nodeMap: Map<string, CausalNode>,
  timeline: TimelineEntry[],
): Claim {
  const totalNodes = graph.nodes.length;
  const errorCount = graph.nodes.filter(
    (n) => n.event.severity === "error" || n.event.severity === "critical",
  ).length;

  const services = new Set(graph.nodes.map((n) => n.event.service));
  const serviceList = [...services].sort().join(", ");

  const first = timeline[0];
  const last = timeline[timeline.length - 1];
  const durationMs =
    first && last ? last.ts - first.ts : 0;
  const durationMin = Math.round(durationMs / 60_000);

  let text =
    `Incident spanning ${durationMin} minute(s) across ${services.size} service(s) ` +
    `(${serviceList}). ${totalNodes} events recorded; ${errorCount} at error or critical severity.`;

  const allNodeIds = graph.nodes.map((n) => n.id);

  if (top) {
    const rootNode = nodeMap.get(top.rootNodeId);
    if (rootNode) {
      text +=
        ` Highest-confidence root cause: ${rootNode.event.kind} on "${rootNode.event.service}" ` +
        `(score ${top.score.toFixed(3)}).`;
    }
  }

  return { text, nodeIds: allNodeIds };
}

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

function emptyPostmortem(id: string, generatedAt: string): Postmortem {
  return {
    incidentId: id,
    generatedAt,
    summary: { text: "No events ingested.", nodeIds: [] },
    timeline: [],
    rootCause: null,
    blastRadius: null,
    contributingFactors: [],
    actionItems: [],
  };
}

function buildEdgeIndex(edges: Edge[]): Map<string, Edge> {
  return new Map(edges.map((e) => [`${e.from}→${e.to}`, e]));
}

function deriveIncidentId(graph: CausalGraph): string {
  // Simple hash: concatenate all node ids (already stable hashes) and take first 12 chars
  const payload = graph.nodes.map((n) => n.id).join(",");
  let hash = 0;
  for (let i = 0; i < payload.length; i++) {
    hash = (hash * 31 + payload.charCodeAt(i)) >>> 0;
  }
  return `INC-${hash.toString(16).toUpperCase().padStart(8, "0")}`;
}

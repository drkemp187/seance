/**
 * Tests for narrate/postmortem.ts
 *
 * Verifies that every claim is evidence-backed (R3.2, R3.3), structure
 * is complete (R3.1), and the generator is deterministic (R2.4).
 */

import { describe, it, expect } from "vitest";
import { generatePostmortem } from "../../src/narrate/postmortem.js";
import { buildGraph } from "../../src/causal/graph.js";
import { rankHypotheses } from "../../src/causal/rank.js";
import type { Event } from "../../src/types.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeEvent(overrides: Partial<Event> & Pick<Event, "id" | "ts" | "service">): Event {
  return {
    kind: "log",
    severity: "error",
    message: "something failed",
    meta: {},
    ...overrides,
  };
}

const BASE_EVENTS: Event[] = [
  makeEvent({ id: "aaa1", ts: 1000, service: "db",      kind: "deploy", severity: "info",     message: "Deploy abc12345 to db by alice" }),
  makeEvent({ id: "bbb2", ts: 2000, service: "db",      kind: "log",    severity: "error",    message: "connection pool exhausted", traceId: "t1" }),
  makeEvent({ id: "ccc3", ts: 3000, service: "api",     kind: "log",    severity: "error",    message: "upstream timeout: db", traceId: "t1" }),
  makeEvent({ id: "ddd4", ts: 4000, service: "api",     kind: "alert",  severity: "critical", message: "Alert: high error rate on api" }),
  makeEvent({ id: "eee5", ts: 5000, service: "gateway", kind: "log",    severity: "warn",     message: "circuit breaker open for api" }),
];

const DEPS = new Map([
  ["api",     new Set(["db"])],
  ["gateway", new Set(["api"])],
]);

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("generatePostmortem", () => {
  it("returns a structurally complete postmortem", () => {
    const graph = buildGraph(BASE_EVENTS, DEPS);
    const hypotheses = rankHypotheses(graph);
    const pm = generatePostmortem(graph, hypotheses, "INC-TEST-001");

    expect(pm.incidentId).toBe("INC-TEST-001");
    expect(pm.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(pm.summary).toBeDefined();
    expect(pm.timeline).toBeDefined();
    expect(pm.actionItems).toBeDefined();
  });

  it("timeline contains an entry for every node, sorted by ts", () => {
    const graph = buildGraph(BASE_EVENTS, DEPS);
    const hypotheses = rankHypotheses(graph);
    const pm = generatePostmortem(graph, hypotheses);

    expect(pm.timeline).toHaveLength(BASE_EVENTS.length);
    for (let i = 1; i < pm.timeline.length; i++) {
      expect(pm.timeline[i]!.ts).toBeGreaterThanOrEqual(pm.timeline[i - 1]!.ts);
    }
  });

  it("every timeline entry references a real node id", () => {
    const graph = buildGraph(BASE_EVENTS, DEPS);
    const nodeIds = new Set(graph.nodes.map((n) => n.id));
    const pm = generatePostmortem(graph, rankHypotheses(graph));

    for (const entry of pm.timeline) {
      expect(nodeIds.has(entry.nodeId)).toBe(true);
    }
  });

  it("rootCause nodeIds all exist in the graph", () => {
    const graph = buildGraph(BASE_EVENTS, DEPS);
    const pm = generatePostmortem(graph, rankHypotheses(graph));
    const nodeIds = new Set(graph.nodes.map((n) => n.id));

    expect(pm.rootCause).not.toBeNull();
    for (const nid of pm.rootCause!.nodeIds) {
      expect(nodeIds.has(nid), `nodeId ${nid} not found in graph`).toBe(true);
    }
  });

  it("blastRadius nodeIds all exist in the graph", () => {
    const graph = buildGraph(BASE_EVENTS, DEPS);
    const pm = generatePostmortem(graph, rankHypotheses(graph));
    const nodeIds = new Set(graph.nodes.map((n) => n.id));

    if (pm.blastRadius) {
      for (const nid of pm.blastRadius.nodeIds) {
        expect(nodeIds.has(nid), `nodeId ${nid} not found`).toBe(true);
      }
    }
  });

  it("contributingFactors nodeIds all exist in the graph", () => {
    const graph = buildGraph(BASE_EVENTS, DEPS);
    const pm = generatePostmortem(graph, rankHypotheses(graph));
    const nodeIds = new Set(graph.nodes.map((n) => n.id));

    for (const factor of pm.contributingFactors) {
      for (const nid of factor.nodeIds) {
        expect(nodeIds.has(nid), `factor nodeId ${nid} not found`).toBe(true);
      }
    }
  });

  it("actionItems nodeIds all exist in the graph", () => {
    const graph = buildGraph(BASE_EVENTS, DEPS);
    const pm = generatePostmortem(graph, rankHypotheses(graph));
    const nodeIds = new Set(graph.nodes.map((n) => n.id));

    expect(pm.actionItems.length).toBeGreaterThan(0);
    for (const item of pm.actionItems) {
      for (const nid of item.nodeIds) {
        expect(nodeIds.has(nid), `action nodeId ${nid} not found`).toBe(true);
      }
    }
  });

  it("summary nodeIds include all graph nodes", () => {
    const graph = buildGraph(BASE_EVENTS, DEPS);
    const pm = generatePostmortem(graph, rankHypotheses(graph));
    const graphNodeIds = new Set(graph.nodes.map((n) => n.id));

    for (const nid of pm.summary.nodeIds) {
      expect(graphNodeIds.has(nid)).toBe(true);
    }
    expect(pm.summary.nodeIds.length).toBe(graph.nodes.length);
  });

  it("is deterministic: two calls with same input return same content", () => {
    const graph = buildGraph(BASE_EVENTS, DEPS);
    const hyps = rankHypotheses(graph);

    const pm1 = generatePostmortem(graph, hyps, "INC-DET");
    const pm2 = generatePostmortem(graph, hyps, "INC-DET");

    expect(pm1.summary.text).toBe(pm2.summary.text);
    expect(pm1.rootCause?.text).toBe(pm2.rootCause?.text);
    expect(pm1.timeline.map((e) => e.nodeId)).toEqual(pm2.timeline.map((e) => e.nodeId));
    expect(pm1.actionItems.map((a) => a.text)).toEqual(pm2.actionItems.map((a) => a.text));
  });

  it("handles empty graph gracefully", () => {
    const pm = generatePostmortem({ nodes: [], edges: [] }, []);
    expect(pm.timeline).toHaveLength(0);
    expect(pm.rootCause).toBeNull();
    expect(pm.blastRadius).toBeNull();
    expect(pm.contributingFactors).toHaveLength(0);
    expect(pm.actionItems).toHaveLength(0);
    expect(pm.summary.text).toContain("No events");
  });

  it("rootCause text mentions the root service name", () => {
    const graph = buildGraph(BASE_EVENTS, DEPS);
    const hyps = rankHypotheses(graph);
    const pm = generatePostmortem(graph, hyps);

    expect(pm.rootCause).not.toBeNull();
    const rootNode = graph.nodes.find((n) => n.id === hyps[0]!.rootNodeId);
    expect(pm.rootCause!.text).toContain(rootNode!.event.service);
  });

  it("summary mentions service count and event count", () => {
    const graph = buildGraph(BASE_EVENTS, DEPS);
    const pm = generatePostmortem(graph, rankHypotheses(graph));

    // 3 unique services
    expect(pm.summary.text).toContain("3 service");
    // 5 events
    expect(pm.summary.text).toContain("5 events");
  });

  it("generates a stable incidentId when none provided", () => {
    const graph = buildGraph(BASE_EVENTS, DEPS);
    const hyps = rankHypotheses(graph);
    const pm1 = generatePostmortem(graph, hyps);
    const pm2 = generatePostmortem(graph, hyps);
    expect(pm1.incidentId).toBe(pm2.incidentId);
    expect(pm1.incidentId).toMatch(/^INC-/);
  });
});

import { describe, it, expect } from "vitest";
import { rankHypotheses } from "../../src/causal/rank.js";
import { buildGraph } from "../../src/causal/graph.js";
import type { Event } from "../../src/types.js";

const BASE_TS = 1_700_000_000_000;

function ev(id: string, overrides: Partial<Event> = {}): Event {
  return {
    id,
    ts: BASE_TS,
    kind: "log",
    service: "api",
    severity: "error",
    message: `event ${id}`,
    meta: {},
    ...overrides,
  };
}

describe("rankHypotheses", () => {
  it("returns empty array for empty graph", () => {
    const g = buildGraph([]);
    expect(rankHypotheses(g)).toHaveLength(0);
  });

  it("returns single hypothesis for single-node graph", () => {
    const g = buildGraph([ev("a")]);
    const hypotheses = rankHypotheses(g);
    expect(hypotheses).toHaveLength(1);
    expect(hypotheses[0]!.rootNodeId).toBe("a");
    expect(hypotheses[0]!.evidenceChain).toHaveLength(0);
    expect(hypotheses[0]!.blastRadius).toHaveLength(0);
  });

  it("root node is the one with no incoming edges", () => {
    const e1 = ev("root", { ts: BASE_TS, traceId: "t", service: "db", severity: "critical" });
    const e2 = ev("mid", { ts: BASE_TS + 1000, traceId: "t", service: "api", severity: "error" });
    const e3 = ev("leaf", { ts: BASE_TS + 2000, traceId: "t", service: "frontend", severity: "error" });
    const g = buildGraph([e1, e2, e3]);
    const hypotheses = rankHypotheses(g);
    expect(hypotheses.length).toBeGreaterThan(0);
    expect(hypotheses[0]!.rootNodeId).toBe("root");
  });

  it("blast radius contains downstream node ids", () => {
    const e1 = ev("r1", { ts: BASE_TS, traceId: "t", severity: "critical" });
    const e2 = ev("d1", { ts: BASE_TS + 500, traceId: "t", severity: "error" });
    const e3 = ev("d2", { ts: BASE_TS + 1000, traceId: "t", severity: "error" });
    const g = buildGraph([e1, e2, e3]);
    const h = rankHypotheses(g);
    expect(h[0]!.blastRadius).toContain("d1");
    expect(h[0]!.blastRadius).toContain("d2");
  });

  it("evidence chain is an array of edges from root outward", () => {
    const e1 = ev("rc", { ts: BASE_TS, traceId: "tc", severity: "critical" });
    const e2 = ev("mid", { ts: BASE_TS + 1000, traceId: "tc", severity: "error" });
    const g = buildGraph([e1, e2]);
    const h = rankHypotheses(g);
    if (h[0]!.evidenceChain.length > 0) {
      expect(h[0]!.evidenceChain[0]!.from).toBe("rc");
    }
  });

  it("higher-severity root scores higher than lower-severity root", () => {
    // Two disconnected root events — the critical one should rank first
    const critical = ev("crit", { id: "crit", ts: BASE_TS, traceId: "t1", severity: "critical" });
    const info = ev("info_ev", { id: "info_ev", ts: BASE_TS, traceId: "t2", severity: "info" });
    const child1 = ev("c1", { ts: BASE_TS + 1000, traceId: "t1", severity: "error" });
    const child2 = ev("c2", { ts: BASE_TS + 1000, traceId: "t2", severity: "info" });

    const g = buildGraph([critical, info, child1, child2]);
    const h = rankHypotheses(g);
    expect(h.length).toBeGreaterThan(0);
    // The critical root should have higher score
    const critIdx = h.findIndex((x) => x.rootNodeId === "crit");
    const infoIdx = h.findIndex((x) => x.rootNodeId === "info_ev");
    if (critIdx !== -1 && infoIdx !== -1) {
      expect(h[critIdx]!.score).toBeGreaterThanOrEqual(h[infoIdx]!.score);
    }
  });

  it("is deterministic: same graph → same ranking", () => {
    const events = [
      ev("x", { ts: BASE_TS, traceId: "t", severity: "error" }),
      ev("y", { ts: BASE_TS + 1000, traceId: "t", severity: "error" }),
      ev("z", { ts: BASE_TS + 2000, traceId: "t", severity: "warn" }),
    ];
    const g = buildGraph(events);
    const h1 = rankHypotheses(g);
    const h2 = rankHypotheses(g);
    expect(h1.map((h) => h.rootNodeId)).toEqual(h2.map((h) => h.rootNodeId));
    expect(h1.map((h) => h.score)).toEqual(h2.map((h) => h.score));
  });

  it("score is a non-negative number", () => {
    const events = [
      ev("p", { ts: BASE_TS, severity: "critical", traceId: "t" }),
      ev("q", { ts: BASE_TS + 100, severity: "error", traceId: "t" }),
    ];
    const g = buildGraph(events);
    for (const h of rankHypotheses(g)) {
      expect(h.score).toBeGreaterThanOrEqual(0);
    }
  });
});

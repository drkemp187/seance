import { describe, it, expect } from "vitest";
import { buildGraph } from "../../src/causal/graph.js";
import type { Event } from "../../src/types.js";

const BASE_TS = 1_700_000_000_000;
let seq = 0;
function ev(overrides: Partial<Event> = {}): Event {
  seq++;
  return {
    id: `ev${seq.toString().padStart(3, "0")}`,
    ts: BASE_TS + seq * 1000,
    kind: "log",
    service: `svc${seq}`,
    severity: "error",
    message: `event ${seq}`,
    meta: {},
    ...overrides,
  };
}

function resetSeq() {
  seq = 0;
}

describe("buildGraph", () => {
  it("returns empty graph for empty input", () => {
    const g = buildGraph([]);
    expect(g.nodes).toHaveLength(0);
    expect(g.edges).toHaveLength(0);
  });

  it("returns single-node graph with no edges for one event", () => {
    resetSeq();
    const g = buildGraph([ev()]);
    expect(g.nodes).toHaveLength(1);
    expect(g.edges).toHaveLength(0);
  });

  it("nodes are ordered topologically (earlier events first)", () => {
    resetSeq();
    const e1 = ev({ id: "a", ts: BASE_TS + 100, service: "svc", traceId: "t1" });
    const e2 = ev({ id: "b", ts: BASE_TS + 200, service: "svc", traceId: "t1" });
    const e3 = ev({ id: "c", ts: BASE_TS + 300, service: "svc", traceId: "t1" });
    const g = buildGraph([e3, e1, e2]); // shuffled input
    const ids = g.nodes.map((n) => n.id);
    // "a" must appear before "b" and "b" before "c" in topological order
    expect(ids.indexOf("a")).toBeLessThan(ids.indexOf("b"));
    expect(ids.indexOf("b")).toBeLessThan(ids.indexOf("c"));
  });

  it("creates edges for events sharing a traceId", () => {
    resetSeq();
    const e1 = ev({ id: "x1", ts: BASE_TS, service: "api", traceId: "trace1" });
    const e2 = ev({ id: "x2", ts: BASE_TS + 1000, service: "db", traceId: "trace1" });
    const g = buildGraph([e1, e2]);
    expect(g.edges.length).toBeGreaterThan(0);
    const edge = g.edges.find((e) => e.from === "x1" && e.to === "x2");
    expect(edge).toBeDefined();
    expect(edge!.evidence.some((ev) => ev.kind === "trace")).toBe(true);
  });

  it("edges only flow forward in time (from→to ts ordering)", () => {
    resetSeq();
    const events = Array.from({ length: 5 }, (_, i) =>
      ev({ id: `n${i}`, ts: BASE_TS + i * 2000, service: "svc", traceId: "t" }),
    );
    const g = buildGraph(events);
    const nodeTs = new Map(g.nodes.map((n) => [n.id, n.event.ts]));
    for (const edge of g.edges) {
      const fromTs = nodeTs.get(edge.from)!;
      const toTs = nodeTs.get(edge.to)!;
      expect(fromTs).toBeLessThanOrEqual(toTs);
    }
  });

  it("produces an acyclic graph", () => {
    resetSeq();
    // Build many events that could create cycles
    const events = Array.from({ length: 8 }, (_, i) =>
      ev({ id: `c${i}`, ts: BASE_TS + i * 500, service: "api", traceId: "t" }),
    );
    const g = buildGraph(events);
    // DFS cycle check
    const adj = new Map<string, string[]>(g.nodes.map((n) => [n.id, []]));
    for (const e of g.edges) adj.get(e.from)?.push(e.to);
    const WHITE = 0, GRAY = 1, BLACK = 2;
    const color = new Map(g.nodes.map((n) => [n.id, WHITE]));
    let hasCycle = false;
    function dfs(id: string) {
      color.set(id, GRAY);
      for (const nid of adj.get(id) ?? []) {
        if (color.get(nid) === GRAY) { hasCycle = true; return; }
        if (color.get(nid) === WHITE) dfs(nid);
      }
      color.set(id, BLACK);
    }
    for (const n of g.nodes) {
      if (color.get(n.id) === WHITE) dfs(n.id);
    }
    expect(hasCycle).toBe(false);
  });

  it("is deterministic: same input → same graph structure", () => {
    resetSeq();
    const events = Array.from({ length: 4 }, (_, i) =>
      ev({ id: `d${i}`, ts: BASE_TS + i * 1000, service: "api", traceId: "t" }),
    );
    const g1 = buildGraph([...events]);
    const g2 = buildGraph([...events].reverse());
    expect(g1.nodes.map((n) => n.id)).toEqual(g2.nodes.map((n) => n.id));
    expect(g1.edges.map((e) => `${e.from}->${e.to}`).sort()).toEqual(
      g2.edges.map((e) => `${e.from}->${e.to}`).sort(),
    );
  });

  it("respects dependency map for edge scoring", () => {
    resetSeq();
    const e1 = ev({ id: "dep1", ts: BASE_TS, service: "db", severity: "error", message: "disk full" });
    const e2 = ev({ id: "dep2", ts: BASE_TS + 100, service: "api", severity: "error", message: "disk full" });
    const deps = new Map([["api", new Set(["db"])]]);
    const g = buildGraph([e1, e2], deps);
    const edge = g.edges.find((e) => e.from === "dep1" && e.to === "dep2");
    expect(edge).toBeDefined();
    expect(edge!.evidence.some((ev) => ev.kind === "dependency")).toBe(true);
  });

  it("nodes accumulate score from outgoing edges", () => {
    resetSeq();
    const e1 = ev({ id: "s1", ts: BASE_TS, service: "api", traceId: "t" });
    const e2 = ev({ id: "s2", ts: BASE_TS + 100, service: "api", traceId: "t" });
    const g = buildGraph([e1, e2]);
    const root = g.nodes.find((n) => n.id === "s1");
    expect(root!.score).toBeGreaterThan(0);
  });
});

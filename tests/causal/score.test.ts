import { describe, it, expect } from "vitest";
import { scoreEdge } from "../../src/causal/score.js";
import { WEIGHTS } from "../../src/causal/weights.js";
import type { Event } from "../../src/types.js";

const BASE_TS = 1_700_000_000_000;

function makeEvent(overrides: Partial<Event> & { id: string }): Event {
  return {
    ts: BASE_TS,
    kind: "log",
    service: "api",
    severity: "info",
    message: "test event",
    meta: {},
    ...overrides,
  };
}

describe("scoreEdge", () => {
  it("returns zero score when cause is after effect", () => {
    const cause = makeEvent({ id: "a", ts: BASE_TS + 1000 });
    const effect = makeEvent({ id: "b", ts: BASE_TS });
    const { score, evidence } = scoreEdge(cause, effect);
    expect(score).toBe(0);
    expect(evidence).toHaveLength(0);
  });

  it("returns zero score for the same event", () => {
    const ev = makeEvent({ id: "a" });
    const { score } = scoreEdge(ev, ev);
    expect(score).toBe(0);
  });

  it("scores shared traceId at full trace weight", () => {
    const cause = makeEvent({ id: "a", traceId: "t1" });
    const effect = makeEvent({ id: "b", traceId: "t1", ts: BASE_TS + 1 });
    const { evidence, score } = scoreEdge(cause, effect);
    const traceEvidence = evidence.find((e) => e.kind === "trace");
    expect(traceEvidence).toBeDefined();
    expect(traceEvidence!.weight).toBeCloseTo(WEIGHTS.trace);
    expect(score).toBeGreaterThan(0);
  });

  it("does not score trace when traceIds differ", () => {
    const cause = makeEvent({ id: "a", traceId: "t1" });
    const effect = makeEvent({ id: "b", traceId: "t2", ts: BASE_TS + 1 });
    const { evidence } = scoreEdge(cause, effect);
    expect(evidence.find((e) => e.kind === "trace")).toBeUndefined();
  });

  it("includes temporal evidence for simultaneous events", () => {
    const cause = makeEvent({ id: "a" });
    const effect = makeEvent({ id: "b" });
    const { evidence } = scoreEdge(cause, effect);
    const temporal = evidence.find((e) => e.kind === "temporal");
    expect(temporal).toBeDefined();
    expect(temporal!.weight).toBeCloseTo(WEIGHTS.temporal, 4);
  });

  it("temporal score decays with time", () => {
    const cause = makeEvent({ id: "a" });
    const near = makeEvent({ id: "b", ts: BASE_TS + 1000 });
    const far = makeEvent({ id: "c", ts: BASE_TS + 300_000 });
    const { evidence: eNear } = scoreEdge(cause, near);
    const { evidence: eFar } = scoreEdge(cause, far);
    const nearWeight = eNear.find((e) => e.kind === "temporal")!.weight;
    const farWeight = eFar.find((e) => e.kind === "temporal")?.weight ?? 0;
    expect(nearWeight).toBeGreaterThan(farWeight);
  });

  it("scores dependency when effect service depends on cause service", () => {
    const deps = new Map([["frontend", new Set(["api"])]]);
    const cause = makeEvent({ id: "a", service: "api" });
    const effect = makeEvent({ id: "b", service: "frontend", ts: BASE_TS + 100 });
    const { evidence } = scoreEdge(cause, effect, deps);
    const dep = evidence.find((e) => e.kind === "dependency");
    expect(dep).toBeDefined();
    expect(dep!.weight).toBeCloseTo(WEIGHTS.dependency);
  });

  it("does not score dependency without a matching dep entry", () => {
    const deps = new Map([["frontend", new Set(["db"])]]);
    const cause = makeEvent({ id: "a", service: "api" });
    const effect = makeEvent({ id: "b", service: "frontend", ts: BASE_TS + 100 });
    const { evidence } = scoreEdge(cause, effect, deps);
    expect(evidence.find((e) => e.kind === "dependency")).toBeUndefined();
  });

  it("scores deploy evidence for a deploy event on the same service", () => {
    const deploy = makeEvent({
      id: "d1",
      kind: "deploy",
      service: "api",
      severity: "info",
      message: "Deploy abc12345 to api by alice",
      meta: { sha: "abc12345" },
    });
    const error = makeEvent({
      id: "e1",
      service: "api",
      severity: "error",
      ts: BASE_TS + 5000,
      message: "unhandled exception",
    });
    const { evidence } = scoreEdge(deploy, error);
    const dep = evidence.find((e) => e.kind === "deploy");
    expect(dep).toBeDefined();
    expect(dep!.detail).toContain("abc12345");
  });

  it("scores signature similarity for similar error messages", () => {
    const cause = makeEvent({
      id: "a",
      severity: "error",
      message: "connection refused to database host",
    });
    const effect = makeEvent({
      id: "b",
      severity: "error",
      message: "connection refused to database host",
      ts: BASE_TS + 100,
    });
    const { evidence } = scoreEdge(cause, effect);
    const sig = evidence.find((e) => e.kind === "signature");
    expect(sig).toBeDefined();
    expect(sig!.weight).toBeCloseTo(WEIGHTS.signature, 4);
  });

  it("does not score signature for non-error events", () => {
    const cause = makeEvent({ id: "a", severity: "info", message: "startup complete" });
    const effect = makeEvent({ id: "b", severity: "info", message: "startup complete", ts: BASE_TS + 1 });
    const { evidence } = scoreEdge(cause, effect);
    expect(evidence.find((e) => e.kind === "signature")).toBeUndefined();
  });

  it("is deterministic: same input → same score", () => {
    const cause = makeEvent({ id: "a", traceId: "t1" });
    const effect = makeEvent({ id: "b", traceId: "t1", ts: BASE_TS + 500 });
    const r1 = scoreEdge(cause, effect);
    const r2 = scoreEdge(cause, effect);
    expect(r1.score).toBe(r2.score);
    expect(r1.evidence.map((e) => e.weight)).toEqual(r2.evidence.map((e) => e.weight));
  });
});

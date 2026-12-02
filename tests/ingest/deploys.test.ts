import { describe, it, expect } from "vitest";
import { parseDeploys } from "../../src/ingest/deploys.js";

const NOW = 1_700_000_000_000;

const VALID = {
  sha: "abc123def456",
  service: "api",
  timestamp: NOW,
  author: "alice",
  diffstat: { added: 42, removed: 7 },
};

describe("parseDeploys — JSON array input", () => {
  it("parses a valid array", () => {
    const { accepted, errors } = parseDeploys(JSON.stringify([VALID]));
    expect(errors).toHaveLength(0);
    expect(accepted).toHaveLength(1);
    const ev = accepted[0]!;
    expect(ev.kind).toBe("deploy");
    expect(ev.service).toBe("api");
    expect(ev.meta["sha"]).toBe("abc123def456");
    expect(ev.meta["author"]).toBe("alice");
    expect((ev.meta["diffstat"] as { added: number })?.added).toBe(42);
  });

  it("message includes short sha and service", () => {
    const { accepted } = parseDeploys(JSON.stringify([VALID]));
    expect(accepted[0]!.message).toContain("abc123de");
    expect(accepted[0]!.message).toContain("api");
  });

  it("omits author when absent", () => {
    const { accepted } = parseDeploys(
      JSON.stringify([{ sha: "aaa", service: "db", timestamp: NOW }]),
    );
    expect(accepted[0]!.meta["author"]).toBeUndefined();
  });

  it("reports error for missing sha", () => {
    const { errors } = parseDeploys(
      JSON.stringify([{ service: "db", timestamp: NOW }]),
    );
    expect(errors[0]!.reason).toMatch(/sha/i);
  });

  it("reports error for missing service", () => {
    const { errors } = parseDeploys(
      JSON.stringify([{ sha: "aaa", timestamp: NOW }]),
    );
    expect(errors[0]!.reason).toMatch(/service/i);
  });

  it("reports error for missing timestamp", () => {
    const { errors } = parseDeploys(
      JSON.stringify([{ sha: "aaa", service: "api" }]),
    );
    expect(errors[0]!.reason).toMatch(/timestamp/i);
  });

  it("produces deterministic ids", () => {
    const { accepted: a1 } = parseDeploys(JSON.stringify([VALID]));
    const { accepted: a2 } = parseDeploys(JSON.stringify([VALID]));
    expect(a1[0]!.id).toBe(a2[0]!.id);
  });

  it("handles multiple items with mixed validity", () => {
    const { accepted, errors } = parseDeploys(
      JSON.stringify([
        VALID,
        { service: "x" }, // missing sha
        { sha: "bbb", service: "db", timestamp: NOW + 1000 },
      ]),
    );
    expect(accepted).toHaveLength(2);
    expect(errors).toHaveLength(1);
  });
});

describe("parseDeploys — JSONL input", () => {
  it("parses JSONL lines", () => {
    const lines = [
      JSON.stringify(VALID),
      JSON.stringify({ sha: "bbb", service: "db", timestamp: NOW + 1 }),
    ].join("\n");
    const { accepted, errors } = parseDeploys(lines);
    expect(errors).toHaveLength(0);
    expect(accepted).toHaveLength(2);
  });

  it("reports invalid JSON in JSONL", () => {
    const { errors } = parseDeploys("not json");
    expect(errors).toHaveLength(1);
  });
});

describe("parseDeploys — malformed top-level", () => {
  it("returns error for invalid JSON array", () => {
    const { errors } = parseDeploys("[not valid json");
    expect(errors).toHaveLength(1);
    expect(errors[0]!.reason).toMatch(/invalid JSON array/i);
  });
});

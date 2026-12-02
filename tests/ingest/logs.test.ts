import { describe, it, expect } from "vitest";
import { parseLogs } from "../../src/ingest/logs.js";

const NOW = 1_700_000_000_000;

function row(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    timestamp: NOW,
    level: "error",
    service: "api",
    message: "connection refused",
    ...overrides,
  });
}

describe("parseLogs", () => {
  it("parses a valid JSONL line", () => {
    const { accepted, errors } = parseLogs(row());
    expect(errors).toHaveLength(0);
    expect(accepted).toHaveLength(1);
    const ev = accepted[0]!;
    expect(ev.kind).toBe("log");
    expect(ev.service).toBe("api");
    expect(ev.severity).toBe("error");
    expect(ev.ts).toBe(NOW);
  });

  it("parses multiple lines", () => {
    const lines = [row(), row({ service: "db", level: "warn" })].join("\n");
    const { accepted, errors } = parseLogs(lines);
    expect(errors).toHaveLength(0);
    expect(accepted).toHaveLength(2);
    expect(accepted[1]!.service).toBe("db");
    expect(accepted[1]!.severity).toBe("warn");
  });

  it("includes traceId when present", () => {
    const { accepted } = parseLogs(row({ traceId: "abc123" }));
    expect(accepted[0]!.traceId).toBe("abc123");
  });

  it("does not set traceId when absent", () => {
    const { accepted } = parseLogs(row());
    expect(accepted[0]!.traceId).toBeUndefined();
  });

  it("coerces common severity aliases", () => {
    const { accepted: warn } = parseLogs(row({ level: "WARNING" }));
    expect(warn[0]!.severity).toBe("warn");
    const { accepted: crit } = parseLogs(row({ level: "fatal" }));
    expect(crit[0]!.severity).toBe("critical");
  });

  it("defaults unknown severity to info", () => {
    const { accepted } = parseLogs(row({ level: "TRACE" }));
    expect(accepted[0]!.severity).toBe("info");
  });

  it("skips blank lines", () => {
    const { accepted, errors } = parseLogs(`\n${row()}\n\n`);
    expect(accepted).toHaveLength(1);
    expect(errors).toHaveLength(0);
  });

  it("reports error for invalid JSON", () => {
    const { accepted, errors } = parseLogs("not json");
    expect(accepted).toHaveLength(0);
    expect(errors).toHaveLength(1);
    expect(errors[0]!.reason).toMatch(/invalid JSON/i);
  });

  it("reports error for missing timestamp", () => {
    const { errors } = parseLogs(
      JSON.stringify({ level: "info", service: "x", message: "hi" }),
    );
    expect(errors[0]!.reason).toMatch(/timestamp/i);
  });

  it("reports error for missing service", () => {
    const { errors } = parseLogs(
      JSON.stringify({ timestamp: NOW, level: "info", message: "hi" }),
    );
    expect(errors[0]!.reason).toMatch(/service/i);
  });

  it("reports error for missing message", () => {
    const { errors } = parseLogs(
      JSON.stringify({ timestamp: NOW, level: "info", service: "x" }),
    );
    expect(errors[0]!.reason).toMatch(/message/i);
  });

  it("produces deterministic ids for identical input", () => {
    const { accepted: a1 } = parseLogs(row());
    const { accepted: a2 } = parseLogs(row());
    expect(a1[0]!.id).toBe(a2[0]!.id);
  });

  it("produces different ids for different input", () => {
    const { accepted: a1 } = parseLogs(row({ service: "svc-a" }));
    const { accepted: a2 } = parseLogs(row({ service: "svc-b" }));
    expect(a1[0]!.id).not.toBe(a2[0]!.id);
  });

  it("puts extra fields in meta", () => {
    const { accepted } = parseLogs(row({ spanId: "xyz" }));
    expect(accepted[0]!.meta["spanId"]).toBe("xyz");
  });

  it("accepts ISO timestamp strings", () => {
    const { accepted, errors } = parseLogs(
      row({ timestamp: "2024-01-15T12:00:00.000Z" }),
    );
    expect(errors).toHaveLength(0);
    expect(accepted[0]!.ts).toBeGreaterThan(0);
  });

  it("handles mixed valid and invalid rows", () => {
    const lines = [row(), "broken", row({ service: "db" })].join("\n");
    const { accepted, errors } = parseLogs(lines);
    expect(accepted).toHaveLength(2);
    expect(errors).toHaveLength(1);
  });
});

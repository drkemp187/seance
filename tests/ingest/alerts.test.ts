import { describe, it, expect } from "vitest";
import { parseAlerts } from "../../src/ingest/alerts.js";

const NOW = 1_700_000_000_000;

const VALID = {
  rule: "HighErrorRate",
  severity: "critical",
  firstSeen: NOW,
  lastSeen: NOW + 60_000,
  service: "api",
};

describe("parseAlerts — JSON array input", () => {
  it("parses a valid alert", () => {
    const { accepted, errors } = parseAlerts(JSON.stringify([VALID]));
    expect(errors).toHaveLength(0);
    expect(accepted).toHaveLength(1);
    const ev = accepted[0]!;
    expect(ev.kind).toBe("alert");
    expect(ev.service).toBe("api");
    expect(ev.severity).toBe("critical");
    expect(ev.ts).toBe(NOW);
    expect(ev.meta["rule"]).toBe("HighErrorRate");
    expect(ev.meta["lastSeen"]).toBe(NOW + 60_000);
  });

  it("message includes rule and service", () => {
    const { accepted } = parseAlerts(JSON.stringify([VALID]));
    expect(accepted[0]!.message).toContain("HighErrorRate");
    expect(accepted[0]!.message).toContain("api");
  });

  it("omits lastSeen when absent", () => {
    const { accepted } = parseAlerts(
      JSON.stringify([{ rule: "X", severity: "warn", firstSeen: NOW, service: "db" }]),
    );
    expect(accepted[0]!.meta["lastSeen"]).toBeUndefined();
  });

  it("coerces severity aliases", () => {
    const { accepted } = parseAlerts(
      JSON.stringify([{ ...VALID, severity: "WARNING" }]),
    );
    expect(accepted[0]!.severity).toBe("warn");
  });

  it("reports error for missing rule", () => {
    const { errors } = parseAlerts(
      JSON.stringify([{ severity: "warn", firstSeen: NOW, service: "db" }]),
    );
    expect(errors[0]!.reason).toMatch(/rule/i);
  });

  it("reports error for missing service", () => {
    const { errors } = parseAlerts(
      JSON.stringify([{ rule: "X", severity: "warn", firstSeen: NOW }]),
    );
    expect(errors[0]!.reason).toMatch(/service/i);
  });

  it("reports error for missing firstSeen", () => {
    const { errors } = parseAlerts(
      JSON.stringify([{ rule: "X", severity: "warn", service: "db" }]),
    );
    expect(errors[0]!.reason).toMatch(/firstSeen/i);
  });

  it("produces deterministic ids", () => {
    const { accepted: a1 } = parseAlerts(JSON.stringify([VALID]));
    const { accepted: a2 } = parseAlerts(JSON.stringify([VALID]));
    expect(a1[0]!.id).toBe(a2[0]!.id);
  });

  it("handles mixed valid and invalid rows", () => {
    const { accepted, errors } = parseAlerts(
      JSON.stringify([VALID, { rule: "Y" }, { rule: "Z", service: "x", firstSeen: NOW + 1, severity: "info" }]),
    );
    expect(accepted).toHaveLength(2);
    expect(errors).toHaveLength(1);
  });
});

describe("parseAlerts — JSONL input", () => {
  it("parses JSONL", () => {
    const lines = [
      JSON.stringify(VALID),
      JSON.stringify({ rule: "LowDisk", severity: "warn", firstSeen: NOW + 1, service: "worker" }),
    ].join("\n");
    const { accepted, errors } = parseAlerts(lines);
    expect(errors).toHaveLength(0);
    expect(accepted).toHaveLength(2);
  });
});

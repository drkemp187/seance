/**
 * Shared utilities for ingest adapters.
 *
 * Contract: pure helpers used by logs, deploys, and alerts adapters.
 * No I/O here; adapters own the I/O boundary.
 */

import { createHash } from "crypto";
import type { Severity } from "../types.js";

/**
 * Deterministic id from any string payload.
 * Uses first 16 hex chars of a SHA-256 digest.
 */
export function stableId(payload: string): string {
  return createHash("sha256").update(payload).digest("hex").slice(0, 16);
}

/** Convert ISO-8601 or numeric strings to Unix milliseconds. Returns NaN on failure. */
export function parseTs(raw: unknown): number {
  if (typeof raw === "number") return raw;
  if (typeof raw === "string") {
    const n = Number(raw);
    if (!Number.isNaN(n)) return n;
    const d = new Date(raw).getTime();
    return d;
  }
  return NaN;
}

const SEVERITY_SET = new Set<string>([
  "debug",
  "info",
  "warn",
  "error",
  "critical",
]);

/** Coerce a loose string to a known Severity, defaulting to "info". */
export function coerceSeverity(raw: unknown): Severity {
  if (typeof raw === "string") {
    const lower = raw.toLowerCase();
    if (SEVERITY_SET.has(lower)) return lower as Severity;
    // Common aliases
    if (lower === "warning") return "warn";
    if (lower === "fatal" || lower === "panic") return "critical";
    if (lower === "err") return "error";
  }
  return "info";
}

/** Narrow unknown to a plain record, returning null if it isn't. */
export function asRecord(v: unknown): Record<string, unknown> | null {
  if (v !== null && typeof v === "object" && !Array.isArray(v)) {
    return v as Record<string, unknown>;
  }
  return null;
}

/** Pull a string field from a record, or return undefined. */
export function str(rec: Record<string, unknown>, key: string): string | undefined {
  const v = rec[key];
  return typeof v === "string" ? v : undefined;
}

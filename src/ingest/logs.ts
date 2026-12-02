/**
 * Ingest adapter for JSONL log files.
 *
 * Contract: accepts a string of JSONL text (one JSON object per line).
 * Each valid row must have { timestamp, level, service, message }.
 * traceId and meta are optional. Returns IngestResult<Event>.
 * Never throws; malformed rows produce per-row errors.
 *
 * Log row shape (R1.1):
 *   { timestamp: string|number, level: string, service: string,
 *     message: string, traceId?: string, meta?: object }
 */

import type { Event, IngestResult } from "../types.js";
import { stableId, parseTs, coerceSeverity, asRecord, str } from "./util.js";

export function parseLogs(jsonl: string): IngestResult<Event> {
  const accepted: Event[] = [];
  const errors: Array<{ row: number; reason: string }> = [];

  const lines = jsonl.split("\n");

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (line === "") continue;

    const rowNum = i + 1;
    let parsed: unknown;

    try {
      parsed = JSON.parse(line);
    } catch {
      errors.push({ row: rowNum, reason: "invalid JSON" });
      continue;
    }

    const rec = asRecord(parsed);
    if (!rec) {
      errors.push({ row: rowNum, reason: "row is not an object" });
      continue;
    }

    const ts = parseTs(rec["timestamp"]);
    if (Number.isNaN(ts)) {
      errors.push({ row: rowNum, reason: "missing or invalid timestamp" });
      continue;
    }

    const service = str(rec, "service");
    if (!service) {
      errors.push({ row: rowNum, reason: "missing service field" });
      continue;
    }

    const message = str(rec, "message");
    if (!message) {
      errors.push({ row: rowNum, reason: "missing message field" });
      continue;
    }

    const severity = coerceSeverity(rec["level"]);
    const traceId = str(rec, "traceId");

    // Everything except our known fields goes into meta
    const { timestamp: _ts, level: _l, service: _s, message: _m, traceId: _t, ...rest } = rec;
    const meta: Record<string, unknown> = rest;

    const id = stableId(`log:${ts}:${service}:${message}:${traceId ?? ""}`);

    const event: Event = {
      id,
      ts,
      kind: "log",
      service,
      severity,
      message,
      ...(traceId !== undefined ? { traceId } : {}),
      meta,
    };

    accepted.push(event);
  }

  return { accepted, errors };
}

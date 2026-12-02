/**
 * Ingest adapter for alert payloads.
 *
 * Contract: accepts either a JSON array or JSONL of alert records.
 * Each valid row must have { rule, severity, firstSeen, service }.
 * lastSeen is optional. Returns IngestResult<Event>.
 * Never throws; malformed rows produce per-row errors.
 *
 * Alert row shape (R1.3):
 *   { rule: string, severity: string, firstSeen: string|number,
 *     lastSeen?: string|number, service: string }
 */

import type { Event, IngestResult } from "../types.js";
import { stableId, parseTs, coerceSeverity, asRecord, str } from "./util.js";

export function parseAlerts(input: string): IngestResult<Event> {
  const accepted: Event[] = [];
  const errors: Array<{ row: number; reason: string }> = [];

  const rows: unknown[] = [];
  const trimmed = input.trim();

  if (trimmed.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { accepted: [], errors: [{ row: 0, reason: "invalid JSON array" }] };
    }
    if (!Array.isArray(parsed)) {
      return { accepted: [], errors: [{ row: 0, reason: "expected a JSON array" }] };
    }
    rows.push(...parsed);
  } else {
    const lines = trimmed.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!.trim();
      if (line === "") continue;
      try {
        rows.push(JSON.parse(line));
      } catch {
        errors.push({ row: i + 1, reason: "invalid JSON" });
      }
    }
  }

  for (let i = 0; i < rows.length; i++) {
    const rowNum = i + 1;
    const rec = asRecord(rows[i]);
    if (!rec) {
      errors.push({ row: rowNum, reason: "row is not an object" });
      continue;
    }

    const rule = str(rec, "rule");
    if (!rule) {
      errors.push({ row: rowNum, reason: "missing rule field" });
      continue;
    }

    const service = str(rec, "service");
    if (!service) {
      errors.push({ row: rowNum, reason: "missing service field" });
      continue;
    }

    const ts = parseTs(rec["firstSeen"]);
    if (Number.isNaN(ts)) {
      errors.push({ row: rowNum, reason: "missing or invalid firstSeen" });
      continue;
    }

    const severity = coerceSeverity(rec["severity"]);
    const lastSeenRaw = parseTs(rec["lastSeen"]);
    const lastSeen = Number.isNaN(lastSeenRaw) ? undefined : lastSeenRaw;

    const id = stableId(`alert:${ts}:${service}:${rule}`);

    const event: Event = {
      id,
      ts,
      kind: "alert",
      service,
      severity,
      message: `Alert: ${rule} on ${service}`,
      meta: {
        rule,
        ...(lastSeen !== undefined ? { lastSeen } : {}),
      },
    };

    accepted.push(event);
  }

  return { accepted, errors };
}

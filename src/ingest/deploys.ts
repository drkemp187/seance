/**
 * Ingest adapter for deploy timeline JSON.
 *
 * Contract: accepts either a JSON array or JSONL of deploy records.
 * Each valid row must have { sha, service, timestamp }.
 * author and diffstat are optional. Returns IngestResult<Event>.
 * Never throws; malformed rows produce per-row errors.
 *
 * Deploy row shape (R1.2):
 *   { sha: string, service: string, timestamp: string|number,
 *     author?: string, diffstat?: { added: number, removed: number } }
 */

import type { Event, IngestResult } from "../types.js";
import { stableId, parseTs, asRecord, str } from "./util.js";

export function parseDeploys(input: string): IngestResult<Event> {
  const accepted: Event[] = [];
  const errors: Array<{ row: number; reason: string }> = [];

  // Support both JSON array and JSONL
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
    // JSONL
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

    const sha = str(rec, "sha");
    if (!sha) {
      errors.push({ row: rowNum, reason: "missing sha field" });
      continue;
    }

    const service = str(rec, "service");
    if (!service) {
      errors.push({ row: rowNum, reason: "missing service field" });
      continue;
    }

    const ts = parseTs(rec["timestamp"]);
    if (Number.isNaN(ts)) {
      errors.push({ row: rowNum, reason: "missing or invalid timestamp" });
      continue;
    }

    const author = str(rec, "author");
    const rawDiffstat = rec["diffstat"];
    const diffstatRec = asRecord(rawDiffstat);
    const diffstat = diffstatRec
      ? {
          added: typeof diffstatRec["added"] === "number" ? diffstatRec["added"] : 0,
          removed: typeof diffstatRec["removed"] === "number" ? diffstatRec["removed"] : 0,
        }
      : undefined;

    const id = stableId(`deploy:${ts}:${service}:${sha}`);

    const event: Event = {
      id,
      ts,
      kind: "deploy",
      service,
      severity: "info",
      message: `Deploy ${sha.slice(0, 8)} to ${service}${author ? ` by ${author}` : ""}`,
      meta: {
        sha,
        ...(author !== undefined ? { author } : {}),
        ...(diffstat !== undefined ? { diffstat } : {}),
      },
    };

    accepted.push(event);
  }

  return { accepted, errors };
}

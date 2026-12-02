/**
 * Demo incident dataset loader.
 *
 * Contract: `loadDemo()` reads the files in data/ and returns a fully
 * resolved CausalGraph and ranked Hypothesis[].  Pure after I/O —
 * deterministic given the same files on disk.
 *
 * The demo incident: a bad deploy to payments-service causes postgres
 * connection pool exhaustion, which cascades through order-service and
 * api-gateway.  Root cause: the deploy + db connection exhaustion chain.
 */

import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { join, dirname } from "path";
import { parseLogs } from "./ingest/logs.js";
import { parseDeploys } from "./ingest/deploys.js";
import { parseAlerts } from "./ingest/alerts.js";
import { buildGraph } from "./causal/graph.js";
import { rankHypotheses } from "./causal/rank.js";
import { generatePostmortem } from "./narrate/postmortem.js";
import type { Event, CausalGraph, Hypothesis } from "./types.js";
import type { DependencyMap } from "./causal/score.js";
import type { Postmortem } from "./narrate/postmortem.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "../../data");

/** Service dependency map for the demo incident. */
export const DEMO_DEPS: DependencyMap = new Map([
  ["payments-service",   new Set(["postgres-primary"])],
  ["order-service",      new Set(["payments-service", "postgres-primary"])],
  ["api-gateway",        new Set(["payments-service", "order-service", "auth-service"])],
  ["notification-service", new Set(["order-service"])],
]);

export interface DemoResult {
  events: Event[];
  graph: CausalGraph;
  hypotheses: Hypothesis[];
  postmortem: Postmortem;
  ingestErrors: Array<{ source: string; row: number; reason: string }>;
}

export function loadDemo(): DemoResult {
  const logsRaw    = readFileSync(join(DATA_DIR, "demo-logs.jsonl"),    "utf8");
  const deploysRaw = readFileSync(join(DATA_DIR, "demo-deploys.json"),  "utf8");
  const alertsRaw  = readFileSync(join(DATA_DIR, "demo-alerts.json"),   "utf8");

  const logsResult    = parseLogs(logsRaw);
  const deploysResult = parseDeploys(deploysRaw);
  const alertsResult  = parseAlerts(alertsRaw);

  const ingestErrors = [
    ...logsResult.errors.map((e)    => ({ source: "logs",    ...e })),
    ...deploysResult.errors.map((e) => ({ source: "deploys", ...e })),
    ...alertsResult.errors.map((e)  => ({ source: "alerts",  ...e })),
  ];

  const events: Event[] = [
    ...logsResult.accepted,
    ...deploysResult.accepted,
    ...alertsResult.accepted,
  ];

  const graph      = buildGraph(events, DEMO_DEPS);
  const hypotheses = rankHypotheses(graph);
  const postmortem = generatePostmortem(graph, hypotheses, "INC-20240315-001");

  return { events, graph, hypotheses, postmortem, ingestErrors };
}

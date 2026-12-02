/**
 * Fastify routes for Séance.
 *
 * Contract: registers all HTTP + SSE routes on a Fastify instance.
 * SSE stream emits reconstruction progress event-by-event (R4.2).
 *
 * Routes:
 *   GET  /api/demo                  — full demo reconstruction result (JSON)
 *   GET  /api/demo/stream           — SSE stream of reconstruction steps
 *   POST /api/analyze               — ingest body { logs, deploys, alerts } and return result
 *   GET  /api/weights               — scoring weights (for UI transparency)
 *
 * SSE event types:
 *   { type: "node",  data: CausalNode }
 *   { type: "edge",  data: Edge }
 *   { type: "hypothesis", data: Hypothesis }
 *   { type: "postmortem", data: Postmortem }
 *   { type: "done" }
 *   { type: "error", data: { message: string } }
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { parseLogs } from "../ingest/logs.js";
import { parseDeploys } from "../ingest/deploys.js";
import { parseAlerts } from "../ingest/alerts.js";
import { buildGraph } from "../causal/graph.js";
import { rankHypotheses } from "../causal/rank.js";
import { generatePostmortem } from "../narrate/postmortem.js";
import { WEIGHTS, EDGE_THRESHOLD, TOP_K_EDGES } from "../causal/weights.js";
import { loadDemo, DEMO_DEPS } from "../demo.js";
import type { DependencyMap } from "../causal/score.js";
import type { Event } from "../types.js";

// ---------------------------------------------------------------------------
// Route registration
// ---------------------------------------------------------------------------

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  // ---- GET /api/demo -------------------------------------------------------
  app.get("/api/demo", async (_req: FastifyRequest, reply: FastifyReply) => {
    try {
      const result = loadDemo();
      return reply.send({
        events: result.events,
        graph: result.graph,
        hypotheses: result.hypotheses,
        postmortem: result.postmortem,
        ingestErrors: result.ingestErrors,
      });
    } catch (err) {
      (app.log as unknown as { error: (e: unknown) => void }).error(err);
      return reply.status(500).send({ error: "Failed to load demo dataset" });
    }
  });

  // ---- GET /api/demo/stream ------------------------------------------------
  // Server-Sent Events: emits nodes, then edges, then hypotheses, then postmortem.
  app.get("/api/demo/stream", async (_req: FastifyRequest, reply: FastifyReply) => {
    reply.raw.setHeader("Content-Type",  "text/event-stream");
    reply.raw.setHeader("Cache-Control", "no-cache, no-transform");
    reply.raw.setHeader("Connection",    "keep-alive");
    reply.raw.setHeader("Content-Encoding", "identity");
    reply.raw.setHeader("X-Accel-Buffering", "no");
    reply.raw.flushHeaders();

    // Proxies (Cloudflare, nginx) hold a response until they see enough bytes.
    // A 2KB SSE comment preamble forces the first flush so the client connects
    // immediately instead of waiting for the whole reconstruction to finish.
    reply.raw.write(`: ${" ".repeat(2048)}\n\n`);

    const send = (type: string, data?: unknown) => {
      const payload = data !== undefined
        ? `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`
        : `event: ${type}\ndata: {}\n\n`;
      reply.raw.write(payload);
    };

    try {
      const result = loadDemo();
      const { graph, hypotheses, postmortem } = result;

      // Stream nodes first (they define the graph vertices)
      for (const node of graph.nodes) {
        send("node", node);
        await delay(30);
      }

      // Then edges (graph builds edge-by-edge as the UI animates in)
      for (const edge of graph.edges) {
        send("edge", edge);
        await delay(60);
      }

      // Then ranked hypotheses
      for (const hyp of hypotheses) {
        send("hypothesis", hyp);
        await delay(80);
      }

      // Then the full postmortem
      send("postmortem", postmortem);

      // Done
      send("done");
      reply.raw.end();
    } catch (err) {
      (app.log as unknown as { error: (e: unknown) => void }).error(err);
      send("error", { message: String(err) });
      reply.raw.end();
    }
  });

  // ---- POST /api/analyze ---------------------------------------------------
  interface AnalyzeBody {
    logs?: string;
    deploys?: string;
    alerts?: string;
    deps?: Record<string, string[]>;
    incidentId?: string;
  }

  app.post(
    "/api/analyze",
    async (req: FastifyRequest<{ Body: AnalyzeBody }>, reply: FastifyReply) => {
      const { logs = "", deploys = "", alerts = "", deps = {}, incidentId } = req.body ?? {};

      const ingestErrors: Array<{ source: string; row: number; reason: string }> = [];
      const allEvents: Event[] = [];

      if (logs) {
        const r = parseLogs(logs);
        allEvents.push(...r.accepted);
        ingestErrors.push(...r.errors.map((e) => ({ source: "logs", ...e })));
      }
      if (deploys) {
        const r = parseDeploys(deploys);
        allEvents.push(...r.accepted);
        ingestErrors.push(...r.errors.map((e) => ({ source: "deploys", ...e })));
      }
      if (alerts) {
        const r = parseAlerts(alerts);
        allEvents.push(...r.accepted);
        ingestErrors.push(...r.errors.map((e) => ({ source: "alerts", ...e })));
      }

      const depMap: DependencyMap = new Map(
        Object.entries(deps).map(([k, v]) => [k, new Set(v)]),
      );

      const graph      = buildGraph(allEvents, depMap);
      const hypotheses = rankHypotheses(graph);
      const postmortem = generatePostmortem(graph, hypotheses, incidentId);

      return reply.send({ events: allEvents, graph, hypotheses, postmortem, ingestErrors });
    },
  );

  // ---- POST /api/analyze/stream --------------------------------------------
  interface StreamBody extends AnalyzeBody {}

  app.post(
    "/api/analyze/stream",
    async (req: FastifyRequest<{ Body: StreamBody }>, reply: FastifyReply) => {
      reply.raw.setHeader("Content-Type",  "text/event-stream");
      reply.raw.setHeader("Cache-Control", "no-cache");
      reply.raw.setHeader("Connection",    "keep-alive");
      reply.raw.setHeader("X-Accel-Buffering", "no");
      reply.raw.flushHeaders();

      const send = (type: string, data?: unknown) => {
        const payload = data !== undefined
          ? `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`
          : `event: ${type}\ndata: {}\n\n`;
        reply.raw.write(payload);
      };

      try {
        const { logs = "", deploys = "", alerts = "", deps = {}, incidentId } =
          req.body ?? {};

        const allEvents: Event[] = [];
        if (logs)    allEvents.push(...parseLogs(logs).accepted);
        if (deploys) allEvents.push(...parseDeploys(deploys).accepted);
        if (alerts)  allEvents.push(...parseAlerts(alerts).accepted);

        const depMap: DependencyMap = new Map(
          Object.entries(deps).map(([k, v]) => [k, new Set(v)]),
        );

        const graph      = buildGraph(allEvents, depMap);
        const hypotheses = rankHypotheses(graph);
        const postmortem = generatePostmortem(graph, hypotheses, incidentId);

        for (const node of graph.nodes) {
          send("node", node);
          await delay(20);
        }
        for (const edge of graph.edges) {
          send("edge", edge);
          await delay(40);
        }
        for (const hyp of hypotheses) {
          send("hypothesis", hyp);
        }
        send("postmortem", postmortem);
        send("done");
        reply.raw.end();
      } catch (err) {
        (app.log as unknown as { error: (e: unknown) => void }).error(err);
        send("error", { message: String(err) });
        reply.raw.end();
      }
    },
  );

  // ---- GET /api/weights ----------------------------------------------------
  app.get("/api/weights", async (_req: FastifyRequest, reply: FastifyReply) => {
    return reply.send({ weights: WEIGHTS, edgeThreshold: EDGE_THRESHOLD, topK: TOP_K_EDGES });
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

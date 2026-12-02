/**
 * Hook: useReconstruction
 *
 * Contract: connects to the SSE endpoint and returns a ReconstructionState
 * that updates as each node/edge/hypothesis/postmortem event arrives.
 * Cleans up the EventSource on unmount.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import type { ReconstructionState, SseEvent } from "../types.js";
import type { CausalNode, Edge, Hypothesis } from "../../types.js";
import type { Postmortem } from "../../narrate/postmortem.js";

const INITIAL: ReconstructionState = {
  status: "idle",
  nodes: [],
  edges: [],
  hypotheses: [],
  postmortem: null,
  error: null,
};

export function useReconstruction(
  endpoint: string,
  autoStart = true,
  staticOnly = false,
) {
  const [state, setState] = useState<ReconstructionState>(INITIAL);
  const esRef = useRef<EventSource | null>(null);

  const start = useCallback(() => {
    // Clean up any existing connection
    esRef.current?.close();

    setState({ ...INITIAL, status: "streaming" });

    if (staticOnly) {
      // No server: the deterministic result is a static file. Same shape as
      // the live JSON endpoint, so the reducer is unchanged.
      void fetch(endpoint)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((json) => {
          setState((prev) => ({
            ...prev,
            nodes: (json.graph?.nodes ?? []) as ReconstructionState["nodes"],
            edges: (json.graph?.edges ?? []) as ReconstructionState["edges"],
            hypotheses: (json.hypotheses ?? []) as ReconstructionState["hypotheses"],
            postmortem: (json.postmortem ?? null) as ReconstructionState["postmortem"],
            status: "done",
          }));
        })
        .catch(() => setState((prev) => ({ ...prev, status: "error", error: "Demo data unavailable" })));
      return;
    }

    const es = new EventSource(endpoint);
    esRef.current = es;

    // Proxies may buffer the SSE stream indefinitely (Cloudflare does). The
    // stream is just a replay of a deterministic computation, so the same
    // result is available from the JSON endpoint. If no event has arrived by
    // the deadline, fall back so the pane is never stuck on a spinner.
    let received = false;

    // Fetch the deterministic result in parallel with the stream. Proxies can
    // buffer SSE for many seconds; the JSON endpoint answers in ~1s, so the
    // pane fills immediately and the stream only upgrades the animation.
    void fetch(endpoint.replace(/\/stream$/, ""))
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((json: {
          graph?: { nodes?: unknown[]; edges?: unknown[] };
          hypotheses?: unknown[];
          postmortem?: unknown;
        }) => {
          es.close();
          setState((prev) => ({
            ...prev,
            nodes: (json.graph?.nodes ?? []) as ReconstructionState["nodes"],
            edges: (json.graph?.edges ?? []) as ReconstructionState["edges"],
            hypotheses: (json.hypotheses ?? []) as ReconstructionState["hypotheses"],
            postmortem: (json.postmortem ?? null) as ReconstructionState["postmortem"],
            status: "done",
          }));
        })
        .catch(() => { /* leave the stream to keep trying */ });

    function handleEvent(type: string, raw: string) {
      received = true;
      const data = JSON.parse(raw) as unknown;
      setState((prev) => applyEvent(prev, { type, data } as SseEvent));
    }

    es.addEventListener("node",        (e: MessageEvent) => handleEvent("node",        e.data));
    es.addEventListener("edge",        (e: MessageEvent) => handleEvent("edge",        e.data));
    es.addEventListener("hypothesis",  (e: MessageEvent) => handleEvent("hypothesis",  e.data));
    es.addEventListener("postmortem",  (e: MessageEvent) => handleEvent("postmortem",  e.data));
    es.addEventListener("done",        () => {
      setState((prev) => ({ ...prev, status: "done" }));
      es.close();
    });
    es.addEventListener("error",       (e: MessageEvent) => {
      const msg = e.data ? (JSON.parse(e.data) as { message: string }).message : "Stream error";
      setState((prev) => ({ ...prev, status: "error", error: msg }));
      es.close();
    });

    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) {
        setState((prev) =>
          prev.status === "streaming"
            ? { ...prev, status: "error", error: "Connection closed unexpectedly" }
            : prev,
        );
      }
    };
  }, [endpoint, staticOnly]);

  useEffect(() => {
    if (autoStart) start();
    return () => { esRef.current?.close(); };
  }, [start, autoStart]);

  return { state, restart: start };
}

// ---------------------------------------------------------------------------
// Pure state reducer for SSE events
// ---------------------------------------------------------------------------

function applyEvent(prev: ReconstructionState, event: SseEvent): ReconstructionState {
  switch (event.type) {
    case "node": {
      const node = event.data as CausalNode;
      // A buffering proxy can deliver the whole stream after the JSON fallback
      // already rendered it; keep the first copy so rows never duplicate.
      if (prev.nodes.some((n) => n.id === node.id)) return prev;
      return { ...prev, nodes: [...prev.nodes, node] };
    }
    case "edge": {
      const edge = event.data as Edge;
      const id = `${edge.from}->${edge.to}`;
      if (prev.edges.some((e) => `${e.from}->${e.to}` === id)) return prev;
      return { ...prev, edges: [...prev.edges, edge] };
    }
    case "hypothesis":
      return {
        ...prev,
        hypotheses: [...prev.hypotheses, event.data as Hypothesis],
      };
    case "postmortem":
      return {
        ...prev,
        postmortem: event.data as Postmortem,
      };
    case "done":
      return { ...prev, status: "done" };
    case "error":
      return {
        ...prev,
        status: "error",
        error: (event.data as { message: string }).message,
      };
    default:
      return prev;
  }
}

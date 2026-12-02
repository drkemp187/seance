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

export function useReconstruction(endpoint: string, autoStart = true) {
  const [state, setState] = useState<ReconstructionState>(INITIAL);
  const esRef = useRef<EventSource | null>(null);

  const start = useCallback(() => {
    // Clean up any existing connection
    esRef.current?.close();

    setState({ ...INITIAL, status: "streaming" });

    const es = new EventSource(endpoint);
    esRef.current = es;

    function handleEvent(type: string, raw: string) {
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
  }, [endpoint]);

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
    case "node":
      return {
        ...prev,
        nodes: [...prev.nodes, event.data as CausalNode],
      };
    case "edge":
      return {
        ...prev,
        edges: [...prev.edges, event.data as Edge],
      };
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

/**
 * Re-exports and web-layer-only types.
 *
 * Contract: web components import their data types from here, not directly
 * from src/types.ts, so the web bundle's type surface stays explicit.
 */

export type {
  Event,
  EventKind,
  Severity,
  CausalNode,
  Edge,
  Evidence,
  EvidenceKind,
  CausalGraph,
  Hypothesis,
} from "../types.js";

export type { Postmortem, Claim, TimelineEntry } from "../narrate/postmortem.js";

// ---------------------------------------------------------------------------
// SSE event discriminated union
// ---------------------------------------------------------------------------

export type SseEvent =
  | { type: "node";       data: import("../types.js").CausalNode }
  | { type: "edge";       data: import("../types.js").Edge }
  | { type: "hypothesis"; data: import("../types.js").Hypothesis }
  | { type: "postmortem"; data: import("../narrate/postmortem.js").Postmortem }
  | { type: "done" }
  | { type: "error";      data: { message: string } };

// ---------------------------------------------------------------------------
// Reconstruction state (held in App)
// ---------------------------------------------------------------------------

export interface ReconstructionState {
  status: "idle" | "streaming" | "done" | "error";
  nodes: import("../types.js").CausalNode[];
  edges: import("../types.js").Edge[];
  hypotheses: import("../types.js").Hypothesis[];
  postmortem: import("../narrate/postmortem.js").Postmortem | null;
  error: string | null;
}

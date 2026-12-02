/**
 * Core data model for Séance.
 *
 * Contract: every layer communicates through these types only.
 * Nothing crosses an ingest/causal/narrate boundary without being
 * expressed as Event, CausalNode, Edge, or Evidence.
 */

// ---------------------------------------------------------------------------
// Events — the normalised atoms produced by ingest adapters
// ---------------------------------------------------------------------------

export type EventKind = "log" | "deploy" | "alert" | "note";
export type Severity = "debug" | "info" | "warn" | "error" | "critical";

export interface Event {
  /** Stable identifier — hash of source content when possible. */
  id: string;
  /** Unix milliseconds. */
  ts: number;
  kind: EventKind;
  service: string;
  severity: Severity;
  message: string;
  traceId?: string;
  meta: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Causal graph
// ---------------------------------------------------------------------------

export type EvidenceKind =
  | "trace"
  | "temporal"
  | "dependency"
  | "deploy"
  | "signature";

export interface Evidence {
  kind: EvidenceKind;
  detail: string;
  weight: number;
}

export interface Edge {
  from: string; // CausalNode id
  to: string;   // CausalNode id
  score: number;
  evidence: Evidence[];
}

export interface CausalNode {
  id: string;
  event: Event;
  label: string;
  /** Sum of incoming edge scores from this node's perspective. */
  score: number;
}

export interface CausalGraph {
  nodes: CausalNode[];
  edges: Edge[];
}

// ---------------------------------------------------------------------------
// Hypothesis
// ---------------------------------------------------------------------------

export interface Hypothesis {
  rootNodeId: string;
  score: number;
  /** Ordered chain from root to deepest downstream node. */
  evidenceChain: Edge[];
  /** All node ids reachable downstream. */
  blastRadius: string[];
}

// ---------------------------------------------------------------------------
// Ingest result
// ---------------------------------------------------------------------------

export interface IngestResult<T> {
  accepted: T[];
  errors: Array<{ row: number; reason: string }>;
}

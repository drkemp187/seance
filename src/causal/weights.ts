/**
 * Scoring weights for causal edge evidence.
 *
 * Contract: all weights are positive constants. They are exposed here so the
 * UI and tests can read them directly. No randomness; arithmetic is deterministic.
 *
 * Five evidence kinds (R2.2):
 *   temporal   — events close in time are more likely causal
 *   trace      — shared traceId is strong evidence of direct causation
 *   dependency — events on known dependent services correlate
 *   deploy     — a recent deploy on the upstream service raises suspicion
 *   signature  — similar error message tokens suggest a propagated failure
 */

export const WEIGHTS = {
  /** Max score when events are simultaneous; decays to 0 at TEMPORAL_DECAY_MS. */
  trace: 0.40,
  temporal: 0.25,
  dependency: 0.15,
  deploy: 0.12,
  signature: 0.08,
} as const;

/** Temporal decay half-life in milliseconds (5 minutes). */
export const TEMPORAL_DECAY_MS = 5 * 60 * 1000;

/**
 * Minimum edge score to keep in the pruned graph.
 * Edges below this threshold are discarded.
 */
export const EDGE_THRESHOLD = 0.05;

/** Maximum incoming edges to retain per node after pruning. */
export const TOP_K_EDGES = 5;

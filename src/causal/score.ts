/**
 * Edge scoring between two Events.
 *
 * Contract: `scoreEdge(a, b, deps)` is pure and deterministic.
 * It returns an Evidence[] and a total score for the directed edge a→b
 * (meaning: event `a` may have caused event `b`).
 *
 * No I/O, no mutation. All five evidence kinds from R2.2 are evaluated.
 */

import type { Event, Evidence } from "../types.js";
import {
  WEIGHTS,
  TEMPORAL_DECAY_MS,
} from "./weights.js";

/** Service dependency map: key depends on each value in the array. */
export type DependencyMap = ReadonlyMap<string, ReadonlySet<string>>;

export interface ScoreResult {
  evidence: Evidence[];
  score: number;
}

/**
 * Score a directed causal edge from `cause` to `effect`.
 *
 * @param cause  — the upstream event (potential root cause)
 * @param effect — the downstream event (potential symptom)
 * @param deps   — static service dependency map
 */
export function scoreEdge(
  cause: Event,
  effect: Event,
  deps: DependencyMap = new Map(),
): ScoreResult {
  // Causation requires cause to precede (or coincide with) effect.
  if (cause.ts > effect.ts) return { evidence: [], score: 0 };
  if (cause.id === effect.id) return { evidence: [], score: 0 };

  const evidence: Evidence[] = [];

  // ---- Shared traceId -------------------------------------------------------
  if (
    cause.traceId !== undefined &&
    effect.traceId !== undefined &&
    cause.traceId === effect.traceId
  ) {
    evidence.push({
      kind: "trace",
      detail: `shared traceId ${cause.traceId}`,
      weight: WEIGHTS.trace,
    });
  }

  // ---- Temporal adjacency ---------------------------------------------------
  const dtMs = effect.ts - cause.ts;
  if (dtMs >= 0) {
    // Exponential decay: score = weight * exp(-dt / half_life)
    const temporalScore =
      WEIGHTS.temporal * Math.exp(-dtMs / TEMPORAL_DECAY_MS);
    if (temporalScore > 1e-6) {
      evidence.push({
        kind: "temporal",
        detail: `${dtMs}ms apart`,
        weight: round6(temporalScore),
      });
    }
  }

  // ---- Service dependency ---------------------------------------------------
  const effectDeps = deps.get(effect.service);
  if (effectDeps && effectDeps.has(cause.service)) {
    evidence.push({
      kind: "dependency",
      detail: `${effect.service} depends on ${cause.service}`,
      weight: WEIGHTS.dependency,
    });
  }

  // ---- Deploy recency -------------------------------------------------------
  if (cause.kind === "deploy" && cause.service === effect.service) {
    // Stronger weight when the deploy immediately precedes the effect
    const decayedDeploy =
      WEIGHTS.deploy * Math.exp(-dtMs / TEMPORAL_DECAY_MS);
    evidence.push({
      kind: "deploy",
      detail: `deploy ${cause.meta["sha"] ?? "unknown"} on ${cause.service} preceded event`,
      weight: round6(decayedDeploy),
    });
  }

  // ---- Error signature similarity ------------------------------------------
  if (
    (cause.severity === "error" || cause.severity === "critical") &&
    (effect.severity === "error" || effect.severity === "critical")
  ) {
    const sim = tokenSimilarity(cause.message, effect.message);
    if (sim > 0) {
      evidence.push({
        kind: "signature",
        detail: `message token overlap ${(sim * 100).toFixed(0)}%`,
        weight: round6(WEIGHTS.signature * sim),
      });
    }
  }

  const score = round6(evidence.reduce((s, e) => s + e.weight, 0));
  return { evidence, score };
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Jaccard similarity of lowercased word tokens. */
function tokenSimilarity(a: string, b: string): number {
  const tokA = new Set(tokenize(a));
  const tokB = new Set(tokenize(b));
  if (tokA.size === 0 || tokB.size === 0) return 0;

  let intersection = 0;
  for (const t of tokA) {
    if (tokB.has(t)) intersection++;
  }
  const union = tokA.size + tokB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[\s\W]+/)
    .filter((t) => t.length > 2);
}

function round6(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000;
}

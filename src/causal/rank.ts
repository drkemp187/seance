/**
 * Root-cause hypothesis ranking.
 *
 * Contract: `rankHypotheses(graph)` is pure and deterministic (R2.4).
 * Returns Hypothesis[] ordered by descending score.
 *
 * A root is a node with no incoming edges.
 * Score = sum of outgoing edge scores × severity multiplier × blast-radius size.
 * Evidence chain = BFS shortest path from root to deepest reachable node.
 */

import type { CausalGraph, Edge, Hypothesis } from "../types.js";
import type { Severity } from "../types.js";

const SEVERITY_WEIGHT: Record<Severity, number> = {
  debug: 0.1,
  info: 0.3,
  warn: 0.6,
  error: 1.0,
  critical: 1.5,
};

/**
 * Rank root-cause hypotheses from a CausalGraph.
 * Returns the list sorted by score descending.
 */
export function rankHypotheses(graph: CausalGraph): Hypothesis[] {
  const { nodes, edges } = graph;
  if (nodes.length === 0) return [];

  // Build adjacency and reverse adjacency
  const outgoing = new Map<string, Edge[]>(nodes.map((n) => [n.id, []]));
  const incoming = new Map<string, Edge[]>(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    outgoing.get(e.from)?.push(e);
    incoming.get(e.to)?.push(e);
  }

  // Roots: nodes with no incoming edges
  const roots = nodes.filter((n) => (incoming.get(n.id)?.length ?? 0) === 0);

  const hypotheses: Hypothesis[] = roots.map((root) => {
    const blast = reachable(root.id, outgoing);
    const chain = longestPath(root.id, outgoing);

    const severityMul = SEVERITY_WEIGHT[root.event.severity] ?? 1.0;
    const blastScore = blast.length;

    // Sum of outgoing edge scores from root
    const rootOutScore = (outgoing.get(root.id) ?? []).reduce(
      (s, e) => s + e.score,
      0,
    );

    const score =
      Math.round((rootOutScore * severityMul * (1 + blastScore * 0.1)) * 1_000_000) /
      1_000_000;

    return {
      rootNodeId: root.id,
      score,
      evidenceChain: chain,
      blastRadius: blast,
    };
  });

  // Sort by score descending; break ties by rootNodeId for determinism
  hypotheses.sort((a, b) =>
    b.score !== a.score ? b.score - a.score : a.rootNodeId.localeCompare(b.rootNodeId),
  );

  return hypotheses;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** All node ids reachable from `startId` via BFS. Does not include `startId`. */
function reachable(startId: string, outgoing: Map<string, Edge[]>): string[] {
  const visited = new Set<string>();
  const queue = [startId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const e of outgoing.get(id) ?? []) {
      if (!visited.has(e.to)) {
        visited.add(e.to);
        queue.push(e.to);
      }
    }
  }
  return [...visited].sort();
}

/**
 * Greedy longest path from `startId` by always following the highest-score edge.
 * Returns the edges along that path.
 */
function longestPath(startId: string, outgoing: Map<string, Edge[]>): Edge[] {
  const chain: Edge[] = [];
  const visited = new Set<string>([startId]);
  let current = startId;

  while (true) {
    const candidates = (outgoing.get(current) ?? [])
      .filter((e) => !visited.has(e.to))
      .sort((a, b) =>
        b.score !== a.score ? b.score - a.score : a.to.localeCompare(b.to),
      );

    if (candidates.length === 0) break;
    const best = candidates[0]!;
    chain.push(best);
    visited.add(best.to);
    current = best.to;
  }

  return chain;
}

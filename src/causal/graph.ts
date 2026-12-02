/**
 * Causal graph construction from a normalised Event[].
 *
 * Contract: `buildGraph(events, deps)` is pure and deterministic (R2.4).
 * Returns a CausalGraph whose nodes are in topological order and whose
 * edges have been pruned to threshold and top-k per node.
 *
 * Pipeline (from design.md):
 *   1. Build CausalNode for every event.
 *   2. For every ordered pair (cause, effect), score the edge.
 *   3. Prune edges below threshold; keep top-k per destination node.
 *   4. Remove cycles by dropping the lowest-score back-edge.
 *   5. Topological sort.
 */

import type { CausalGraph, CausalNode, Edge, Event } from "../types.js";
import { scoreEdge, type DependencyMap } from "./score.js";
import { EDGE_THRESHOLD, TOP_K_EDGES } from "./weights.js";

/**
 * Build a pruned, cycle-free, topologically ordered CausalGraph.
 */
export function buildGraph(
  events: Event[],
  deps: DependencyMap = new Map(),
): CausalGraph {
  if (events.length === 0) return { nodes: [], edges: [] };

  // Sort events by timestamp ascending, then by id for determinism (R2.4).
  const sorted = [...events].sort((a, b) =>
    a.ts !== b.ts ? a.ts - b.ts : a.id.localeCompare(b.id),
  );

  // Build nodes
  const nodes: CausalNode[] = sorted.map((ev) => ({
    id: ev.id,
    event: ev,
    label: `[${ev.kind}] ${ev.service}: ${ev.message.slice(0, 60)}`,
    score: 0,
  }));

  const nodeIndex = new Map<string, CausalNode>(nodes.map((n) => [n.id, n]));

  // Score all forward pairs (cause must come before effect in time-sorted order)
  const candidateEdges: Edge[] = [];

  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const cause = sorted[i]!;
      const effect = sorted[j]!;
      const { evidence, score } = scoreEdge(cause, effect, deps);
      if (score >= EDGE_THRESHOLD) {
        candidateEdges.push({ from: cause.id, to: effect.id, score, evidence });
      }
    }
  }

  // Keep top-k edges per destination node, deterministically
  const edgesByDest = new Map<string, Edge[]>();
  for (const edge of candidateEdges) {
    let list = edgesByDest.get(edge.to);
    if (!list) {
      list = [];
      edgesByDest.set(edge.to, list);
    }
    list.push(edge);
  }

  const prunedEdges: Edge[] = [];
  for (const [, list] of edgesByDest) {
    list.sort((a, b) =>
      b.score !== a.score ? b.score - a.score : a.from.localeCompare(b.from),
    );
    prunedEdges.push(...list.slice(0, TOP_K_EDGES));
  }

  // Remove cycles by dropping lowest-score back-edges (Kahn-based detection)
  const acyclicEdges = removeCycles(prunedEdges, nodes.map((n) => n.id));

  // Update node scores (sum of outgoing edge scores — reflects causal influence)
  for (const edge of acyclicEdges) {
    const node = nodeIndex.get(edge.from);
    if (node) {
      node.score = Math.round((node.score + edge.score) * 1_000_000) / 1_000_000;
    }
  }

  // Topological sort of nodes
  const topoNodes = topologicalSort(nodes, acyclicEdges);

  return { nodes: topoNodes, edges: acyclicEdges };
}

// ---------------------------------------------------------------------------
// Cycle removal
// ---------------------------------------------------------------------------

/**
 * Remove cycles from a directed edge set using DFS.
 * When a back-edge is found, drop the one with the lower score.
 * Result is deterministic because edges are sorted before DFS.
 */
function removeCycles(edges: Edge[], nodeIds: string[]): Edge[] {
  // Sort edges for determinism: by score desc, then by from+to lexicographically
  const sorted = [...edges].sort((a, b) =>
    b.score !== a.score
      ? b.score - a.score
      : `${a.from}${a.to}`.localeCompare(`${b.from}${b.to}`),
  );

  const adj = new Map<string, Edge[]>();
  for (const id of nodeIds) adj.set(id, []);
  for (const e of sorted) adj.get(e.from)?.push(e);

  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color = new Map<string, 0 | 1 | 2>(nodeIds.map((id) => [id, WHITE]));
  const removed = new Set<Edge>();

  function dfs(nodeId: string) {
    color.set(nodeId, GRAY);
    const outgoing = adj.get(nodeId) ?? [];
    for (const edge of outgoing) {
      if (removed.has(edge)) continue;
      const toColor = color.get(edge.to) ?? WHITE;
      if (toColor === GRAY) {
        // Back-edge — remove it
        removed.add(edge);
      } else if (toColor === WHITE) {
        dfs(edge.to);
      }
    }
    color.set(nodeId, BLACK);
  }

  for (const id of nodeIds) {
    if ((color.get(id) ?? WHITE) === WHITE) dfs(id);
  }

  return sorted.filter((e) => !removed.has(e));
}

// ---------------------------------------------------------------------------
// Topological sort (Kahn's algorithm)
// ---------------------------------------------------------------------------

function topologicalSort(nodes: CausalNode[], edges: Edge[]): CausalNode[] {
  const inDegree = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  const adj = new Map<string, string[]>(nodes.map((n) => [n.id, []]));

  for (const e of edges) {
    inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
    adj.get(e.from)?.push(e.to);
  }

  // Start with zero-indegree nodes, sorted by id for determinism
  const queue = nodes
    .filter((n) => (inDegree.get(n.id) ?? 0) === 0)
    .map((n) => n.id)
    .sort();

  const result: CausalNode[] = [];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  while (queue.length > 0) {
    const id = queue.shift()!;
    const node = nodeMap.get(id);
    if (node) result.push(node);

    const neighbours = (adj.get(id) ?? []).slice().sort();
    for (const nid of neighbours) {
      const deg = (inDegree.get(nid) ?? 1) - 1;
      inDegree.set(nid, deg);
      if (deg === 0) {
        // Insert in sorted position for determinism
        const insertAt = queue.findIndex((q) => q > nid);
        if (insertAt === -1) queue.push(nid);
        else queue.splice(insertAt, 0, nid);
      }
    }
  }

  // Any nodes not reached (shouldn't happen after cycle removal, but be safe)
  for (const n of nodes) {
    if (!result.find((r) => r.id === n.id)) result.push(n);
  }

  return result;
}

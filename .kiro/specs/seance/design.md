# Design — Séance

## Data model
```
Event   { id, ts, kind: 'log'|'deploy'|'alert'|'note', service, severity,
          message, traceId?, meta }
CausalNode { id, event, label, score }
Edge    { from, to, score, evidence: Evidence[] }
Evidence { kind: 'trace'|'temporal'|'dependency'|'deploy'|'signature', detail, weight }
```

## Reconstruction pipeline
1. Normalise -> Event[] (ingest adapters, per-format).
2. Bucket by service and by traceId.
3. For each candidate pair, compute five evidence weights, sum to edge score.
4. Prune edges below threshold; keep the top-k per node.
5. Topological order; break cycles by lowest-score edge removal.
6. Rank roots by downstream blast radius weighted by severity.

## Scoring
Weights are constants in `src/causal/weights.ts`, exposed in the UI so a judge can
see the reasoning. Deterministic float comparison, no randomness anywhere.

## UI
Three columns: event stream (left), causal graph (centre, SVG), narrative (right).
Colour is severity, not decoration. The graph animates in as edges resolve, which
is also the demo moment.

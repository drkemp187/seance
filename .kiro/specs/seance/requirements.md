# Requirements — Séance

## R1 Ingest
- R1.1 Accept JSONL logs (timestamp, level, service, message, traceId, meta).
- R1.2 Accept a deploy timeline (sha, service, timestamp, author, diffstat).
- R1.3 Accept alert payloads (rule, severity, firstSeen, lastSeen, service).
- R1.4 Reject malformed rows with a per-row error report; never throw on bad input.

## R2 Causal reconstruction
- R2.1 Build a DAG of CausalNode from Events; edges carry an evidence record.
- R2.2 Score each edge: temporal adjacency, shared traceId, service dependency,
  deploy-recency, error-signature similarity.
- R2.3 Produce ranked root-cause hypotheses with the evidence chain for each.
- R2.4 Deterministic given identical input — same input, same graph, same order.

## R3 Narrative
- R3.1 Emit a postmortem with: summary, timeline, root cause, blast radius,
  contributing factors, action items.
- R3.2 Every claim in the narrative links to a node id in the graph.
- R3.3 No hallucinated facts: any statement not backed by evidence is omitted.

## R4 Interface
- R4.1 Dark forensics UI. Event table, causal graph, narrative pane.
- R4.2 Reconstruction streams progress over SSE; the graph builds edge by edge.
- R4.3 Keyboard-driven: j/k to move, enter to expand evidence.

## R5 Operational
- R5.1 `npm i && npm run dev` works from a clean clone.
- R5.2 Runs with no API keys — ships a deterministic local reasoner, with an
  optional LLM backend behind an env flag.
- R5.3 Docker image under 300MB.

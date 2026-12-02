# Structure

- `src/ingest/` — adapters that normalise log/alert/deploy formats into Event[]
- `src/causal/` — reconstruction: ordering, correlation, hypothesis scoring
- `src/narrate/` — postmortem prose generation from the causal graph
- `src/server/` — Fastify routes, SSE stream of reconstruction progress
- `src/web/` — React UI, dark forensics aesthetic
- `tests/` — unit + e2e

Contract between layers is a typed Event and CausalNode. Nothing crosses layers
without going through those types.

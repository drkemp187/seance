# Séance — incident autopsy

A crew of Kiro agents reconstructs the causal chain of a production incident from
the logs, deploys and alerts you already have, then writes the postmortem.

Built for **Kiroween 2026** (Costume Contest category).

**[▶ Watch the 30s demo](docs/demo.mp4)**

## The problem

Every on-call engineer has done this: 2am, 34 log lines across six services, and a
postmortem document due. The information is all there. The reconstruction is manual.

Séance does the reconstruction. You get a scored causal graph, ranked root-cause
hypotheses with the evidence for each, and a narrative where **every claim links
back to a node** — so nothing in the write-up is unsupported.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
```

No API keys, no accounts, no external services. `npm run build && npm start` for
the production bundle.

```bash
npm test             # 79 unit tests
npm run test:e2e     # 11 playwright tests
npm run typecheck
```

## How it works

```
logs.jsonl ─┐
deploys ────┼─► ingest ─► causal ─► narrate ─► UI
alerts ─────┘   adapters   graph     postmortem
```

**Ingest** — three adapters normalise everything into a typed `Event`. Malformed
rows are reported per-row, never thrown.

**Causal** — candidate pairs get five independent evidence weights: temporal
adjacency, shared traceId, service dependency, deploy recency, error-signature
similarity. Sum becomes the edge score. Low edges are pruned, top-k kept per node,
cycles broken by removing the weakest edge. Roots rank by downstream blast radius
weighted by severity. Deterministic: same input, same graph, same order.

**Narrate** — emits summary, timeline, root cause, blast radius, contributing
factors and action items. Any statement without a backing node is omitted.

## Why it stays honest

The reasoner is deterministic and local. There is no model in the claim path, so
there are no hallucinated facts. An optional LLM backend can rewrite the prose, but
it cannot introduce claims — it receives the graph and only rephrases what is
already proven.

## Built with Kiro

- `.kiro/steering/` — product, tech and structure constraints the agents work under
- `.kiro/specs/seance/` — requirements → design → tasks, committed before the code
- Built through `kiro-cli chat` against those specs

## Deploy

```bash
docker build -t seance . && docker run -p 3000:3000 seance
```

Any Node 22 host works. The app is a single process with a JSON API; there is no
database to provision.

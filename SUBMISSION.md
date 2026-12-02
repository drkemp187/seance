# Kiroween 2026 submission — Séance

## Project name
Séance

## Elevator pitch (<=200 chars)
A crew of Kiro agents reconstructs the causal chain of a production incident from your existing logs, deploys and alerts — then writes a postmortem where every claim links to evidence.

## Category
Costume Contest (haunting, polished UI)

## Links
- Repo: https://github.com/drkemp187/seance
- Live: (see tunnel URL in run notes)
- Video: docs/demo.mp4

## Inspiration
Postmortems are written by exhausted people at 2am from 34 log lines spread across
six services. The information to reconstruct the failure is always there; the
reconstruction is manual and slow, and the write-up routinely asserts causes it
cannot prove.

## What it does
Séance ingests logs, deploy events and alert payloads, builds a scored causal DAG,
ranks root-cause hypotheses with their evidence chains, and emits a postmortem in
which every claim is linked to a specific node. It shows blast radius, contributing
factors and action items. The reconstruction streams into a three-pane forensics UI.

## How we built it
TypeScript throughout. Fastify server with an SSE stream for reconstruction
progress, React 19 + Vite client, custom SVG graph rendering. The causal engine
scores candidate edges on five independent evidence dimensions (temporal adjacency,
shared traceId, service dependency, deploy recency, error-signature similarity),
prunes weak edges, breaks cycles by weakest-edge removal, and ranks roots by downstream
blast radius weighted by severity. 79 unit tests, 11 playwright tests.

Built with Kiro: `.kiro/steering/` holds product, tech and structure constraints;
`.kiro/specs/seance/` holds requirements → design → tasks, committed before the
code existed. Implementation ran through `kiro-cli chat` against those specs.

## Challenges
The reasoner had to be deterministic — same input, same graph, same order — or the
output is untrustworthy for a postmortem. That ruled out sampling anywhere in the
claim path. Keeping claims evidence-linked meant the narrative generator can only
phrase what the graph proves, never introduce a fact.

Second: buffering proxies. Cloudflare holds an SSE response until it has enough
bytes, which left the UI spinning for ten seconds on a deployed instance. Fixed by
fetching the deterministic result in parallel with the stream, so SSE only drives
the animation and correctness never depends on it.

## Accomplishments
A deployed, tested tool where the causal graph, the narrative and the evidence all
agree with each other by construction, not by convention.

## What we learned
Proxies change the semantics of streaming. A stream is a UI affordance, not a
transport guarantee.

## What's next
Adapters for OTel spans and PagerDuty; a diff mode that compares two incidents;
optional LLM rewriting of prose that cannot introduce claims.

## Built with
typescript, react, vite, fastify, node.js, sse, playwright, vitest, kiro, svg

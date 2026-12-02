# Tech

- TypeScript everywhere, Node 22, strict mode, no `any` in exported surfaces.
- Server: Fastify. Client: React 19 + Vite. Graph rendering: custom SVG, no canvas.
- Tests: vitest for units, playwright for the demo path.
- Storage: SQLite via better-sqlite3. No external services. Judges must be able to
  run `npm i && npm run dev` on a clean machine.
- Every module ships with a doc comment stating its contract.

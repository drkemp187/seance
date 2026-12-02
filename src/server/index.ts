/**
 * Séance server entry point.
 *
 * Contract: starts a Fastify server on PORT (default 3000),
 * registers all routes, and serves the built web UI from dist/web/
 * when NODE_ENV=production.
 */

import Fastify, { type FastifyBaseLogger } from "fastify";
import cors from "@fastify/cors";
import staticPlugin from "@fastify/static";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { existsSync } from "fs";
import { registerRoutes } from "./routes.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env["PORT"] ?? 3000);
const IS_PROD = process.env["NODE_ENV"] === "production";

const app = Fastify({
  logger: {
    transport: {
      target: "pino-pretty",
      options: { colorize: true },
    },
  },
});

const log = app.log as unknown as FastifyBaseLogger & { info: (m: string) => void; error: (e: unknown) => void };

await app.register(cors, { origin: true });

// Serve static web build in production
if (IS_PROD) {
  const webDist = join(__dirname, "../../web");
  if (existsSync(webDist)) {
    await app.register(import("@fastify/static"), {
      root: webDist,
      prefix: "/",
      wildcard: false,
    });
    // SPA fallback: every non-API GET renders the app shell.
    app.get("/*", (req, reply) => {
      if (req.url.startsWith("/api/")) {
        return reply.code(404).send({ message: "Not found" });
      }
      return reply.sendFile("index.html");
    });
  } else {
    console.warn(`web build missing at ${webDist}`);
  }
}

await registerRoutes(app);

try {
  await app.listen({ port: PORT, host: "0.0.0.0" });
  log.info(`Séance server listening on http://localhost:${PORT}`);
} catch (err) {
  log.error(err);
  process.exit(1);
}

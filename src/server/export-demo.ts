/**
 * Writes the demo reconstruction to a static JSON file.
 *
 * Contract: emits dist/web/demo.json with the exact shape the client's
 * loadStaticDemo() consumes, so the UI can run with no server at all
 * (GitHub Pages). Same deterministic computation as the live endpoint.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadDemo } from "../demo.js";

const demo = loadDemo();
const out = join(process.cwd(), "dist", "web", "demo.json");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(demo));
console.log(
  `wrote ${out}: ${demo.events.length} events, ${demo.graph.edges.length} edges`,
);

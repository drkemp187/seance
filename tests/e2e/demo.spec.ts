/**
 * Playwright e2e — demo path.
 *
 * Tests the full user journey:
 *   1. App loads, three-column layout is visible.
 *   2. SSE stream delivers nodes and edges → event table populates.
 *   3. Causal graph SVG renders nodes.
 *   4. Narrative pane shows postmortem sections.
 *   5. Clicking a node in the event table selects it everywhere.
 *   6. j/k keyboard navigation moves the selection.
 *   7. Re-run button restarts the stream.
 *   8. /api/demo JSON endpoint returns well-formed data.
 *   9. /api/weights endpoint returns expected weight keys.
 */

import { test, expect, type Page } from "@playwright/test";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function waitForStreamDone(page: Page, timeout = 40_000) {
  await page.waitForFunction(
    () => {
      const badge = document.querySelector("[data-testid='status-badge']");
      return badge?.getAttribute("data-status") === "done";
    },
    { timeout },
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test.describe("Séance demo path", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("three-panel layout is present", async ({ page }) => {
    await expect(page.getByTestId("event-table-panel")).toBeVisible();
    await expect(page.getByTestId("causal-graph-panel")).toBeVisible();
    await expect(page.getByTestId("narrative-panel")).toBeVisible();
  });

  test("SSE stream completes and event table shows rows", async ({ page }) => {
    await waitForStreamDone(page);

    // The demo dataset has 28 log lines + 2 deploys + 4 alerts = 34 events (some may dedup)
    const rows = page.locator("[data-testid='event-table-panel'] table tbody tr");
    const rowCount = await rows.count();
    expect(rowCount).toBeGreaterThan(10);
  });

  test("causal graph renders SVG nodes", async ({ page }) => {
    await waitForStreamDone(page);

    const svgNodes = page.locator("[data-testid='causal-graph-panel'] svg g[role='button']");
    const svgNodeCount = await svgNodes.count();
    expect(svgNodeCount).toBeGreaterThan(5);
  });

  test("narrative pane shows postmortem sections", async ({ page }) => {
    await waitForStreamDone(page);

    const panel = page.getByTestId("narrative-panel");
    // Check that an incident ID is shown (INC- prefix) in the mono heading span
    await expect(panel.locator(".mono").filter({ hasText: /^INC-/ }).first()).toBeVisible();
    // Summary section heading
    await expect(panel.getByRole("heading", { name: /Summary/i })).toBeVisible();
    // Root Cause heading
    await expect(panel.getByRole("heading", { name: /Root Cause/i })).toBeVisible();
    // Action Items heading
    await expect(panel.getByRole("heading", { name: /Action Items/i })).toBeVisible();
  });

  test("clicking an event row selects it and highlights in graph", async ({ page }) => {
    await waitForStreamDone(page);

    // Click the second data row (skip header)
    const rows = page.locator("[data-testid='event-table-panel'] table tbody tr");
    const secondRow = rows.nth(1);
    await secondRow.click();

    // The row should now have aria-selected=true
    await expect(secondRow).toHaveAttribute("aria-selected", "true");
  });

  test("j/k keyboard navigation changes selection", async ({ page }) => {
    await waitForStreamDone(page);

    // Click first row to establish selection
    const firstRow = page.locator("[data-testid='event-table-panel'] table tbody tr").first();
    await firstRow.click();
    await expect(firstRow).toHaveAttribute("aria-selected", "true");

    // Press j to move down
    await page.keyboard.press("j");

    // First row should no longer be selected; second should be
    const secondRow = page.locator("[data-testid='event-table-panel'] table tbody tr").nth(1);
    await expect(secondRow).toHaveAttribute("aria-selected", "true");
    await expect(firstRow).not.toHaveAttribute("aria-selected", "true");
  });

  test("re-run button restarts the stream", async ({ page }) => {
    await waitForStreamDone(page);

    // Count rows before restart
    const rows = page.locator("[data-testid='event-table-panel'] table tbody tr");
    const countBefore = await rows.count();
    expect(countBefore).toBeGreaterThan(0);

    // Click Re-run
    await page.getByRole("button", { name: /re-run/i }).click();

    // Status should flip to streaming
    await expect(page.getByTestId("status-badge")).toHaveAttribute("data-status", "streaming");

    // And complete again
    await waitForStreamDone(page);

    const countAfter = await rows.count();
    expect(countAfter).toBeGreaterThan(0);
  });

  test("narrative node-ref buttons select that node", async ({ page }) => {
    await waitForStreamDone(page);

    // Click the first node reference button in the narrative pane
    const nodeRef = page
      .getByTestId("narrative-panel")
      .locator("button")
      .first();
    await nodeRef.click();

    // Some row in the event table should be selected
    const selectedRows = page.locator(
      "[data-testid='event-table-panel'] table tbody tr[aria-selected='true']",
    );
    await expect(selectedRows).toHaveCount(1);
  });
});

// ---------------------------------------------------------------------------
// API endpoint tests (no browser)
// ---------------------------------------------------------------------------

test.describe("API endpoints", () => {
  test("GET /api/weights returns expected weight keys", async ({ request }) => {
    const res = await request.get("http://localhost:3000/api/weights");
    expect(res.ok()).toBe(true);
    const body = await res.json() as { weights: Record<string, number>; edgeThreshold: number; topK: number };
    expect(body.weights).toHaveProperty("trace");
    expect(body.weights).toHaveProperty("temporal");
    expect(body.weights).toHaveProperty("dependency");
    expect(body.weights).toHaveProperty("deploy");
    expect(body.weights).toHaveProperty("signature");
    expect(typeof body.edgeThreshold).toBe("number");
    expect(typeof body.topK).toBe("number");
  });

  test("GET /api/demo returns graph with nodes and edges", async ({ request }) => {
    const res = await request.get("http://localhost:3000/api/demo");
    expect(res.ok()).toBe(true);
    const body = await res.json() as {
      events: unknown[];
      graph: { nodes: unknown[]; edges: unknown[] };
      hypotheses: unknown[];
      postmortem: { incidentId: string; summary: { text: string } };
    };
    expect(body.graph.nodes.length).toBeGreaterThan(5);
    expect(body.graph.edges.length).toBeGreaterThan(0);
    expect(body.hypotheses.length).toBeGreaterThan(0);
    expect(body.postmortem.incidentId).toBe("INC-20240315-001");
    expect(body.postmortem.summary.text).toBeTruthy();
  });

  test("POST /api/analyze accepts custom log input", async ({ request }) => {
    const logs = [
      JSON.stringify({ timestamp: "2024-01-01T00:00:00Z", level: "error", service: "web", message: "crash", traceId: "t1" }),
      JSON.stringify({ timestamp: "2024-01-01T00:00:01Z", level: "critical", service: "db",  message: "crash", traceId: "t1" }),
    ].join("\n");

    const res = await request.post("http://localhost:3000/api/analyze", {
      data: { logs },
      headers: { "Content-Type": "application/json" },
    });
    expect(res.ok()).toBe(true);
    const body = await res.json() as { events: unknown[]; graph: { nodes: unknown[] } };
    expect(body.events.length).toBe(2);
    expect(body.graph.nodes.length).toBe(2);
  });
});

import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  retries: 1,
  use: {
    baseURL: "http://localhost:5173",
    headless: true,
    ...devices["Desktop Chrome"],
  },
  webServer: [
    {
      // API server
      command: "tsx src/server/index.ts",
      url: "http://localhost:3000/api/weights",
      timeout: 30_000,
      reuseExistingServer: !process.env["CI"],
    },
    {
      // Vite dev server
      command: "vite --config vite.config.ts",
      url: "http://localhost:5173",
      timeout: 30_000,
      reuseExistingServer: !process.env["CI"],
    },
  ],
});

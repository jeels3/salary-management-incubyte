import { defineConfig, devices } from "@playwright/test";
import { fileURLToPath } from "node:url";

const databaseUrl = process.env.E2E_DATABASE_URL;
if (!databaseUrl) { throw new Error("E2E_DATABASE_URL is required; use a dedicated synthetic-data database"); }
const reuseExistingServer = process.env.E2E_REUSE_SERVER === "1";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  use: { baseURL: "http://127.0.0.1:5173", channel: "chrome", headless: true, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } },
    { name: "mobile", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" } },
  ],
  webServer: [
    {
      command: "npm run dev",
      cwd: fileURLToPath(new URL("../backend", import.meta.url)),
      url: "http://127.0.0.1:3000/health",
      env: { DATABASE_URL: databaseUrl },
      reuseExistingServer,
    },
    { command: "npm run dev", url: "http://127.0.0.1:5173", reuseExistingServer },
  ],
});

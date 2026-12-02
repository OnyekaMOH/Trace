import { defineConfig } from "@playwright/test";

// Runs against the already-running dev servers (pnpm dev). Uses the locally installed Google Chrome.
// The "setup" project signs in once and saves the session, so the suite does not sign in for every test.
// The server limits sign-in attempts (30 per 15 minutes), so repeated per-test sign-ins would be refused.
const AUTH_FILE = "e2e/.auth/owner.json";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:5173",
    channel: "chrome",
    headless: true,
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      testIgnore: /auth\.setup\.ts/,
      dependencies: ["setup"],
      use: { storageState: AUTH_FILE },
    },
  ],
  reporter: [["list"]],
});

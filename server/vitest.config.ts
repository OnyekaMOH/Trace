import fs from "node:fs";
import { defineConfig } from "vitest/config";

// Load server/.env.test (test database only). Never loads the development .env.
if (fs.existsSync(".env.test")) process.loadEnvFile(".env.test");

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // Integration tests run against a separate database. Never point these at development data.
    env: {
      NODE_ENV: "test",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
      SESSION_TTL_HOURS: "8",
      // Enables the reset endpoints in tests. Firebase itself is always replaced by a mock in the tests.
      FIREBASE_WEB_API_KEY: "test-web-api-key",
      FIREBASE_SERVICE_ACCOUNT_BASE64: "test-service-account",
    },
    // Tests share one database and reset it between suites, so run files one at a time.
    setupFiles: ["test/setup-firebase.ts"],
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});

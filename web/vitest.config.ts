import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Unit and component tests for the web app. They run in jsdom (a fake browser) and never call the server:
// fetch is replaced by each test.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test/setup.ts"],
  },
});

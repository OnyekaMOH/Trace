import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Minimal typing for the one Node global this file reads. The web package does not depend on @types/node.
declare const process: { env: Record<string, string | undefined> };

// In development the browser talks to Vite on :5173, which forwards /api to the API.
// The API port defaults to :4000 (server/.env PORT) but can be overridden with TRACESTOCK_API_URL,
// for example when another local project already uses :4000.
// Same origin means the HttpOnly session cookie works without CORS.
const apiTarget = process.env.TRACESTOCK_API_URL ?? "http://localhost:4000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": { target: apiTarget, changeOrigin: false },
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
    proxy: {
      "/api": { target: apiTarget, changeOrigin: false },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});

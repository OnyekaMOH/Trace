import { createApp } from "./app.js";
import { getConfig } from "./config.js";
import { disconnectDb } from "./db.js";

const config = getConfig();
const app = createApp();

const server = app.listen(config.PORT, () => {
  console.log(`TraceStock API listening on http://localhost:${config.PORT} (${config.NODE_ENV})`);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`${signal} received, shutting down.`);
  server.close(async () => {
    await disconnectDb();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

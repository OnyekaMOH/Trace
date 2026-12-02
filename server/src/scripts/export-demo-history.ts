// Saves the stock history of one organization into a file, so it can be copied to another database.
// Run on your Mac, against your local database:
//   pnpm db:demo-export "Uselu Market Supplies (fictional demo)" "$HOME/Desktop/demo-history.json"
import { writeFileSync } from "node:fs";
import { prisma } from "../db.js";
import { exportHistory } from "./demo-history.js";

async function main(): Promise<void> {
  const [orgName, file] = process.argv.slice(2);
  if (!orgName || !file) throw new Error('Usage: db:demo-export "<organization name>" "<file to write>"');
  const data = await exportHistory(orgName);
  writeFileSync(file, JSON.stringify(data, null, 2));
  console.log(`Saved ${data.movements.length} movements, ${data.products.length} products and ${data.locations.length} locations to ${file}.`);
}

main()
  .catch((err: unknown) => {
    console.error("Export failed:", err instanceof Error ? err.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

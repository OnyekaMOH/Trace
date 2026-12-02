// Copies a saved history into a new organization owned by an existing account.
// The account must already exist (register it on the site first). Nothing is copied about other people.
// Run against the database in DATABASE_URL. The host name is printed first so you can check it:
//   DATABASE_URL="<live connection string>" pnpm db:demo-import "$HOME/Desktop/demo-history.json" you@example.com "Your Demo Organization"
import { readFileSync } from "node:fs";
import { prisma } from "../db.js";
import { importHistory, type HistoryExport } from "./demo-history.js";

async function main(): Promise<void> {
  const [file, email, newName] = process.argv.slice(2);
  if (!file || !email || !newName) throw new Error('Usage: db:demo-import "<file>" <owner email> "<new organization name>"');
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set.");
  console.log(`This will write to the database on host: ${new URL(databaseUrl).host}`);

  const owner = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!owner) throw new Error(`No account exists for ${email}. Register it on the site first.`);

  const data = JSON.parse(readFileSync(file, "utf8")) as HistoryExport;
  const result = await importHistory(data, owner.id, newName);
  console.log(`Copied ${result.movements} movements into "${newName}" for ${email}.`);
}

main()
  .catch((err: unknown) => {
    console.error("Import failed, nothing was written:", err instanceof Error ? err.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

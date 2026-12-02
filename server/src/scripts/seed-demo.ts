// Creates fictional demo organizations, each with its own owner account, sample products, locations and stock movements.
// The names are fictional but typical of small businesses in Benin City, Edo State, Nigeria.
// Each organization is built in one database transaction: if any step fails, nothing from that organization is kept.
// Run:  pnpm db:seed   (from the project root)
// Safe to run more than once: an organization that already exists is skipped, and nothing is changed.
import { randomBytes } from "node:crypto";
import { hashPassword } from "../auth/password.js";
import { prisma, type Tx } from "../db.js";
import { getConfig } from "../config.js";
import { adjustStock, issueStock, receiveStock, recordOpeningBalance, transferStock } from "../services/ledger.js";

interface Owner {
  email: string;
  name: string;
}

interface Step {
  op: "receive" | "issue" | "adjust" | "transfer";
  sku: string;
  location: string; // location code
  to?: string; // destination location code (transfers only)
  quantity?: number;
  quantityDelta?: number; // adjustments only
  reference?: string;
  reason: string;
}

interface DemoSpec {
  name: string;
  owner: Owner;
  categories: string[];
  locations: Array<{ name: string; code: string }>;
  products: Array<{ sku: string; name: string; unit: string; threshold: number; category: string; opening: { location: string; quantity: number } }>;
  steps: Step[];
}

const DEMOS: DemoSpec[] = [
  {
    name: "Uselu Market Supplies (fictional demo)",
    owner: { email: "demo.owner@example.com", name: "Demo Owner" },
    categories: ["Office & stationery", "Cleaning & hygiene", "Foodstuffs"],
    locations: [
      { name: "Ring Road warehouse", code: "RRW" },
      { name: "Sapele Road shop", code: "SAP" },
    ],
    products: [
      { sku: "PAP-A4-80", name: "A4 copier paper (500 sheets)", unit: "ream", threshold: 20, category: "Office & stationery", opening: { location: "RRW", quantity: 60 } },
      { sku: "PEN-BLK-12", name: "Black ballpoint pens (box of 12)", unit: "box", threshold: 10, category: "Office & stationery", opening: { location: "RRW", quantity: 24 } },
      { sku: "STP-STD-01", name: "Stapler, standard", unit: "each", threshold: 5, category: "Office & stationery", opening: { location: "SAP", quantity: 4 } },
      { sku: "CLN-SPR-750", name: "Pine disinfectant floor cleaner 750 ml", unit: "bottle", threshold: 12, category: "Cleaning & hygiene", opening: { location: "RRW", quantity: 30 } },
      { sku: "GLV-NIT-M", name: "Disposable gloves, medium (box of 100)", unit: "box", threshold: 8, category: "Cleaning & hygiene", opening: { location: "RRW", quantity: 6 } },
      { sku: "RICE-LG-50", name: "Rice, long grain (50 kg bag)", unit: "bag", threshold: 5, category: "Foodstuffs", opening: { location: "RRW", quantity: 18 } },
      { sku: "PALM-OIL-5", name: "Palm oil (5 litres)", unit: "jerrycan", threshold: 6, category: "Foodstuffs", opening: { location: "RRW", quantity: 14 } },
      { sku: "GARRI-W-1", name: "Garri, white (1 kg)", unit: "pack", threshold: 20, category: "Foodstuffs", opening: { location: "SAP", quantity: 45 } },
    ],
    steps: [
      { op: "receive", sku: "PEN-BLK-12", location: "RRW", quantity: 12, reference: "PO-1001", reason: "Supplier delivery" },
      { op: "issue", sku: "PAP-A4-80", location: "RRW", quantity: 15, reference: "REQ-2001", reason: "Reception printer top-up" },
      { op: "transfer", sku: "CLN-SPR-750", location: "RRW", to: "SAP", quantity: 10, reference: "TRF-3001", reason: "Restock Sapele Road shop" },
      { op: "issue", sku: "GARRI-W-1", location: "SAP", quantity: 12, reference: "SALE-4001", reason: "Counter sales" },
      { op: "adjust", sku: "GLV-NIT-M", location: "RRW", quantityDelta: -1, reference: "COUNT-JUN", reason: "Damaged box found during count" },
    ],
  },
  {
    name: "Ugbowo Kitchen & Catering Supplies (fictional demo)",
    owner: { email: "ehis.okunbor@example.com", name: "Ehis Okunbor" },
    categories: ["Dry goods", "Packaging & disposables"],
    locations: [
      { name: "Kitchen store", code: "KIT" },
      { name: "Catering van", code: "VAN" },
    ],
    products: [
      { sku: "RICE-LG-50", name: "Rice, long grain (50 kg bag)", unit: "bag", threshold: 4, category: "Dry goods", opening: { location: "KIT", quantity: 10 } },
      { sku: "GNUT-OIL-4", name: "Groundnut oil (4 litres)", unit: "jerrycan", threshold: 6, category: "Dry goods", opening: { location: "KIT", quantity: 12 } },
      { sku: "CRAY-G-250", name: "Crayfish, ground (250 g)", unit: "pack", threshold: 10, category: "Dry goods", opening: { location: "KIT", quantity: 22 } },
      { sku: "SEAS-CUBE-100", name: "Seasoning cubes (box of 100)", unit: "box", threshold: 3, category: "Dry goods", opening: { location: "KIT", quantity: 5 } },
      { sku: "FOIL-ROLL", name: "Aluminium foil paper (roll)", unit: "roll", threshold: 8, category: "Packaging & disposables", opening: { location: "KIT", quantity: 20 } },
      { sku: "TAKE-MED-50", name: "Takeaway containers, medium (pack of 50)", unit: "pack", threshold: 6, category: "Packaging & disposables", opening: { location: "KIT", quantity: 9 } },
      { sku: "SPOON-100", name: "Disposable spoons (pack of 100)", unit: "pack", threshold: 5, category: "Packaging & disposables", opening: { location: "KIT", quantity: 7 } },
    ],
    steps: [
      { op: "transfer", sku: "FOIL-ROLL", location: "KIT", to: "VAN", quantity: 5, reference: "VAN-0101", reason: "Loaded for a wedding order" },
      { op: "receive", sku: "CRAY-G-250", location: "KIT", quantity: 8, reference: "PO-2201", reason: "Market supplier delivery" },
      { op: "issue", sku: "TAKE-MED-50", location: "KIT", quantity: 3, reference: "ORD-3301", reason: "Lunch orders" },
      { op: "adjust", sku: "CRAY-G-250", location: "KIT", quantityDelta: -2, reference: "COUNT-JUL", reason: "Pack damaged by moisture" },
      { op: "issue", sku: "RICE-LG-50", location: "KIT", quantity: 2, reference: "ORD-3302", reason: "Party order" },
    ],
  },
  {
    name: "Eghosa Phone & Accessories Hub (fictional demo)",
    owner: { email: "aisosa.omoregie@example.com", name: "Aisosa Omoregie" },
    categories: ["Phone accessories", "Power & charging"],
    locations: [
      { name: "Shop counter", code: "SHP" },
      { name: "Back store", code: "BCK" },
    ],
    products: [
      { sku: "CHG-USBC-1", name: "Phone charger, fast charge, USB-C (1 piece)", unit: "each", threshold: 15, category: "Power & charging", opening: { location: "BCK", quantity: 40 } },
      { sku: "CBL-C-1", name: "Charging cable, Type-C (1 metre)", unit: "each", threshold: 25, category: "Power & charging", opening: { location: "SHP", quantity: 60 } },
      { sku: "PWR-10K", name: "Power bank, 10000 mAh", unit: "each", threshold: 5, category: "Power & charging", opening: { location: "BCK", quantity: 9 } },
      { sku: "SCR-GLS-10", name: "Screen protector, tempered glass (pack of 10)", unit: "pack", threshold: 8, category: "Phone accessories", opening: { location: "SHP", quantity: 12 } },
      { sku: "CASE-SIL", name: "Phone case, silicone (assorted)", unit: "each", threshold: 20, category: "Phone accessories", opening: { location: "SHP", quantity: 35 } },
      { sku: "EAR-WRD-10", name: "Earphones, wired (pack of 10)", unit: "pack", threshold: 4, category: "Phone accessories", opening: { location: "SHP", quantity: 3 } },
      { sku: "MEM-64", name: "Memory card, 64 GB", unit: "each", threshold: 6, category: "Phone accessories", opening: { location: "BCK", quantity: 11 } },
    ],
    steps: [
      { op: "transfer", sku: "CHG-USBC-1", location: "BCK", to: "SHP", quantity: 10, reference: "TRF-0401", reason: "Restock shop counter" },
      { op: "receive", sku: "PWR-10K", location: "BCK", quantity: 6, reference: "PO-0501", reason: "Supplier delivery from Lagos" },
      { op: "issue", sku: "CASE-SIL", location: "SHP", quantity: 4, reference: "SALE-0601", reason: "Counter sales" },
      { op: "adjust", sku: "EAR-WRD-10", location: "SHP", quantityDelta: -1, reference: "COUNT-JUL", reason: "Packet opened and missing items found" },
      { op: "issue", sku: "CBL-C-1", location: "SHP", quantity: 6, reference: "SALE-0602", reason: "Counter sales" },
    ],
  },
];

// Finds the owner account, or creates it with a generated password (shown once, never stored in plain text).
async function ensureOwner(owner: Owner, printed: string[]): Promise<string> {
  const existing = await prisma.user.findUnique({ where: { email: owner.email } });
  if (existing) return existing.id;
  const password = process.env.DEMO_PASSWORD ?? randomBytes(9).toString("base64url");
  const created = await prisma.user.create({
    data: { email: owner.email, name: owner.name, passwordHash: await hashPassword(password) },
  });
  printed.push(`  ${owner.email}  password: ${password}`);
  return created.id;
}

// Builds one organization inside a single transaction. Any failure rolls back everything for that organization.
async function createDemoOrganization(spec: DemoSpec, ownerId: string): Promise<void> {
  await prisma.$transaction(
    async (tx: Tx) => {
      const org = await tx.organization.create({ data: { name: spec.name } });
      await tx.membership.create({ data: { organizationId: org.id, userId: ownerId, role: "OWNER" } });
      const ctx = { organizationId: org.id, actorId: ownerId, tx };

      const categoryIds = new Map<string, string>();
      for (const name of spec.categories) {
        const cat = await tx.category.create({ data: { organizationId: org.id, name } });
        categoryIds.set(name, cat.id);
      }

      const locationIds = new Map<string, string>();
      for (const loc of spec.locations) {
        const row = await tx.location.create({ data: { organizationId: org.id, name: loc.name, code: loc.code } });
        locationIds.set(loc.code, row.id);
      }

      const productIds = new Map<string, string>();
      for (const p of spec.products) {
        const row = await tx.product.create({
          data: {
            organizationId: org.id,
            sku: p.sku,
            name: p.name,
            unitOfMeasure: p.unit,
            reorderThreshold: p.threshold,
            categoryId: categoryIds.get(p.category),
          },
        });
        productIds.set(p.sku, row.id);
      }

      const locationId = (code: string): string => {
        const id = locationIds.get(code);
        if (!id) throw new Error(`Unknown location ${code} in ${spec.name}`);
        return id;
      };
      const productId = (sku: string): string => {
        const id = productIds.get(sku);
        if (!id) throw new Error(`Unknown product ${sku} in ${spec.name}`);
        return id;
      };

      // Opening balances first, then the sample movements, so every balance is backed by the ledger.
      for (const p of spec.products) {
        await recordOpeningBalance(ctx, {
          productId: productId(p.sku),
          locationId: locationId(p.opening.location),
          quantity: p.opening.quantity,
          reason: "Stock count at go-live",
        });
      }

      for (const s of spec.steps) {
        if (s.op === "receive") {
          await receiveStock(ctx, { productId: productId(s.sku), locationId: locationId(s.location), quantity: s.quantity ?? 0, reference: s.reference, reason: s.reason });
        } else if (s.op === "issue") {
          await issueStock(ctx, { productId: productId(s.sku), locationId: locationId(s.location), quantity: s.quantity ?? 0, reference: s.reference, reason: s.reason });
        } else if (s.op === "adjust") {
          await adjustStock(ctx, { productId: productId(s.sku), locationId: locationId(s.location), quantityDelta: s.quantityDelta ?? 0, reason: s.reason, reference: s.reference });
        } else {
          await transferStock(ctx, {
            productId: productId(s.sku),
            fromLocationId: locationId(s.location),
            toLocationId: locationId(s.to ?? s.location),
            quantity: s.quantity ?? 0,
            reference: s.reference,
            reason: s.reason,
          });
        }
      }
    },
    { maxWait: 10_000, timeout: 120_000 },
  );
  console.log(`  Created: ${spec.name}`);
}

async function main(): Promise<void> {
  if (getConfig().NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") {
    throw new Error("Refusing to seed demo data in production. Set ALLOW_DEMO_SEED=true only if you truly intend this.");
  }

  const printed: string[] = [];
  let created = 0;
  for (const spec of DEMOS) {
    const existing = await prisma.organization.findFirst({ where: { name: spec.name } });
    if (existing) {
      console.log(`  Already exists, skipped: ${spec.name}`);
      continue;
    }
    const ownerId = await ensureOwner(spec.owner, printed);
    await createDemoOrganization(spec, ownerId);
    created += 1;
  }

  console.log(created === 0 ? "No new demo data: every demo organization already exists." : "Demo data created.");
  if (printed.length > 0) {
    console.log("New owner accounts (passwords shown once, not stored anywhere):");
    for (const line of printed) console.log(line);
  }
}

main()
  .catch((err: unknown) => {
    console.error("Seeding failed:", err instanceof Error ? err.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

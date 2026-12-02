// Adds three different staff members across the demo organizations, and records a few stock movements by each
// of them, so the movement history shows who did what. Run after pnpm db:seed.
// Safe to run more than once: a person who is already a member is skipped, and their movements are not repeated.
import { randomBytes } from "node:crypto";
import { recordAudit } from "../audit.js";
import { hashPassword } from "../auth/password.js";
import { prisma, type Tx } from "../db.js";
import { getConfig } from "../config.js";
import { adjustStock, issueStock, receiveStock, transferStock } from "../services/ledger.js";

type Role = "ADMIN" | "INVENTORY_MANAGER" | "STAFF";

interface Activity {
  op: "receive" | "issue" | "adjust" | "transfer";
  sku: string;
  location: string;
  to?: string;
  quantity?: number;
  quantityDelta?: number;
  reference: string;
  reason: string;
}

interface StaffSpec {
  orgName: string;
  person: { email: string; name: string };
  role: Role;
  activities: Activity[];
}

const STAFF: StaffSpec[] = [
  {
    // Inventory manager: can receive, issue, adjust and transfer.
    orgName: "Uselu Market Supplies (fictional demo)",
    person: { email: "osagie.idahosa@example.com", name: "Osagie Idahosa" },
    role: "INVENTORY_MANAGER",
    activities: [
      { op: "receive", sku: "PAP-A4-80", location: "RRW", quantity: 10, reference: "PO-1002", reason: "Stationery restock from Oba Market supplier" },
      { op: "transfer", sku: "RICE-LG-50", location: "RRW", to: "SAP", quantity: 4, reference: "TRF-3002", reason: "Restock Sapele Road shop for the weekend" },
    ],
  },
  {
    // Staff member: can receive and issue stock, but cannot adjust it.
    orgName: "Ugbowo Kitchen & Catering Supplies (fictional demo)",
    person: { email: "esther.ogbeide@example.com", name: "Esther Ogbeide" },
    role: "STAFF",
    activities: [
      { op: "receive", sku: "GNUT-OIL-4", location: "KIT", quantity: 6, reference: "PO-2202", reason: "Delivery from Ugbowo market" },
      { op: "issue", sku: "RICE-LG-50", location: "KIT", quantity: 1, reference: "ORD-3303", reason: "Small family event" },
    ],
  },
  {
    // Admin: can do everything except change owners.
    orgName: "Eghosa Phone & Accessories Hub (fictional demo)",
    person: { email: "kelvin.iyamu@example.com", name: "Kelvin Iyamu" },
    role: "ADMIN",
    activities: [
      { op: "transfer", sku: "CASE-SIL", location: "SHP", to: "BCK", quantity: 5, reference: "TRF-0402", reason: "Move cases to the back store for stock count" },
      { op: "adjust", sku: "MEM-64", location: "BCK", quantityDelta: -1, reference: "COUNT-JUL", reason: "Card found with a damaged package" },
    ],
  },
  // Team members who complete each organization's set of roles (owner, admin, inventory manager, staff).
  {
    orgName: "Uselu Market Supplies (fictional demo)",
    person: { email: "grace.eweka@example.com", name: "Grace Eweka" },
    role: "ADMIN",
    activities: [],
  },
  {
    orgName: "Uselu Market Supplies (fictional demo)",
    person: { email: "musa.abdullahi@example.com", name: "Musa Abdullahi" },
    role: "STAFF",
    activities: [],
  },
  {
    orgName: "Ugbowo Kitchen & Catering Supplies (fictional demo)",
    person: { email: "peace.ehiagwina@example.com", name: "Peace Ehiagwina" },
    role: "ADMIN",
    activities: [],
  },
  {
    orgName: "Ugbowo Kitchen & Catering Supplies (fictional demo)",
    person: { email: "tunde.balogun@example.com", name: "Tunde Balogun" },
    role: "INVENTORY_MANAGER",
    activities: [],
  },
  {
    orgName: "Eghosa Phone & Accessories Hub (fictional demo)",
    person: { email: "ngozi.eze@example.com", name: "Ngozi Eze" },
    role: "INVENTORY_MANAGER",
    activities: [],
  },
  {
    orgName: "Eghosa Phone & Accessories Hub (fictional demo)",
    person: { email: "samuel.adeyemi@example.com", name: "Samuel Adeyemi" },
    role: "STAFF",
    activities: [],
  },
];

// Finds the person's account, or creates it with a generated password (printed once, never stored in plain text).
async function ensurePerson(person: { email: string; name: string }, printed: string[]): Promise<string> {
  const existing = await prisma.user.findUnique({ where: { email: person.email } });
  if (existing) return existing.id;
  const password = process.env.DEMO_PASSWORD ?? randomBytes(9).toString("base64url");
  const created = await prisma.user.create({
    data: { email: person.email, name: person.name, passwordHash: await hashPassword(password) },
  });
  printed.push(`  ${person.email}  password: ${password}`);
  return created.id;
}

async function addStaff(spec: StaffSpec, printed: string[]): Promise<void> {
  const org = await prisma.organization.findFirst({ where: { name: spec.orgName } });
  if (!org) {
    console.log(`  Organization not found, skipped: ${spec.orgName}. Run pnpm db:seed first.`);
    return;
  }
  const alreadyMember = await prisma.membership.findFirst({
    where: { organizationId: org.id, user: { email: spec.person.email } },
  });
  if (alreadyMember) {
    console.log(`  Already a member, skipped: ${spec.person.name} in ${spec.orgName}`);
    return;
  }

  const userId = await ensurePerson(spec.person, printed);
  const products = await prisma.product.findMany({ where: { organizationId: org.id } });
  const locations = await prisma.location.findMany({ where: { organizationId: org.id } });
  const productId = (sku: string): string => {
    const id = products.find((p) => p.sku === sku)?.id;
    if (!id) throw new Error(`Unknown product ${sku} in ${spec.orgName}`);
    return id;
  };
  const locationId = (code: string): string => {
    const id = locations.find((l) => l.code === code)?.id;
    if (!id) throw new Error(`Unknown location ${code} in ${spec.orgName}`);
    return id;
  };

  // The membership, its audit entry and the person's movements succeed or fail together.
  await prisma.$transaction(
    async (tx: Tx) => {
      await tx.membership.create({ data: { organizationId: org.id, userId, role: spec.role } });
      await recordAudit(
        {
          organizationId: org.id,
          actorId: userId,
          action: "member.added",
          targetType: "user",
          targetId: userId,
          summary: `${spec.person.name} joined as ${spec.role}.`,
        },
        tx,
      );
      const ctx = { organizationId: org.id, actorId: userId, tx };
      for (const a of spec.activities) {
        if (a.op === "receive") {
          await receiveStock(ctx, { productId: productId(a.sku), locationId: locationId(a.location), quantity: a.quantity ?? 0, reference: a.reference, reason: a.reason });
        } else if (a.op === "issue") {
          await issueStock(ctx, { productId: productId(a.sku), locationId: locationId(a.location), quantity: a.quantity ?? 0, reference: a.reference, reason: a.reason });
        } else if (a.op === "adjust") {
          await adjustStock(ctx, { productId: productId(a.sku), locationId: locationId(a.location), quantityDelta: a.quantityDelta ?? 0, reason: a.reason, reference: a.reference });
        } else {
          await transferStock(ctx, {
            productId: productId(a.sku),
            fromLocationId: locationId(a.location),
            toLocationId: locationId(a.to ?? a.location),
            quantity: a.quantity ?? 0,
            reference: a.reference,
            reason: a.reason,
          });
        }
      }
    },
    { maxWait: 10_000, timeout: 120_000 },
  );
  console.log(`  Added ${spec.person.name} (${spec.role}) to ${spec.orgName} with ${spec.activities.length} movements.`);
}

async function main(): Promise<void> {
  if (getConfig().NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") {
    throw new Error("Refusing to add demo staff in production. Set ALLOW_DEMO_SEED=true only if you truly intend this.");
  }
  const printed: string[] = [];
  for (const spec of STAFF) await addStaff(spec, printed);
  if (printed.length > 0) {
    console.log("New staff accounts (passwords shown once, not stored anywhere):");
    for (const line of printed) console.log(line);
  }
}

main()
  .catch((err: unknown) => {
    console.error("Adding demo staff failed:", err instanceof Error ? err.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

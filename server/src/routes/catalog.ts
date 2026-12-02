import { Router } from "express";
import { z } from "zod";
import { requirePermission } from "../auth/middleware.js";
import { prisma } from "../db.js";
import { recordAudit } from "../audit.js";
import { errors } from "../http/errors.js";
import { orgIdOf } from "../auth/middleware.js";
import { onHandByProduct } from "../services/stock-queries.js";

// Note: no defaults or transforms on fields that PATCH may omit. A transform or default would
// otherwise run for absent fields and silently overwrite stored values.
const optionalText = (max: number) => z.string().trim().max(max).optional();

// Empty text from forms means "no value".
const blankToNull = (v: string | undefined | null): string | null | undefined =>
  v === undefined ? undefined : v === null || v.trim() === "" ? null : v.trim();

const idSchema = z.uuid("Invalid identifier.");

const categoryBody = z.object({
  name: z.string().trim().min(1, "Enter a category name.").max(80),
});

const productBody = z.object({
  sku: z
    .string()
    .trim()
    .min(1, "Enter a SKU.")
    .max(64)
    .regex(/^[A-Za-z0-9._-]+$/, "SKU may contain letters, numbers, dots, dashes and underscores only.")
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, "Enter a product name.").max(150),
  description: optionalText(1000),
  unitOfMeasure: z.string().trim().min(1, "Enter a unit of measure.").max(20),
  barcode: optionalText(64),
  reorderThreshold: z.coerce
    .number()
    .int("Reorder threshold must be a whole number.")
    .min(0, "Reorder threshold cannot be negative.")
    .max(1_000_000),
  categoryId: z.union([idSchema, z.literal(""), z.null()]).optional(),
});

// Normalizes an incoming product body. Absent fields stay absent so PATCH leaves them unchanged.
function normalizeProduct<T extends Partial<z.infer<typeof productBody>>>(input: T): T {
  return {
    ...input,
    ...(input.description !== undefined ? { description: blankToNull(input.description) } : {}),
    ...(input.barcode !== undefined ? { barcode: blankToNull(input.barcode) } : {}),
    ...(input.categoryId !== undefined ? { categoryId: input.categoryId === "" ? null : input.categoryId } : {}),
  } as T;
}

const productUpdateBody = productBody.partial().extend({
  status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
});

const locationBody = z.object({
  name: z.string().trim().min(2, "Enter a location name.").max(100),
  code: z
    .string()
    .trim()
    .min(1, "Enter a short code.")
    .max(20)
    .regex(/^[A-Za-z0-9-]+$/, "Code may contain letters, numbers and dashes only.")
    .transform((v) => v.toUpperCase()),
});

const locationUpdateBody = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  active: z.boolean().optional(),
});

const productListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["ACTIVE", "ARCHIVED", "ALL"]).default("ACTIVE"),
  categoryId: idSchema.optional(),
  lowStock: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

function productView(
  p: {
    id: string;
    sku: string;
    name: string;
    description: string | null;
    unitOfMeasure: string;
    barcode: string | null;
    reorderThreshold: number;
    status: string;
    categoryId: string | null;
    category?: { name: string } | null;
    createdAt: Date;
    updatedAt: Date;
  },
  onHand: number,
) {
  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    description: p.description,
    unitOfMeasure: p.unitOfMeasure,
    barcode: p.barcode,
    reorderThreshold: p.reorderThreshold,
    status: p.status,
    categoryId: p.categoryId,
    categoryName: p.category?.name ?? null,
    onHand,
    isLowStock: p.reorderThreshold > 0 && onHand < p.reorderThreshold,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export const catalogRouter = Router();

// ---- Categories -------------------------------------------------------------

catalogRouter.get("/categories", requirePermission("catalog:read"), async (req, res) => {
  const categories = await prisma.category.findMany({
    where: { organizationId: orgIdOf(req) },
    orderBy: { name: "asc" },
    include: { _count: { select: { products: true } } },
  });
  res.json({
    categories: categories.map((c) => ({ id: c.id, name: c.name, productCount: c._count.products })),
  });
});

catalogRouter.post("/categories", requirePermission("catalog:write"), async (req, res) => {
  const input = categoryBody.parse(req.body);
  const orgId = orgIdOf(req);
  const category = await prisma.$transaction(async (tx) => {
    const created = await tx.category.create({ data: { organizationId: orgId, name: input.name } });
    await recordAudit(
      { organizationId: orgId, actorId: req.user!.id, action: "category.created", targetType: "category", targetId: created.id, summary: `Category "${created.name}" created.` },
      tx,
    );
    return created;
  });
  res.status(201).json({ category: { id: category.id, name: category.name, productCount: 0 } });
});

catalogRouter.patch("/categories/:categoryId", requirePermission("catalog:write"), async (req, res) => {
  const categoryId = idSchema.parse(req.params.categoryId);
  const input = categoryBody.parse(req.body);
  const orgId = orgIdOf(req);
  const existing = await prisma.category.findFirst({ where: { id: categoryId, organizationId: orgId } });
  if (!existing) throw errors.notFound("Category");
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.category.update({ where: { id: categoryId }, data: { name: input.name } });
    await recordAudit(
      { organizationId: orgId, actorId: req.user!.id, action: "category.updated", targetType: "category", targetId: row.id, summary: `Category renamed to "${row.name}".` },
      tx,
    );
    return row;
  });
  res.json({ category: { id: updated.id, name: updated.name } });
});

catalogRouter.delete("/categories/:categoryId", requirePermission("catalog:write"), async (req, res) => {
  const categoryId = idSchema.parse(req.params.categoryId);
  const orgId = orgIdOf(req);
  const category = await prisma.category.findFirst({
    where: { id: categoryId, organizationId: orgId },
    include: { _count: { select: { products: true } } },
  });
  if (!category) throw errors.notFound("Category");
  if (category._count.products > 0) {
    throw errors.conflict("This category still has products. Move those products to another category first.");
  }
  await prisma.$transaction(async (tx) => {
    await tx.category.delete({ where: { id: categoryId } });
    await recordAudit(
      { organizationId: orgId, actorId: req.user!.id, action: "category.deleted", targetType: "category", targetId: categoryId, summary: `Category "${category.name}" deleted.` },
      tx,
    );
  });
  res.status(204).end();
});

// ---- Products ---------------------------------------------------------------

catalogRouter.get("/products", requirePermission("catalog:read"), async (req, res) => {
  const q = productListQuery.parse(req.query);
  const orgId = orgIdOf(req);

  const where = {
    organizationId: orgId,
    ...(q.status === "ALL" ? {} : { status: q.status }),
    ...(q.categoryId ? { categoryId: q.categoryId } : {}),
    ...(q.q
      ? {
          OR: [
            { name: { contains: q.q, mode: "insensitive" as const } },
            { sku: { contains: q.q.toUpperCase() } },
            { barcode: q.q },
          ],
        }
      : {}),
  };

  const include = { category: { select: { name: true } } } as const;
  const pagination = (total: number) => ({ page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) });

  // Low-stock depends on the computed on-hand total, so that filter is applied after loading.
  if (q.lowStock) {
    const all = await prisma.product.findMany({ where, include, orderBy: [{ name: "asc" }, { id: "asc" }] });
    const onHand = await onHandByProduct(orgId, all.map((p) => p.id));
    const lowRows = all.map((p) => productView(p, onHand.get(p.id) ?? 0)).filter((r) => r.isLowStock);
    const start = (q.page - 1) * q.pageSize;
    res.json({ products: lowRows.slice(start, start + q.pageSize), pagination: pagination(lowRows.length) });
    return;
  }

  // Everything else is paged in the database, so only one page of rows and balances is read.
  const [page, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    prisma.product.count({ where }),
  ]);
  const onHand = await onHandByProduct(orgId, page.map((p) => p.id));
  res.json({
    products: page.map((p) => productView(p, onHand.get(p.id) ?? 0)),
    pagination: pagination(total),
  });
});

catalogRouter.post("/products", requirePermission("catalog:write"), async (req, res) => {
  const input = normalizeProduct(productBody.parse(req.body));
  const orgId = orgIdOf(req);
  if (input.categoryId) {
    const cat = await prisma.category.findFirst({ where: { id: input.categoryId, organizationId: orgId } });
    if (!cat) throw errors.badRequest("Choose a category from this organization.");
  }
  const product = await prisma.$transaction(async (tx) => {
    const created = await tx.product.create({
      data: {
        organizationId: orgId,
        sku: input.sku,
        name: input.name,
        description: input.description ?? null,
        unitOfMeasure: input.unitOfMeasure,
        barcode: input.barcode ?? null,
        reorderThreshold: input.reorderThreshold,
        categoryId: input.categoryId ?? null,
      },
      include: { category: { select: { name: true } } },
    });
    await recordAudit(
      { organizationId: orgId, actorId: req.user!.id, action: "product.created", targetType: "product", targetId: created.id, summary: `Product ${created.sku} "${created.name}" created.` },
      tx,
    );
    return created;
  }).catch((err: unknown) => {
    if ((err as { code?: string }).code === "P2002") {
      throw errors.conflict("A product with this SKU or barcode already exists in your organization.");
    }
    throw err;
  });
  res.status(201).json({ product: productView(product, 0) });
});

catalogRouter.get("/products/:productId", requirePermission("catalog:read"), async (req, res) => {
  const productId = idSchema.parse(req.params.productId);
  const orgId = orgIdOf(req);
  const product = await prisma.product.findFirst({
    where: { id: productId, organizationId: orgId },
    include: {
      category: { select: { name: true } },
      stockLevels: { include: { location: { select: { id: true, name: true, code: true } } }, orderBy: { location: { name: "asc" } } },
      movements: {
        take: 25,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: { location: { select: { name: true, code: true } }, recordedBy: { select: { name: true } } },
      },
    },
  });
  if (!product) throw errors.notFound("Product");
  const onHand = product.stockLevels.reduce((sum, l) => sum + l.quantity, 0);
  res.json({
    product: productView(product, onHand),
    locations: product.stockLevels.map((l) => ({
      locationId: l.location.id,
      locationName: l.location.name,
      locationCode: l.location.code,
      quantity: l.quantity,
    })),
    recentMovements: product.movements.map((m) => ({
      id: m.id,
      type: m.type,
      quantityDelta: m.quantityDelta,
      balanceAfter: m.balanceAfter,
      reason: m.reason,
      reference: m.reference,
      createdAt: m.createdAt,
      locationName: m.location.name,
      locationCode: m.location.code,
      recordedByName: m.recordedBy.name,
      reversesMovementId: m.reversesMovementId,
    })),
  });
});

catalogRouter.patch("/products/:productId", requirePermission("catalog:write"), async (req, res) => {
  const productId = idSchema.parse(req.params.productId);
  const input = normalizeProduct(productUpdateBody.parse(req.body));
  const orgId = orgIdOf(req);
  const existing = await prisma.product.findFirst({ where: { id: productId, organizationId: orgId } });
  if (!existing) throw errors.notFound("Product");
  if (input.categoryId) {
    const cat = await prisma.category.findFirst({ where: { id: input.categoryId, organizationId: orgId } });
    if (!cat) throw errors.badRequest("Choose a category from this organization.");
  }
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.product.update({
      where: { id: productId },
      data: input,
      include: { category: { select: { name: true } } },
    });
    const statusChanged = input.status !== undefined && input.status !== existing.status;
    await recordAudit(
      {
        organizationId: orgId,
        actorId: req.user!.id,
        action: statusChanged ? `product.${row.status === "ARCHIVED" ? "archived" : "restored"}` : "product.updated",
        targetType: "product",
        targetId: row.id,
        summary: statusChanged
          ? `Product ${row.sku} ${row.status === "ARCHIVED" ? "archived" : "restored"}.`
          : `Product ${row.sku} updated.`,
      },
      tx,
    );
    return row;
  }).catch((err: unknown) => {
    if ((err as { code?: string }).code === "P2002") {
      throw errors.conflict("A product with this SKU or barcode already exists in your organization.");
    }
    throw err;
  });
  const onHand = (await onHandByProduct(orgId, [updated.id])).get(updated.id) ?? 0;
  res.json({ product: productView(updated, onHand) });
});

// ---- Locations --------------------------------------------------------------

catalogRouter.get("/locations", requirePermission("catalog:read"), async (req, res) => {
  const locations = await prisma.location.findMany({
    where: { organizationId: orgIdOf(req) },
    orderBy: { name: "asc" },
  });
  res.json({
    locations: locations.map((l) => ({ id: l.id, name: l.name, code: l.code, active: l.active })),
  });
});

catalogRouter.post("/locations", requirePermission("catalog:write"), async (req, res) => {
  const input = locationBody.parse(req.body);
  const orgId = orgIdOf(req);
  const location = await prisma.$transaction(async (tx) => {
    const created = await tx.location.create({ data: { organizationId: orgId, ...input } });
    await recordAudit(
      { organizationId: orgId, actorId: req.user!.id, action: "location.created", targetType: "location", targetId: created.id, summary: `Location ${created.code} "${created.name}" created.` },
      tx,
    );
    return created;
  }).catch((err: unknown) => {
    if ((err as { code?: string }).code === "P2002") {
      throw errors.conflict("A location with this code already exists.");
    }
    throw err;
  });
  res.status(201).json({ location: { id: location.id, name: location.name, code: location.code, active: location.active } });
});

catalogRouter.patch("/locations/:locationId", requirePermission("catalog:write"), async (req, res) => {
  const locationId = idSchema.parse(req.params.locationId);
  const input = locationUpdateBody.parse(req.body);
  const orgId = orgIdOf(req);
  const existing = await prisma.location.findFirst({ where: { id: locationId, organizationId: orgId } });
  if (!existing) throw errors.notFound("Location");

  if (input.active === false && existing.active) {
    const stock = await prisma.stockLevel.aggregate({
      where: { organizationId: orgId, locationId },
      _sum: { quantity: true },
    });
    if ((stock._sum.quantity ?? 0) > 0) {
      throw errors.conflict("Move or issue all stock from this location before deactivating it.");
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.location.update({ where: { id: locationId }, data: input });
    await recordAudit(
      {
        organizationId: orgId,
        actorId: req.user!.id,
        action: "location.updated",
        targetType: "location",
        targetId: row.id,
        summary: `Location ${row.code} updated${input.active === undefined ? "" : row.active ? " (active)" : " (inactive)"}.`,
      },
      tx,
    );
    return row;
  });
  res.json({ location: { id: updated.id, name: updated.name, code: updated.code, active: updated.active } });
});

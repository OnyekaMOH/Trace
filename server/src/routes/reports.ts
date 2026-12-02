import { Router } from "express";
import { orgIdOf, requirePermission } from "../auth/middleware.js";
import { prisma } from "../db.js";
import { onHandByProduct } from "../services/stock-queries.js";
import { movementFilterSchema, movementInclude, movementWhere, movementView } from "../services/movements.js";

// Spreadsheet-safe CSV: quote every field, double embedded quotes, and neutralise formula
// injection by prefixing cells that start with = + - @ with an apostrophe.
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\r\n") + "\r\n";
}

function sendCsv(res: import("express").Response, filename: string, body: string): void {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send("﻿" + body); // BOM so Excel opens UTF-8 correctly
}

async function stockRows(orgId: string) {
  const products = await prisma.product.findMany({
    where: { organizationId: orgId, status: "ACTIVE" },
    include: { category: { select: { name: true } } },
    orderBy: { name: "asc" },
  });
  const onHand = await onHandByProduct(orgId, products.map((p) => p.id));
  return products.map((p) => {
    const qty = onHand.get(p.id) ?? 0;
    return {
      id: p.id,
      sku: p.sku,
      name: p.name,
      category: p.category?.name ?? "",
      unitOfMeasure: p.unitOfMeasure,
      onHand: qty,
      reorderThreshold: p.reorderThreshold,
      isLowStock: p.reorderThreshold > 0 && qty < p.reorderThreshold,
    };
  });
}

export const reportsRouter = Router();

reportsRouter.get("/stock-levels", requirePermission("report:read"), async (req, res) => {
  const rows = await stockRows(orgIdOf(req));
  res.json({ rows });
});

reportsRouter.get("/low-stock", requirePermission("report:read"), async (req, res) => {
  const rows = (await stockRows(orgIdOf(req))).filter((r) => r.isLowStock);
  rows.sort((a, b) => a.onHand - a.reorderThreshold - (b.onHand - b.reorderThreshold));
  res.json({ rows });
});

reportsRouter.get("/stock-levels.csv", requirePermission("report:read"), async (req, res) => {
  const rows = await stockRows(orgIdOf(req));
  const body = toCsv(
    ["SKU", "Product", "Category", "Unit", "On hand", "Reorder threshold", "Low stock"],
    rows.map((r) => [r.sku, r.name, r.category, r.unitOfMeasure, r.onHand, r.reorderThreshold, r.isLowStock ? "Yes" : "No"]),
  );
  sendCsv(res, "tracestock-stock-levels.csv", body);
});

reportsRouter.get("/movements.csv", requirePermission("movement:export"), async (req, res) => {
  const filters = movementFilterSchema.parse(req.query);
  const rows = await prisma.stockMovement.findMany({
    where: movementWhere(orgIdOf(req), filters),
    include: movementInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 50_000,
  });
  const body = toCsv(
    ["Date (UTC)", "Type", "SKU", "Product", "Location", "Quantity change", "Balance after", "Reason", "Reference", "Recorded by", "Correction of movement ID"],
    rows.map(movementView).map((m) => [
      m.createdAt.toISOString(),
      m.type,
      m.productSku,
      m.productName,
      `${m.locationCode} ${m.locationName}`,
      m.quantityDelta,
      m.balanceAfter,
      m.reason ?? "",
      m.reference ?? "",
      m.recordedByName,
      m.reversesMovementId ?? "",
    ]),
  );
  sendCsv(res, "tracestock-movements.csv", body);
});

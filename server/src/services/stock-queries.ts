import { prisma } from "../db.js";

// Total quantity on hand per product across all locations, for the given products only.
export async function onHandByProduct(organizationId: string, productIds: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (productIds.length === 0) return result;
  const rows = await prisma.stockLevel.groupBy({
    by: ["productId"],
    where: { organizationId, productId: { in: productIds } },
    _sum: { quantity: true },
  });
  for (const row of rows) {
    result.set(row.productId, row._sum.quantity ?? 0);
  }
  return result;
}

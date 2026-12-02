import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import type { Movement, Product } from "../lib/types";
import { MOVEMENT_LABELS } from "../lib/types";
import { Alert, Badge, ButtonLink, Card, DataTable, EmptyState, PageHeader, Spinner, Td, fmtDateTime, fmtInt, signed } from "../components/ui";

interface ProductDetailData {
  product: Product;
  locations: Array<{ locationId: string; locationName: string; locationCode: string; quantity: number }>;
  recentMovements: Array<Pick<Movement, "id" | "type" | "quantityDelta" | "balanceAfter" | "reason" | "reference" | "createdAt" | "reversesMovementId"> & { locationName: string; locationCode: string; recordedByName: string }>;
}

export function ProductDetail() {
  const { orgId, allowed } = useOrg();
  const { productId } = useParams();
  const q = useQuery({
    queryKey: orgKey(orgId, "product", productId),
    queryFn: () => api<ProductDetailData>(`/orgs/${orgId}/products/${productId}`),
  });

  if (q.isPending) return <Spinner />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const { product, locations, recentMovements } = q.data;

  return (
    <>
      <div className="mb-2 text-sm">
        <Link to={`/o/${orgId}/products`} className="text-teal-800 underline">Back to products</Link>
      </div>
      <PageHeader
        title={product.name}
        description={`SKU ${product.sku} · ${product.unitOfMeasure}${product.categoryName ? ` · ${product.categoryName}` : ""}`}
        actions={
          <>
            {product.status === "ACTIVE" && allowed("stock:receive_issue") && (
              <>
                <ButtonLink to={`/o/${orgId}/record/receive?product=${product.id}`} variant="primary">Receive</ButtonLink>
                <ButtonLink to={`/o/${orgId}/record/issue?product=${product.id}`}>Issue</ButtonLink>
              </>
            )}
            {allowed("catalog:write") && <ButtonLink to={`/o/${orgId}/products/${product.id}/edit`}>Edit</ButtonLink>}
          </>
        }
      />

      {product.status === "ARCHIVED" && <Alert tone="warning">This product is archived. It cannot receive, issue or move stock until it is restored in Edit.</Alert>}

      <div className="mt-4 grid gap-6 lg:grid-cols-3">
        <Card title="Summary" className="lg:col-span-1">
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between"><dt className="text-slate-600">Total on hand</dt><dd className="font-semibold tabular-nums">{fmtInt(product.onHand)} {product.unitOfMeasure}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-600">Reorder threshold</dt><dd className="tabular-nums">{product.reorderThreshold > 0 ? fmtInt(product.reorderThreshold) : "Not set"}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-600">Status</dt><dd>{product.isLowStock ? <Badge tone="warning">Below threshold</Badge> : <Badge tone="success">OK</Badge>}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-600">Barcode</dt><dd className="font-mono text-xs">{product.barcode ?? "—"}</dd></div>
            {product.description && <div><dt className="text-slate-600">Description</dt><dd className="mt-1 text-slate-800">{product.description}</dd></div>}
          </dl>
        </Card>

        <Card title="Stock by location" className="lg:col-span-2">
          {locations.length === 0 ? (
            <EmptyState title="No stock recorded yet">Record an opening balance for a location to start tracking this product.</EmptyState>
          ) : (
            <DataTable caption="Stock by location" head={["Location", "Quantity"]}>
              {locations.map((l) => (
                <tr key={l.locationId}>
                  <Td>{l.locationName} <span className="text-xs text-slate-500">({l.locationCode})</span></Td>
                  <Td numeric>{fmtInt(l.quantity)}</Td>
                </tr>
              ))}
            </DataTable>
          )}
        </Card>
      </div>

      <section className="mt-6" aria-labelledby="history-heading">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="history-heading" className="text-base font-semibold text-slate-900">Recent movements</h2>
          <Link to={`/o/${orgId}/movements?productId=${product.id}`} className="text-sm text-teal-800 underline">Full history for this product</Link>
        </div>
        {recentMovements.length === 0 ? (
          <EmptyState title="No movements yet" />
        ) : (
          <DataTable caption="Recent movements for this product" head={["When", "Type", "Change", "Balance after", "Location", "Reference / reason", "By"]}>
            {recentMovements.map((m) => (
              <tr key={m.id}>
                <Td className="whitespace-nowrap text-xs">{fmtDateTime(m.createdAt)}</Td>
                <Td>{MOVEMENT_LABELS[m.type]}{m.reversesMovementId && <span className="text-xs text-slate-500"> (corrects an earlier entry)</span>}</Td>
                <Td numeric className={m.quantityDelta < 0 ? "text-red-800" : "text-emerald-800"}>{signed(m.quantityDelta)}</Td>
                <Td numeric>{fmtInt(m.balanceAfter)}</Td>
                <Td>{m.locationName}</Td>
                <Td>{[m.reference, m.reason].filter(Boolean).join(" · ") || "—"}</Td>
                <Td>{m.recordedByName}</Td>
              </tr>
            ))}
          </DataTable>
        )}
      </section>
    </>
  );
}

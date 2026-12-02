import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import { Alert, Badge, DataTable, EmptyState, PageHeader, Spinner, Td, fmtInt } from "../components/ui";

interface Row {
  id: string;
  sku: string;
  name: string;
  category: string;
  unitOfMeasure: string;
  onHand: number;
  reorderThreshold: number;
}

export function LowStock() {
  const { orgId, allowed } = useOrg();
  const q = useQuery({
    queryKey: orgKey(orgId, "low-stock"),
    queryFn: () => api<{ rows: Row[] }>(`/orgs/${orgId}/reports/low-stock`),
  });

  return (
    <>
      <PageHeader
        title="Low stock"
        description="Active products whose total on-hand quantity, across all locations, is below their reorder threshold. Largest shortfall first."
        actions={
          allowed("report:read") ? (
            <a href={`/api/orgs/${orgId}/reports/stock-levels.csv`} className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md border border-slate-500 bg-surface px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
              Download stock CSV
            </a>
          ) : null
        }
      />
      {q.isPending && <Spinner />}
      {q.error && <Alert>{q.error.message}</Alert>}
      {q.data && q.data.rows.length === 0 && (
        <EmptyState title="Nothing is below its reorder threshold">
          Products with no threshold set (0) never appear here. Set thresholds on the product page.
        </EmptyState>
      )}
      {q.data && q.data.rows.length > 0 && (
        <DataTable caption="Products below reorder threshold" head={["Product", "Category", "On hand", "Reorder threshold", "Shortfall"]}>
          {q.data.rows.map((r) => (
            <tr key={r.id}>
              <Td>
                <Link to={`/o/${orgId}/products/${r.id}`} className="font-medium hover:underline">{r.name}</Link>
                <div className="text-xs text-slate-500">{r.sku}</div>
              </Td>
              <Td>{r.category || "—"}</Td>
              <Td numeric>{fmtInt(r.onHand)} {r.unitOfMeasure}</Td>
              <Td numeric>{fmtInt(r.reorderThreshold)}</Td>
              <Td numeric><Badge tone="warning">{fmtInt(r.reorderThreshold - r.onHand)}</Badge></Td>
            </tr>
          ))}
        </DataTable>
      )}
    </>
  );
}

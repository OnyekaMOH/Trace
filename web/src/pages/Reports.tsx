import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import { Card, DataTable, EmptyState, Field, PageHeader, Spinner, TextInput, Td, fmtInt, Alert, Badge } from "../components/ui";

interface StockRow {
  id: string;
  sku: string;
  name: string;
  category: string;
  unitOfMeasure: string;
  onHand: number;
  reorderThreshold: number;
  isLowStock: boolean;
}

export function Reports() {
  const { orgId, allowed } = useOrg();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [productSearch, setProductSearch] = useState("");

  const stock = useQuery({
    queryKey: orgKey(orgId, "reports", "stock-levels"),
    queryFn: () => api<{ rows: StockRow[] }>(`/orgs/${orgId}/reports/stock-levels`),
  });

  const needle = productSearch.trim().toLowerCase();
  const rows = (stock.data?.rows ?? []).filter((r) => !needle || r.name.toLowerCase().includes(needle) || r.sku.toLowerCase().includes(needle));
  const lowCount = (stock.data?.rows ?? []).filter((r) => r.isLowStock).length;

  return (
    <>
      <PageHeader title="Reports" description="Figures calculated from stored data. Download a CSV to open in a spreadsheet." />

      <div className="grid gap-6 xl:grid-cols-2">
        {allowed("movement:export") && (
        <Card title="Movement report (CSV)">
          <p className="mb-4 text-sm text-slate-700">
            Exports every movement, with dates in UTC, that matches the dates you choose. Leave both blank for all history (up to 50,000 rows).
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="From date" htmlFor="rep-from">
              <TextInput id="rep-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="To date" htmlFor="rep-to">
              <TextInput id="rep-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>
          <a
            className="mt-4 inline-flex items-center rounded-md bg-teal-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-teal-800"
            href={`/api/orgs/${orgId}/reports/movements.csv${qs({ from: from || undefined, to: to || undefined })}`}
          >
            Download movement CSV
          </a>
        </Card>
        )}

        <Card title="Stock levels summary">
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div><dt className="text-slate-600">Products counted</dt><dd className="text-xl font-semibold tabular-nums">{fmtInt(stock.data?.rows.length ?? 0)}</dd></div>
            <div><dt className="text-slate-600">Below threshold</dt><dd className="text-xl font-semibold tabular-nums">{fmtInt(lowCount)}</dd></div>
          </dl>
          <div className="mt-4">
            <a className="text-sm font-medium text-teal-800 underline" href={`/api/orgs/${orgId}/reports/stock-levels.csv`}>Download stock levels CSV</a>
          </div>
        </Card>
      </div>

      <section className="mt-8" aria-labelledby="stock-table">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <h2 id="stock-table" className="text-base font-semibold text-slate-900">Stock on hand by product</h2>
          <div className="sm:w-72">
            <Field label="Filter products" htmlFor="rep-search">
              <TextInput id="rep-search" value={productSearch} onChange={(e) => setProductSearch(e.target.value)} placeholder="Name or SKU" />
            </Field>
          </div>
        </div>
        {stock.isPending && <Spinner />}
        {stock.error && <Alert>{stock.error.message}</Alert>}
        {stock.data && rows.length === 0 && <EmptyState title="No products to report on">Add products to see stock figures here.</EmptyState>}
        {rows.length > 0 && (
          <DataTable caption="Stock on hand by product" head={["SKU", "Product", "Category", "On hand", "Reorder threshold", "Status"]}>
            {rows.map((r) => (
              <tr key={r.id}>
                <Td className="font-mono text-xs">{r.sku}</Td>
                <Td>{r.name}</Td>
                <Td>{r.category || "—"}</Td>
                <Td numeric>{fmtInt(r.onHand)} {r.unitOfMeasure}</Td>
                <Td numeric>{r.reorderThreshold ? fmtInt(r.reorderThreshold) : "—"}</Td>
                <Td>{r.isLowStock ? <Badge tone="warning">Low</Badge> : <Badge tone="success">OK</Badge>}</Td>
              </tr>
            ))}
          </DataTable>
        )}
      </section>
    </>
  );
}

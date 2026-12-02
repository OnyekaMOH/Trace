import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import type { Location, StockLevelRow } from "../lib/types";
import { Alert, Badge, Card, DataTable, EmptyState, PageHeader, Select, Spinner, Td, fmtInt } from "../components/ui";

export function StockLevels() {
  const { orgId } = useOrg();
  const [locationId, setLocationId] = useState("");
  const [showZero, setShowZero] = useState(false);

  const levels = useQuery({
    queryKey: orgKey(orgId, "levels", locationId),
    queryFn: () => api<{ levels: StockLevelRow[] }>(`/orgs/${orgId}/levels${qs({ locationId })}`),
  });
  const locations = useQuery({
    queryKey: orgKey(orgId, "locations"),
    queryFn: () => api<{ locations: Location[] }>(`/orgs/${orgId}/locations`),
  });

  const rows = (levels.data?.levels ?? []).filter((r) => showZero || r.quantity !== 0);
  // Only total quantities when every row uses the same unit; adding "kg" to "each" is meaningless.
  const units = new Set(rows.map((r) => r.unitOfMeasure));
  const singleUnit = units.size === 1 ? [...units][0] : null;
  const total = rows.reduce((sum, r) => sum + r.quantity, 0);

  return (
    <>
      <PageHeader
        title="Stock levels"
        description="Current quantity of each product at each location. These balances are calculated from the movement history and cannot go below zero."
        actions={
          <a href={`/api/orgs/${orgId}/reports/stock-levels.csv`} className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md border border-slate-500 bg-surface px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
            Download CSV
          </a>
        }
      />
      <Card className="mb-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="sm:w-72">
            <label htmlFor="loc" className="block text-sm font-medium text-slate-800">Location</label>
            <Select id="loc" className="mt-1" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
              <option value="">All locations</option>
              {locations.data?.locations.map((l) => (
                <option key={l.id} value={l.id}>{l.name}{l.active ? "" : " (inactive)"}</option>
              ))}
            </Select>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-800">
            <input type="checkbox" className="h-4 w-4 rounded border-slate-500" checked={showZero} onChange={(e) => setShowZero(e.target.checked)} />
            Show zero balances
          </label>
        </div>
      </Card>

      {levels.isPending && <Spinner />}
      {levels.error && <Alert>{levels.error.message}</Alert>}
      {levels.data && rows.length === 0 && (
        <EmptyState title="No stock to show">Record an opening balance or a receipt to see quantities here.</EmptyState>
      )}
      {rows.length > 0 && (
        <>
          <p className="mb-2 text-sm text-slate-600">
            {rows.length} line{rows.length === 1 ? "" : "s"}
            {singleUnit ? (
              <>
                {" "}· total shown: <span className="font-semibold tabular-nums">{fmtInt(total)} {singleUnit}</span>
              </>
            ) : (
              " · totals are not shown because these lines use different units of measure"
            )}
          </p>
          <DataTable caption="Stock levels" head={["Product", "Location", "Quantity", "Status"]}>
            {rows.map((r) => {
              const low = r.reorderThreshold > 0 && r.quantity < r.reorderThreshold;
              return (
                <tr key={`${r.productId}-${r.locationId}`}>
                  <Td>
                    <Link to={`/o/${orgId}/products/${r.productId}`} className="font-medium hover:underline">{r.productName}</Link>
                    <div className="text-xs text-slate-500">{r.productSku} · {r.unitOfMeasure}</div>
                  </Td>
                  <Td>{r.locationName} <span className="text-xs text-slate-500">({r.locationCode})</span></Td>
                  <Td numeric className="font-semibold">{fmtInt(r.quantity)}</Td>
                  <Td>
                    {r.productStatus === "ARCHIVED" ? <Badge>Archived product</Badge> : low ? <Badge tone="warning">Below threshold</Badge> : <Badge tone="success">OK</Badge>}
                  </Td>
                </tr>
              );
            })}
          </DataTable>
        </>
      )}
    </>
  );
}

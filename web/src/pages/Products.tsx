
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import type { Category, Pagination, Product } from "../lib/types";
import { Alert, Badge, ButtonLink, Card, DataTable, EmptyState, PageHeader, Pager, Select, Spinner, TextInput, Td, fmtInt } from "../components/ui";

export function Products() {
  const { orgId, allowed } = useOrg();
  const [params, setParams] = useSearchParams();
  // The search box is uncontrolled and keyed by the search in the URL. When the URL changes (Back, Forward
  // or a link) the key changes, so the box is recreated showing the searched text.
  const urlQuery = params.get("q") ?? "";
  // The search box keeps a draft. When the URL's search changes (Back, Forward or a link), the draft follows it.
  const [searchDraft, setSearchDraft] = useState(urlQuery);
  const [lastUrlQuery, setLastUrlQuery] = useState(urlQuery);
  if (urlQuery !== lastUrlQuery) {
    setLastUrlQuery(urlQuery);
    setSearchDraft(urlQuery);
  }

  const filters = {
    q: params.get("q") ?? "",
    status: params.get("status") ?? "ACTIVE",
    categoryId: params.get("categoryId") ?? "",
    lowStock: params.get("lowStock") === "true",
    page: Number(params.get("page") ?? "1"),
  };

  const products = useQuery({
    queryKey: orgKey(orgId, "products", filters),
    queryFn: () =>
      api<{ products: Product[]; pagination: Pagination }>(
        `/orgs/${orgId}/products${qs({ q: filters.q, status: filters.status, categoryId: filters.categoryId, lowStock: filters.lowStock, page: filters.page, pageSize: 25 })}`,
      ),
  });
  const categories = useQuery({
    queryKey: orgKey(orgId, "categories"),
    queryFn: () => api<{ categories: Category[] }>(`/orgs/${orgId}/categories`),
  });

  function update(changes: Record<string, string | undefined>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in changes)) next.delete("page");
    setParams(next);
  }

  return (
    <>
      <PageHeader
        title="Products"
        description="Everything you stock. Archive a product instead of deleting it so its history stays complete."
        actions={allowed("catalog:write") ? <ButtonLink to="new" variant="primary">Add product</ButtonLink> : null}
      />

      <Card className="mb-4">
        <form
          role="search"
          autoComplete="off"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            const typed = searchDraft.trim();
            update({ q: typed || undefined });
          }}
        >
          <label className="sr-only" htmlFor="search">Search by name, SKU or barcode</label>
          <TextInput id="search" className="sm:col-span-2 lg:col-span-1" autoComplete="off" value={searchDraft} onChange={(e) => setSearchDraft(e.target.value)} placeholder="Search by name, SKU or barcode" />
          <label className="sr-only" htmlFor="status">Status</label>
          <Select id="status" value={filters.status} onChange={(e) => update({ status: e.target.value })}>
            <option value="ACTIVE">Active products</option>
            <option value="ARCHIVED">Archived products</option>
            <option value="ALL">All products</option>
          </Select>
          <label className="sr-only" htmlFor="category">Category</label>
          <Select id="category" value={filters.categoryId} onChange={(e) => update({ categoryId: e.target.value || undefined })}>
            <option value="">All categories</option>
            {categories.data?.categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
          <label className="flex items-center gap-2 text-sm text-slate-800">
            <input type="checkbox" className="h-4 w-4 rounded border-slate-500" checked={filters.lowStock} onChange={(e) => update({ lowStock: e.target.checked ? "true" : undefined })} />
            Low stock only
          </label>
          <button type="submit" className="rounded-md border border-slate-500 bg-surface px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
            Search
          </button>
        </form>
      </Card>

      {products.isPending && <Spinner />}
      {products.error && <Alert>{products.error.message}</Alert>}

      {products.data && products.data.products.length === 0 && (
        <EmptyState title="No products match these filters" action={allowed("catalog:write") ? <ButtonLink to="new" variant="primary">Add a product</ButtonLink> : undefined}>
          Try clearing the search or filters.
        </EmptyState>
      )}

      {products.data && products.data.products.length > 0 && (
        <>
          <DataTable caption="Products" head={["SKU", "Product", "Category", "On hand", "Reorder at", "Status"]}>
            {products.data.products.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50">
                <Td className="font-mono text-xs">{p.sku}</Td>
                <Td>
                  <Link to={p.id} className="font-medium text-slate-900 hover:underline">{p.name}</Link>
                  <div className="text-xs text-slate-500">{p.unitOfMeasure}</div>
                </Td>
                <Td>{p.categoryName ?? <span className="text-slate-500">None</span>}</Td>
                <Td numeric>
                  <span className="font-semibold">{fmtInt(p.onHand)}</span>{" "}
                  {p.isLowStock && <Badge tone="warning">Low</Badge>}
                </Td>
                <Td numeric>{p.reorderThreshold > 0 ? fmtInt(p.reorderThreshold) : "—"}</Td>
                <Td>{p.status === "ARCHIVED" ? <Badge>Archived</Badge> : <Badge tone="success">Active</Badge>}</Td>
              </tr>
            ))}
          </DataTable>
          <Pager
            page={products.data.pagination.page}
            totalPages={products.data.pagination.totalPages}
            total={products.data.pagination.total}
            onPage={(p) => update({ page: String(p) })}
          />
        </>
      )}
    </>
  );
}

import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import type { Movement } from "../lib/types";
import { MOVEMENT_LABELS } from "../lib/types";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, Spinner, Alert, fmtDateTime, fmtInt, signed } from "../components/ui";

interface DashboardData {
  metrics: {
    activeProducts: number;
    lowStockProducts: number;
    activeLocations: number;
    totalUnitsOnHand: number;
    movementsLast7Days: number;
  };
  lowStock: Array<{ productId: string; sku: string; name: string; unitOfMeasure: string; onHand: number; reorderThreshold: number }>;
  recentMovements: Movement[];
}

export function Dashboard() {
  const { orgId, allowed } = useOrg();
  const q = useQuery({
    queryKey: orgKey(orgId, "dashboard"),
    queryFn: () => api<DashboardData>(`/orgs/${orgId}/dashboard`),
  });

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Live figures from the database for this organization."
        actions={
          allowed("stock:receive_issue") ? (
            <>
              <ButtonLink to="../record/receive" variant="primary">Record receipt</ButtonLink>
              <ButtonLink to="../record/issue">Record issue</ButtonLink>
            </>
          ) : null
        }
      />

      {q.isPending && <Spinner />}
      {q.error && <Alert>We could not load the dashboard. {q.error.message}</Alert>}

      {q.data && (
        <div className="space-y-6">
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Metric label="Active products" value={fmtInt(q.data.metrics.activeProducts)} to="../products" />
            <Metric
              label="Low-stock products"
              value={fmtInt(q.data.metrics.lowStockProducts)}
              tone={q.data.metrics.lowStockProducts > 0 ? "warning" : undefined}
              to="../low-stock"
            />
            <Metric label="Active locations" value={fmtInt(q.data.metrics.activeLocations)} to="../locations" />
            <Metric
              label="Units on hand, all products"
              hint="Adds up every unit of measure, so treat it as a rough total."
              value={fmtInt(q.data.metrics.totalUnitsOnHand)}
              to="../stock"
            />
            <Metric label="Movements, last 7 days" value={fmtInt(q.data.metrics.movementsLast7Days)} to="../movements" />
          </dl>

          <div className="grid min-w-0 gap-6 xl:grid-cols-2 [&>*]:min-w-0">
            <Card title="Needs reordering" actions={<Link className="text-sm text-teal-800 underline" to="../low-stock">View all</Link>}>
              {q.data.lowStock.length === 0 ? (
                <EmptyState title="Nothing is below its reorder threshold">
                  Products appear here when their total stock falls below the threshold you set.
                </EmptyState>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {q.data.lowStock.map((p) => (
                    <li key={p.productId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
                      <div className="min-w-0 flex-1">
                        <Link className="block truncate font-medium text-slate-900 hover:underline" to={`../products/${p.productId}`}>
                          {p.name}
                        </Link>
                        <p className="text-xs text-slate-500">{p.sku}</p>
                      </div>
                      <Badge tone="warning">
                        {fmtInt(p.onHand)} of {fmtInt(p.reorderThreshold)} {p.unitOfMeasure}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Latest movements" actions={<Link className="text-sm text-teal-800 underline" to="../movements">Full history</Link>}>
              {q.data.recentMovements.length === 0 ? (
                <EmptyState title="No stock movements yet">Record an opening balance or a receipt to start the history.</EmptyState>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {q.data.recentMovements.map((m) => (
                    <li key={m.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <p className="truncate text-slate-900">
                          <span className="font-medium">{MOVEMENT_LABELS[m.type]}</span> · {m.productName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {m.locationName} · {m.recordedByName} · {fmtDateTime(m.createdAt)}
                        </p>
                      </div>
                      {/* The sign (+ or −) carries the meaning; the colour only emphasises it. */}
                      <span className={`shrink-0 font-semibold tabular-nums ${m.quantityDelta < 0 ? "text-red-800" : "text-emerald-800"}`}>
                        {signed(m.quantityDelta)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

// A <dl> may only contain <div>, <dt> and <dd>, so each card is a div holding dt/dd elements.
// The link is an overlay, so the whole card is clickable without nesting links inside the list.
function Metric({ label, value, tone, to, hint }: { label: string; value: string; tone?: "warning"; to: string; hint?: string }) {
  return (
    <div className="relative rounded-lg border border-slate-200 bg-surface p-4 shadow-sm hover:border-teal-300 focus-within:ring-2 focus-within:ring-teal-600">
      {/* The link sits inside the label and its overlay covers the whole card, so the card is clickable. */}
      <dt className="text-xs font-medium text-slate-600">
        <Link to={to} className="after:absolute after:inset-0 after:rounded-lg focus:outline-none">{label}</Link>
      </dt>
      <dd className={`mt-2 text-2xl font-semibold tabular-nums ${tone === "warning" ? "text-amber-800" : "text-slate-900"}`}>{value}</dd>
      {hint && <dd className="mt-1 text-xs text-slate-500">{hint}</dd>}
    </div>
  );
}

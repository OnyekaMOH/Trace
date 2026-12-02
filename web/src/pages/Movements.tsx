import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, errorText, qs } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import type { Location, Member, Movement, Pagination } from "../lib/types";
import { MOVEMENT_LABELS } from "../lib/types";
import { Alert, Button, Card, DataTable, Dialog, EmptyState, Field, PageHeader, Pager, Select, Spinner, TextInput, Td, fmtDateTime, fmtInt, signed } from "../components/ui";
import { ProductPicker } from "../components/ProductPicker";

const TYPES = Object.keys(MOVEMENT_LABELS) as Array<keyof typeof MOVEMENT_LABELS>;

export function Movements() {
  const { orgId, allowed } = useOrg();
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [correcting, setCorrecting] = useState<Movement | null>(null);
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionError, setCorrectionError] = useState<string | null>(null);

  const filters = {
    productId: params.get("productId") ?? "",
    locationId: params.get("locationId") ?? "",
    type: params.get("type") ?? "",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    q: params.get("q") ?? "",
    recordedById: params.get("recordedById") ?? "",
    page: Number(params.get("page") ?? "1"),
  };

  const history = useQuery({
    queryKey: orgKey(orgId, "movements", filters),
    queryFn: () =>
      api<{ movements: Movement[]; pagination: Pagination }>(
        `/orgs/${orgId}/movements${qs({ ...filters, pageSize: 25 })}`,
      ),
  });
  const locations = useQuery({
    queryKey: orgKey(orgId, "locations"),
    queryFn: () => api<{ locations: Location[] }>(`/orgs/${orgId}/locations`),
  });
  const members = useQuery({
    queryKey: orgKey(orgId, "members"),
    queryFn: () => api<{ members: Member[] }>(`/orgs/${orgId}/members`),
    enabled: allowed("member:read"),
  });

  const correct = useMutation({
    mutationFn: (m: Movement) => api(`/orgs/${orgId}/movements/${m.id}/correct`, { method: "POST", body: { reason: correctionReason } }),
    onSuccess: async () => {
      closeCorrection();
      await queryClient.invalidateQueries({ queryKey: orgKey(orgId) });
    },
    onError: (err) => setCorrectionError(errorText(err)),
  });

  function closeCorrection() {
    setCorrecting(null);
    setCorrectionReason("");
    setCorrectionError(null);
  }

  function update(changes: Record<string, string | undefined>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in changes)) next.delete("page");
    setParams(next);
  }

  const exportHref = `/api/orgs/${orgId}/reports/movements.csv${qs({ ...filters, page: undefined })}`;
  const canCorrect = allowed("stock:adjust");

  return (
    <>
      <PageHeader
        title="Movement history"
        description="Every receipt, issue, adjustment, transfer and correction, with who recorded it and when. Entries are never edited or deleted."
        actions={
          allowed("movement:export") ? (
            <a href={exportHref} className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md border border-slate-500 bg-surface px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
              Export CSV
            </a>
          ) : null
        }
      />

      <Card className="mb-4">
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Field label="Product" htmlFor="f-product" hint="Leave empty for all products.">
            <ProductPicker id="f-product" orgId={orgId} value={filters.productId} status="ALL" allowClear onChange={(id) => update({ productId: id || undefined })} placeholder="All products" />
          </Field>
          <Field label="Location" htmlFor="f-loc">
            <Select id="f-loc" value={filters.locationId} onChange={(e) => update({ locationId: e.target.value || undefined })}>
              <option value="">All locations</option>
              {locations.data?.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </Select>
          </Field>
          <Field label="Type" htmlFor="f-type">
            <Select id="f-type" value={filters.type} onChange={(e) => update({ type: e.target.value || undefined })}>
              <option value="">All types</option>
              {TYPES.map((t) => <option key={t} value={t}>{MOVEMENT_LABELS[t]}</option>)}
            </Select>
          </Field>
          <Field label="From" htmlFor="f-from">
            <TextInput id="f-from" type="date" value={filters.from} onChange={(e) => update({ from: e.target.value || undefined })} />
          </Field>
          <Field label="To" htmlFor="f-to">
            <TextInput id="f-to" type="date" value={filters.to} onChange={(e) => update({ to: e.target.value || undefined })} />
          </Field>
          <Field label="Reference or reason" htmlFor="f-q">
            <TextInput id="f-q" placeholder="e.g. PO-1001" value={filters.q} onChange={(e) => update({ q: e.target.value || undefined })} />
          </Field>
        </div>
        {members.data && (
          <div className="mt-3 max-w-xs">
            <Field label="Recorded by" htmlFor="f-by">
              <Select id="f-by" value={filters.recordedById} onChange={(e) => update({ recordedById: e.target.value || undefined })}>
                <option value="">Anyone</option>
                {members.data.members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
              </Select>
            </Field>
          </div>
        )}
      </Card>

      {history.isPending && <Spinner />}
      {history.error && <Alert>{history.error.message}</Alert>}
      {history.data && history.data.movements.length === 0 && (
        <EmptyState title="No movements match these filters">Clear the filters, or record stock from the Receive, Issue or Adjust pages.</EmptyState>
      )}
      {history.data && history.data.movements.length > 0 && (
        <>
          <DataTable caption="Stock movements" head={["Date and time", "Type", "Product", "Location", "Change", "Balance after", "Reference / reason", "Recorded by", ""]}>
            {history.data.movements.map((m) => (
              <tr key={m.id}>
                <Td className="whitespace-nowrap text-xs">{fmtDateTime(m.createdAt)}</Td>
                <Td>
                  {MOVEMENT_LABELS[m.type]}
                  {m.reversesMovementId && <div className="text-xs text-slate-500">Corrects movement {m.reversesMovementId.slice(0, 8)}</div>}
                </Td>
                <Td>
                  <div className="font-medium">{m.productName}</div>
                  <div className="text-xs text-slate-500">{m.productSku}</div>
                </Td>
                <Td>{m.locationName}</Td>
                <Td numeric className={m.quantityDelta < 0 ? "font-semibold text-red-800" : "font-semibold text-emerald-800"}>{signed(m.quantityDelta)}</Td>
                <Td numeric>{fmtInt(m.balanceAfter)}</Td>
                <Td className="max-w-xs">
                  {m.reference && <div className="font-mono text-xs">{m.reference}</div>}
                  <div className="text-slate-700">{m.reason ?? "—"}</div>
                </Td>
                <Td>{m.recordedByName}</Td>
                <Td>
                  {canCorrect && !m.reversesMovementId && (
                    <Button variant="ghost" onClick={() => { setCorrecting(m); setCorrectionError(null); }}>
                      Correct
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </DataTable>
          <Pager
            page={history.data.pagination.page}
            totalPages={history.data.pagination.totalPages}
            total={history.data.pagination.total}
            onPage={(p) => update({ page: String(p) })}
          />
        </>
      )}

      <Dialog
        open={!!correcting}
        onClose={closeCorrection}
        title="Correct this movement"
        description={
          correcting && (
            <>
              This adds a new entry that reverses{" "}
              <strong className={correcting.quantityDelta < 0 ? "text-red-800" : "text-emerald-800"}>{signed(correcting.quantityDelta)} {correcting.unitOfMeasure}</strong> of {correcting.productName} at {correcting.locationName}{" "}
              from {fmtDateTime(correcting.createdAt)}. The original entry stays in the history. A movement can only be corrected once.
            </>
          )
        }
      >
        <form
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (correcting && correctionReason.trim().length >= 3) correct.mutate(correcting);
          }}
        >
          {correctionError && <Alert>{correctionError}</Alert>}
          <Field label="Reason for correction (required)" htmlFor="corr-reason" hint="At least 3 characters. Recorded with your name and the time.">
            <TextInput id="corr-reason" maxLength={500} value={correctionReason} onChange={(e) => setCorrectionReason(e.target.value)} />
          </Field>
          {correct.error instanceof ApiError && correct.error.status === 409 && (
            <p className="text-xs text-slate-600">If stock has already been used, the correction may be refused to prevent negative balances.</p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={closeCorrection} disabled={correct.isPending}>Cancel</Button>
            <Button type="submit" disabled={correct.isPending || correctionReason.trim().length < 3}>
              {correct.isPending ? "Recording…" : "Record correction"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

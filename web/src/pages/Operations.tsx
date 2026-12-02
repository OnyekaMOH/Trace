import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, errorText, newIdempotencyKey, qs, type ApiFieldError } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import type { Location, Movement, StockLevelRow } from "../lib/types";
import { MOVEMENT_LABELS } from "../lib/types";
import type { Permission } from "../lib/permissions";
import { Alert, Button, Card, Field, PageHeader, Select, TextInput, fieldError, fmtInt, signed, Badge } from "../components/ui";
import { ProductPicker } from "../components/ProductPicker";
import { goBack } from "../lib/nav";

type Kind = "receive" | "issue" | "adjust" | "opening" | "transfer";

const KINDS: Record<Kind, { label: string; endpoint: string; permission: Permission; help: string; button: string }> = {
  receive: {
    label: "Receive",
    endpoint: "receive",
    permission: "stock:receive_issue",
    help: "Stock arriving from a supplier or a return. Add the purchase order number as the reference.",
    button: "Record receipt",
  },
  issue: {
    label: "Issue",
    endpoint: "issue",
    permission: "stock:receive_issue",
    help: "Stock leaving for an order, a job or internal use. You cannot issue more than is available at the location.",
    button: "Record issue",
  },
  adjust: {
    label: "Adjust",
    endpoint: "adjust",
    permission: "stock:adjust",
    help: "Correct a count, for example after a stock take or damage. Use a negative number to reduce stock. A reason is required.",
    button: "Record adjustment",
  },
  opening: {
    label: "Opening balance",
    endpoint: "opening-balance",
    permission: "stock:adjust",
    help: "The starting quantity for a product at a location. Allowed once per product and location; afterwards use Receive or Adjust.",
    button: "Record opening balance",
  },
  transfer: {
    label: "Transfer",
    endpoint: "transfer",
    permission: "stock:adjust",
    help: "Move stock from one location to another. Total stock stays the same.",
    button: "Record transfer",
  },
};

// Each operation type gets a fresh form: the key resets all form state when the type changes.
export function Operations() {
  const { kind: rawKind } = useParams();
  const kind = (rawKind && rawKind in KINDS ? rawKind : "receive") as Kind;
  return <OperationForm key={kind} kind={kind} />;
}

function OperationForm({ kind }: { kind: Kind }) {
  const { orgId, allowed } = useOrg();
  const config = KINDS[kind];
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [productId, setProductId] = useState(params.get("product") ?? "");
  const [locationId, setLocationId] = useState("");
  const [toLocationId, setToLocationId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [clientErrors, setClientErrors] = useState<ApiFieldError[]>([]);
  const [lastDone, setLastDone] = useState<Movement[] | null>(null);
  // The key for the current submission. A retry of the same form reuses it, so the server records it once.
  const attempt = useRef<{ key: string; body: string } | null>(null);

  const locations = useQuery({
    queryKey: orgKey(orgId, "locations"),
    queryFn: () => api<{ locations: Location[] }>(`/orgs/${orgId}/locations`),
  });
  const fromLevel = useQuery({
    queryKey: orgKey(orgId, "levels", productId, locationId),
    queryFn: () => api<{ levels: StockLevelRow[] }>(`/orgs/${orgId}/levels${qs({ productId, locationId })}`),
    enabled: !!productId && !!locationId && (kind === "issue" || kind === "transfer"),
  });


  const activeLocations = (locations.data?.locations ?? []).filter((l) => l.active);
  const available = fromLevel.data?.levels[0]?.quantity ?? 0;

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => {
      const json = JSON.stringify(body);
      if (!attempt.current || attempt.current.body !== json) attempt.current = { key: newIdempotencyKey(), body: json };
      return api<{ movement?: Movement; movements?: Movement[] }>(`/orgs/${orgId}/operations/${config.endpoint}`, {
        method: "POST",
        body,
        headers: { "Idempotency-Key": attempt.current.key },
      });
    },
    onSuccess: async (data) => {
      // A finished submission gets a new key next time, so the same figures entered again are recorded as a new movement.
      attempt.current = null;
      setLastDone(data.movements ?? (data.movement ? [data.movement] : []));
      setQuantity("");
      setDelta("");
      setReason("");
      setReference("");
      await queryClient.invalidateQueries({ queryKey: orgKey(orgId) });
    },
  });

  if (!allowed(config.permission)) {
    return (
      <>
        <PageHeader title={config.label} />
        <Alert>Your role does not allow this operation. Ask an inventory manager or administrator.</Alert>
      </>
    );
  }

  const serverFields = mutation.error instanceof ApiError ? mutation.error.fields : [];
  const fields = [...clientErrors, ...serverFields];
  const insufficient = mutation.error instanceof ApiError && mutation.error.code === "INSUFFICIENT_STOCK";

  function submit(e: FormEvent) {
    e.preventDefault();
    const problems: ApiFieldError[] = [];
    if (!productId) problems.push({ path: "productId", message: "Choose a product." });
    if (!locationId) problems.push({ path: "locationId", message: "Choose a location." });
    if (kind === "transfer" && !toLocationId) problems.push({ path: "toLocationId", message: "Choose the destination location." });
    if (kind === "adjust") {
      const n = Number(delta);
      if (!Number.isInteger(n) || n === 0) problems.push({ path: "quantityDelta", message: "Enter a whole number that is not zero." });
      if (reason.trim().length < 3) problems.push({ path: "reason", message: "Enter a reason (at least 3 characters)." });
    } else {
      const n = Number(quantity);
      if (!Number.isInteger(n) || n <= 0) problems.push({ path: "quantity", message: "Enter a whole number greater than zero." });
    }
    setClientErrors(problems);
    if (problems.length) return;

    const body: Record<string, unknown> = { productId, reference: reference.trim() || undefined };
    if (kind === "transfer") {
      body.fromLocationId = locationId;
      body.toLocationId = toLocationId;
      body.quantity = Number(quantity);
      body.reason = reason.trim() || undefined;
    } else if (kind === "adjust") {
      body.locationId = locationId;
      body.quantityDelta = Number(delta);
      body.reason = reason.trim();
    } else {
      body.locationId = locationId;
      body.quantity = Number(quantity);
      body.reason = reason.trim() || undefined;
    }
    mutation.mutate(body);
  }

  const showQuantity = kind !== "adjust";
  const showLocations = kind === "transfer";

  return (
    <>
      <PageHeader title="Record stock movement" description={config.help} />

      <nav aria-label="Operation type" className="mb-5 flex flex-wrap gap-2">
        {(Object.keys(KINDS) as Kind[])
          .filter((k) => allowed(KINDS[k].permission))
          .map((k) => (
            <Link
              key={k}
              to={`/o/${orgId}/record/${k}`}
              aria-current={k === kind ? "page" : undefined}
              className={`rounded-full px-3 py-1.5 text-sm font-medium ${k === kind ? "bg-teal-700 text-white" : "border border-slate-500 bg-surface text-slate-800 hover:bg-slate-50"}`}
            >
              {KINDS[k].label}
            </Link>
          ))}
      </nav>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card title={config.label} className="xl:col-span-2">
          <form onSubmit={submit} noValidate className="space-y-5">
            {mutation.error && !insufficient && !serverFields.length && <Alert>{errorText(mutation.error)}</Alert>}
            {insufficient && (
              <Alert>
                Not enough stock. Available at this location: <strong>{fmtInt(Number((mutation.error as ApiError).details.available ?? 0))}</strong>. Nothing was recorded.
              </Alert>
            )}
            {lastDone && (
              <Alert tone="success">
                Recorded:{" "}
                {lastDone.map((m) => (
                  <span key={m.id}>
                    {MOVEMENT_LABELS[m.type]}{" "}
                    <strong className={m.quantityDelta < 0 ? "text-red-800" : "text-emerald-800"}>{signed(m.quantityDelta)}</strong>{" "}
                    {m.unitOfMeasure} of {m.productName} at {m.locationName} (new balance {fmtInt(m.balanceAfter)}).{" "}
                  </span>
                ))}
                <button type="button" className="font-medium underline" onClick={() => navigate(`/o/${orgId}/movements`)}>View history</button>
              </Alert>
            )}

            <Field label="Product" htmlFor="productId" hint="Search by name, SKU or barcode. Only active products can be recorded." error={fieldError(fields, "productId")}>
              <ProductPicker id="productId" orgId={orgId} value={productId} onChange={setProductId} invalid={!!fieldError(fields, "productId")} />
            </Field>

            <div className={`grid gap-5 ${showLocations ? "md:grid-cols-2" : ""}`}>
              <Field label={showLocations ? "From location" : "Location"} htmlFor="locationId" error={fieldError(fields, "locationId") ?? fieldError(fields, "fromLocationId")}>
                <Select id="locationId" value={locationId} onChange={(e) => setLocationId(e.target.value)} invalid={!!fieldError(fields, "locationId")}>
                  <option value="">Choose a location…</option>
                  {activeLocations.map((l) => (
                    <option key={l.id} value={l.id}>{l.name} ({l.code})</option>
                  ))}
                </Select>
              </Field>
              {showLocations && (
                <Field label="To location" htmlFor="toLocationId" error={fieldError(fields, "toLocationId")}>
                  <Select id="toLocationId" value={toLocationId} onChange={(e) => setToLocationId(e.target.value)} invalid={!!fieldError(fields, "toLocationId")}>
                    <option value="">Choose a location…</option>
                    {activeLocations.filter((l) => l.id !== locationId).map((l) => (
                      <option key={l.id} value={l.id}>{l.name} ({l.code})</option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>

            {(kind === "issue" || kind === "transfer") && productId && locationId && (
              <p className="text-sm text-slate-700">
                Available at {showLocations ? "the source" : "this"} location: <Badge tone={available > 0 ? "info" : "warning"}>{fmtInt(available)}</Badge>
              </p>
            )}

            <div className="grid gap-5 md:grid-cols-2">
              {showQuantity && (
                <Field label="Quantity" htmlFor="quantity" hint="Whole number greater than zero." error={fieldError(fields, "quantity")}>
                  <TextInput id="quantity" type="number" min={1} step={1} inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} invalid={!!fieldError(fields, "quantity")} />
                </Field>
              )}
              {kind === "adjust" && (
                <Field label="Change in stock" htmlFor="quantityDelta" hint="Use a minus sign to reduce, e.g. -3." error={fieldError(fields, "quantityDelta")}>
                  <TextInput id="quantityDelta" type="number" step={1} inputMode="numeric" value={delta} onChange={(e) => setDelta(e.target.value)} invalid={!!fieldError(fields, "quantityDelta")} />
                </Field>
              )}
              <Field label="Reference (optional)" htmlFor="reference" hint="e.g. PO-1001, ORD-2044" error={fieldError(fields, "reference")}>
                <TextInput id="reference" maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} />
              </Field>
            </div>

            <Field label={kind === "adjust" ? "Reason (required)" : "Reason (optional)"} htmlFor="reason" hint="Recorded permanently with your name and the time." error={fieldError(fields, "reason")}>
              <TextInput id="reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} invalid={!!fieldError(fields, "reason")} />
            </Field>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Recording…" : config.button}</Button>
              <Button type="button" variant="secondary" onClick={() => goBack(navigate, `/o/${orgId}/dashboard`)}>Cancel</Button>
            </div>
          </form>
        </Card>

        <Card title="What happens when you save" className="h-fit">
          <ul className="list-disc space-y-2 pl-5 text-sm text-slate-700">
            <li>The balance is updated and the movement is added to the history.</li>
            <li>Movements are never edited or deleted. A mistake is fixed with a correction from Movement history.</li>
            <li>If two people issue the same stock at once, the system serialises them so the balance cannot go negative.</li>
          </ul>
        </Card>
      </div>
    </>
  );
}


import { useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, errorText, type ApiFieldError } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import { goBack } from "../lib/nav";
import type { Category, Product } from "../lib/types";
import { Alert, Button, Card, Field, PageHeader, Select, Spinner, TextArea, TextInput, fieldError } from "../components/ui";

interface FormState {
  sku: string;
  name: string;
  description: string;
  unitOfMeasure: string;
  barcode: string;
  reorderThreshold: string;
  categoryId: string;
  status: "ACTIVE" | "ARCHIVED";
}

const EMPTY: FormState = { sku: "", name: "", description: "", unitOfMeasure: "each", barcode: "", reorderThreshold: "0", categoryId: "", status: "ACTIVE" };

export function ProductForm() {
  const { orgId, allowed } = useOrg();
  const { productId } = useParams();
  const editing = !!productId;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Local edits layered over the loaded product (derived, so no effect is needed to copy data in).
  const [edits, setEdits] = useState<Partial<FormState>>({});
  const [clientErrors, setClientErrors] = useState<ApiFieldError[]>([]);

  const existing = useQuery({
    queryKey: orgKey(orgId, "product", productId),
    queryFn: () => api<{ product: Product }>(`/orgs/${orgId}/products/${productId}`),
    enabled: editing,
  });
  const categories = useQuery({
    queryKey: orgKey(orgId, "categories"),
    queryFn: () => api<{ categories: Category[] }>(`/orgs/${orgId}/categories`),
  });

  const p = existing.data?.product;
  const loaded: FormState = p
    ? {
        sku: p.sku,
        name: p.name,
        description: p.description ?? "",
        unitOfMeasure: p.unitOfMeasure,
        barcode: p.barcode ?? "",
        reorderThreshold: String(p.reorderThreshold),
        categoryId: p.categoryId ?? "",
        status: p.status,
      }
    : EMPTY;
  const form: FormState = { ...loaded, ...edits };

  const save = useMutation({
    mutationFn: () => {
      const body = {
        sku: form.sku,
        name: form.name,
        description: form.description,
        unitOfMeasure: form.unitOfMeasure,
        barcode: form.barcode,
        reorderThreshold: form.reorderThreshold === "" ? 0 : Number(form.reorderThreshold),
        categoryId: form.categoryId,
        ...(editing ? { status: form.status } : {}),
      };
      return editing
        ? api<{ product: Product }>(`/orgs/${orgId}/products/${productId}`, { method: "PATCH", body })
        : api<{ product: Product }>(`/orgs/${orgId}/products`, { method: "POST", body });
    },
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: orgKey(orgId) });
      navigate(`/o/${orgId}/products/${data.product.id}`);
    },
  });

  const serverFields = save.error instanceof ApiError ? save.error.fields : [];
  const fields = [...clientErrors, ...serverFields];

  function submit(e: FormEvent) {
    e.preventDefault();
    const problems: ApiFieldError[] = [];
    if (!form.sku.trim()) problems.push({ path: "sku", message: "Enter a SKU." });
    if (!form.name.trim()) problems.push({ path: "name", message: "Enter a product name." });
    const threshold = Number(form.reorderThreshold || "0");
    if (!Number.isInteger(threshold) || threshold < 0) problems.push({ path: "reorderThreshold", message: "Enter a whole number, 0 or more." });
    setClientErrors(problems);
    if (problems.length === 0) save.mutate();
  }

  if (!allowed("catalog:write")) {
    return <Alert>Your role cannot add or change products. Ask an inventory manager or administrator.</Alert>;
  }
  if (editing && existing.isPending) return <Spinner />;

  const set = (k: keyof FormState) => (e: { target: { value: string } }) => setEdits((prev) => ({ ...prev, [k]: e.target.value }));

  return (
    <>
      <PageHeader title={editing ? "Edit product" : "Add product"} description="Use a unique SKU. Reorder threshold triggers the low-stock list when on-hand stock falls below it (0 = no alert)." />
      <Card className="max-w-3xl">
        <form onSubmit={submit} noValidate className="space-y-5">
          {save.error && !(save.error instanceof ApiError && save.error.fields.length) && <Alert>{errorText(save.error)}</Alert>}
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="SKU" htmlFor="sku" hint="Letters, numbers, dots, dashes, underscores. Stored in capitals." error={fieldError(fields, "sku")}>
              <TextInput id="sku" value={form.sku} onChange={set("sku")} invalid={!!fieldError(fields, "sku")} />
            </Field>
            <Field label="Barcode (optional)" htmlFor="barcode" hint="As printed on the item. Must be unique within this organization." error={fieldError(fields, "barcode")}>
              <TextInput id="barcode" value={form.barcode} onChange={set("barcode")} invalid={!!fieldError(fields, "barcode")} />
            </Field>
          </div>
          <Field label="Product name" htmlFor="name" error={fieldError(fields, "name")}>
            <TextInput id="name" value={form.name} onChange={set("name")} invalid={!!fieldError(fields, "name")} />
          </Field>
          <Field label="Description (optional)" htmlFor="description" error={fieldError(fields, "description")}>
            <TextArea id="description" value={form.description} onChange={set("description")} />
          </Field>
          <div className="grid gap-5 md:grid-cols-3">
            <Field label="Unit of measure" htmlFor="unitOfMeasure" hint="e.g. each, box, kg" error={fieldError(fields, "unitOfMeasure")}>
              <TextInput id="unitOfMeasure" value={form.unitOfMeasure} onChange={set("unitOfMeasure")} invalid={!!fieldError(fields, "unitOfMeasure")} />
            </Field>
            <Field label="Reorder threshold" htmlFor="reorderThreshold" hint="0 turns the alert off." error={fieldError(fields, "reorderThreshold")}>
              <TextInput id="reorderThreshold" type="number" min={0} step={1} value={form.reorderThreshold} onChange={set("reorderThreshold")} invalid={!!fieldError(fields, "reorderThreshold")} />
            </Field>
            <Field label="Category" htmlFor="categoryId" error={fieldError(fields, "categoryId")}>
              <Select id="categoryId" value={form.categoryId} onChange={set("categoryId")}>
                <option value="">No category</option>
                {categories.data?.categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            </Field>
          </div>
          {editing && (
            <Field label="Status" htmlFor="status" hint="Archived products cannot receive, issue or move stock. Their history is kept.">
              <Select id="status" value={form.status} onChange={set("status")}>
                <option value="ACTIVE">Active</option>
                <option value="ARCHIVED">Archived</option>
              </Select>
            </Field>
          )}
          <div className="flex gap-2 pt-2">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : editing ? "Save changes" : "Add product"}
            </Button>
            <Button type="button" variant="secondary" onClick={() => goBack(navigate, `/o/${orgId}/products`)}>
              Cancel
            </Button>
          </div>
        </form>
      </Card>
    </>
  );
}

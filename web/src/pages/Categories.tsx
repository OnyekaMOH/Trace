import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import type { Category } from "../lib/types";
import { Alert, Button, Card, ConfirmDialog, DataTable, EmptyState, Field, PageHeader, Spinner, TextInput, Td } from "../components/ui";

export function Categories() {
  const { orgId, allowed } = useOrg();
  const canWrite = allowed("catalog:write");
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);

  const list = useQuery({
    queryKey: orgKey(orgId, "categories"),
    queryFn: () => api<{ categories: Category[] }>(`/orgs/${orgId}/categories`),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: orgKey(orgId, "categories") });

  const create = useMutation({
    mutationFn: () => api(`/orgs/${orgId}/categories`, { method: "POST", body: { name } }),
    onSuccess: async () => {
      setName("");
      await refresh();
    },
  });
  const rename = useMutation({
    mutationFn: (c: { id: string; name: string }) => api(`/orgs/${orgId}/categories/${c.id}`, { method: "PATCH", body: { name: c.name } }),
    onSuccess: async () => {
      setEditing(null);
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/orgs/${orgId}/categories/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setDeleting(null);
      await refresh();
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim()) create.mutate();
  }

  const error = create.error ?? rename.error;

  return (
    <>
      <PageHeader title="Categories" description="Group products, for example Office supplies or Cleaning. Products can belong to one category." />
      {error && <Alert>{errorText(error)}</Alert>}
      {list.isPending && <Spinner />}
      {list.data && list.data.categories.length === 0 && <EmptyState title="No categories yet">Create one below, then assign it to products.</EmptyState>}
      {list.data && list.data.categories.length > 0 && (
        <DataTable caption="Categories" head={["Name", "Products", "Actions"]}>
          {list.data.categories.map((c) => (
            <tr key={c.id}>
              <Td>
                {editing?.id === c.id ? (
                  <TextInput aria-label="New category name" value={editing.name} onChange={(e) => setEditing({ id: c.id, name: e.target.value })} />
                ) : (
                  c.name
                )}
              </Td>
              <Td numeric>{c.productCount}</Td>
              <Td>
                {canWrite && (
                  <div className="flex gap-2">
                    {editing?.id === c.id ? (
                      <>
                        <Button onClick={() => rename.mutate(editing)} disabled={rename.isPending}>Save</Button>
                        <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                      </>
                    ) : (
                      <>
                        <Button variant="secondary" onClick={() => setEditing({ id: c.id, name: c.name })}>Rename</Button>
                        <div className="flex flex-col items-start">
                          <Button
                            variant="destructive"
                            disabled={c.productCount > 0}
                            aria-describedby={c.productCount > 0 ? `cat-${c.id}-note` : undefined}
                            onClick={() => {
                              remove.reset();
                              setDeleting(c);
                            }}
                          >
                            Delete
                          </Button>
                          {c.productCount > 0 && (
                            <span id={`cat-${c.id}-note`} className="text-xs text-slate-500">
                              Move its products first
                            </span>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </Td>
            </tr>
          ))}
        </DataTable>
      )}
      <ConfirmDialog
        open={!!deleting}
        title="Delete category?"
        message={`“${deleting?.name ?? ""}” will be removed. This cannot be undone.`}
        confirmLabel="Delete category"
        pending={remove.isPending}
        error={remove.error ? errorText(remove.error) : null}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
      {canWrite && (
        <Card title="Add a category" className="mt-6 max-w-xl">
          <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Field label="Category name" htmlFor="cat-name">
                <TextInput id="cat-name" value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
            </div>
            <Button type="submit" disabled={create.isPending || !name.trim()}>Add category</Button>
          </form>
        </Card>
      )}
    </>
  );
}

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, errorText } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import type { Location } from "../lib/types";
import { Alert, Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, Field, PageHeader, Spinner, TextInput, Td, fieldError } from "../components/ui";

export function Locations() {
  const { orgId, allowed } = useOrg();
  const queryClient = useQueryClient();
  const canWrite = allowed("catalog:write");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [deactivating, setDeactivating] = useState<Location | null>(null);

  const list = useQuery({
    queryKey: orgKey(orgId, "locations"),
    queryFn: () => api<{ locations: Location[] }>(`/orgs/${orgId}/locations`),
  });

  const create = useMutation({
    mutationFn: () => api<{ location: Location }>(`/orgs/${orgId}/locations`, { method: "POST", body: { name, code } }),
    onSuccess: async () => {
      setName("");
      setCode("");
      await queryClient.invalidateQueries({ queryKey: orgKey(orgId, "locations") });
    },
  });

  const toggle = useMutation({
    mutationFn: (loc: Location) => api<{ location: Location }>(`/orgs/${orgId}/locations/${loc.id}`, { method: "PATCH", body: { active: !loc.active } }),
    onSuccess: async () => {
      setDeactivating(null);
      await queryClient.invalidateQueries({ queryKey: orgKey(orgId, "locations") });
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    create.mutate();
  }

  const fields = create.error instanceof ApiError ? create.error.fields : [];

  return (
    <>
      <PageHeader title="Locations" description="Places where stock is kept, such as a warehouse, shelf room or shop floor. Stock is tracked separately for each location." />
      {toggle.error && !deactivating && <Alert>{errorText(toggle.error)}</Alert>}

      {list.isPending && <Spinner />}
      {list.error && <Alert>{list.error.message}</Alert>}

      {list.data && list.data.locations.length === 0 && (
        <EmptyState title="No locations yet">Add at least one location before recording stock.</EmptyState>
      )}

      {list.data && list.data.locations.length > 0 && (
        <DataTable caption="Locations" head={["Code", "Name", "Status", "Action"]}>
          {list.data.locations.map((l) => (
            <tr key={l.id}>
              <Td className="font-mono text-xs">{l.code}</Td>
              <Td className="font-medium">{l.name}</Td>
              <Td>{l.active ? <Badge tone="success">Active</Badge> : <Badge>Inactive</Badge>}</Td>
              <Td>
                {canWrite && (
                  <Button
                    variant={l.active ? "destructive" : "secondary"}
                    disabled={toggle.isPending}
                    onClick={() => {
                      toggle.reset();
                      if (l.active) setDeactivating(l);
                      else toggle.mutate(l);
                    }}
                  >
                    {l.active ? "Deactivate" : "Reactivate"}
                  </Button>
                )}
              </Td>
            </tr>
          ))}
        </DataTable>
      )}

      <ConfirmDialog
        open={!!deactivating}
        title="Deactivate location?"
        message={`${deactivating?.name ?? "This location"} will no longer accept new stock movements. Existing stock and history are kept, and you can reactivate it at any time.`}
        confirmLabel="Deactivate"
        pending={toggle.isPending}
        error={toggle.error ? errorText(toggle.error) : null}
        onCancel={() => setDeactivating(null)}
        onConfirm={() => deactivating && toggle.mutate(deactivating)}
      />
      {canWrite && (
        <Card title="Add a location" className="mt-6 max-w-2xl">
          <form onSubmit={submit} noValidate className="space-y-4">
            {create.error && !fields.length && <Alert>{errorText(create.error)}</Alert>}
            <div className="grid gap-4 md:grid-cols-[1fr_12rem]">
              <Field label="Name" htmlFor="loc-name" error={fieldError(fields, "name")}>
                <TextInput id="loc-name" value={name} onChange={(e) => setName(e.target.value)} invalid={!!fieldError(fields, "name")} />
              </Field>
              <Field label="Short code" htmlFor="loc-code" hint="Letters, numbers, dashes" error={fieldError(fields, "code")}>
                <TextInput id="loc-code" value={code} onChange={(e) => setCode(e.target.value)} invalid={!!fieldError(fields, "code")} />
              </Field>
            </div>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? "Adding…" : "Add location"}</Button>
          </form>
        </Card>
      )}
    </>
  );
}

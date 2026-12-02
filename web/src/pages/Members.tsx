import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, errorText } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import type { Member, Role } from "../lib/types";
import { ROLE_LABELS_CLIENT } from "../lib/roles";
import { Alert, Badge, Button, Card, ConfirmDialog, DataTable, Field, PageHeader, Select, Spinner, TextInput, Td, fieldError } from "../components/ui";

export function Members() {
  const { orgId, role: myRole, allowed } = useOrg();
  const queryClient = useQueryClient();
  const canManage = allowed("member:manage");
  const [created, setCreated] = useState<{ name: string; email: string; role: Role } | null>(null);
  const [form, setForm] = useState({ name: "", email: "", role: "STAFF" as Role, temporaryPassword: "" });
  const [removing, setRemoving] = useState<{ membershipId: string; name: string } | null>(null);
  const [deactivating, setDeactivating] = useState<{ membershipId: string; name: string } | null>(null);

  const list = useQuery({
    queryKey: orgKey(orgId, "members"),
    queryFn: () => api<{ members: Member[]; roles: Array<{ value: Role; label: string }> }>(`/orgs/${orgId}/members`),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: orgKey(orgId, "members") });

  const add = useMutation({
    mutationFn: () =>
      api<{ member: { name: string; email: string; role: Role } }>(`/orgs/${orgId}/members`, {
        method: "POST",
        body: {
          name: form.name,
          email: form.email,
          role: form.role,
          temporaryPassword: form.temporaryPassword || undefined,
        },
      }),
    onSuccess: async (data) => {
      // Same message whether or not the email already had an account, so the screen does not reveal which emails are registered.
      setCreated({ name: data.member.name, email: data.member.email, role: data.member.role });
      setForm({ name: "", email: "", role: "STAFF", temporaryPassword: "" });
      await refresh();
    },
  });

  const changeRole = useMutation({
    mutationFn: (args: { membershipId: string; role: Role }) =>
      api(`/orgs/${orgId}/members/${args.membershipId}`, { method: "PATCH", body: { role: args.role } }),
    onSuccess: refresh,
  });

  const deactivate = useMutation({
    mutationFn: (membershipId: string) => api(`/orgs/${orgId}/members/${membershipId}/deactivate`, { method: "POST" }),
    onSuccess: async () => {
      setDeactivating(null);
      await refresh();
    },
  });

  const reactivate = useMutation({
    mutationFn: (membershipId: string) => api(`/orgs/${orgId}/members/${membershipId}/reactivate`, { method: "POST" }),
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: (membershipId: string) => api(`/orgs/${orgId}/members/${membershipId}`, { method: "DELETE" }),
    onSuccess: async () => {
      setRemoving(null);
      await refresh();
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setCreated(null);
    add.mutate();
  }

  const fields = add.error instanceof ApiError ? add.error.fields : [];
  const roleOptions = (list.data?.roles ?? []).filter((r) => myRole === "OWNER" || r.value !== "OWNER");

  return (
    <>
      <PageHeader
        title="Team & roles"
        description="Who can sign in to this organization and what they are allowed to do. Permissions are enforced by the server on every request."
      />
      {changeRole.error && <Alert>{errorText(changeRole.error)}</Alert>}
      {(deactivate.error || reactivate.error) && <Alert>{errorText(deactivate.error ?? reactivate.error)}</Alert>}
      <ConfirmDialog
        open={!!deactivating}
        title="Deactivate this account?"
        message={`${deactivating?.name ?? "This person"} will not be able to sign in to TraceStock, and their open sessions will end now. Their name and history stay in place. An owner can reactivate the account later.`}
        confirmLabel="Deactivate account"
        pending={deactivate.isPending}
        error={deactivate.error ? errorText(deactivate.error) : null}
        onCancel={() => setDeactivating(null)}
        onConfirm={() => deactivating && deactivate.mutate(deactivating.membershipId)}
      />
      <ConfirmDialog
        open={!!removing}
        title="Remove team member?"
        message={`${removing?.name ?? "This person"} will no longer be able to sign in to this organization. Their past movements stay in the history.`}
        confirmLabel="Remove member"
        pending={remove.isPending}
        error={remove.error ? errorText(remove.error) : null}
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing.membershipId)}
      />
      {list.isPending && <Spinner />}
      {list.data && (
        <DataTable caption="Organization members" head={["Name", "Email", "Role", "Password", "Actions"]}>
          {list.data.members.map((m) => {
            const editable = canManage && !m.isCurrentUser && (myRole === "OWNER" || m.role !== "OWNER");
            return (
              <tr key={m.membershipId}>
                <Td className="font-medium">
                  {m.name}
                  {m.isCurrentUser && <span className="ml-2 text-xs text-slate-500">(you)</span>}
                  {m.deactivated && <span className="ml-2"><Badge tone="danger">Deactivated</Badge></span>}
                </Td>
                <Td>{m.email}</Td>
                <Td>
                  {editable ? (
                    <Select aria-label={`Role for ${m.name}`} className="min-w-44" value={m.role} disabled={changeRole.isPending} onChange={(e) => changeRole.mutate({ membershipId: m.membershipId, role: e.target.value as Role })}>
                      {roleOptions.map((r) => (
                        <option key={r.value} value={r.value}>{r.label}</option>
                      ))}
                    </Select>
                  ) : (
                    <Badge tone={m.role === "OWNER" ? "info" : "neutral"}>{ROLE_LABELS_CLIENT[m.role]}</Badge>
                  )}
                </Td>
                <Td>{m.mustChangePassword ? <Badge tone="warning">Temporary</Badge> : <span className="text-slate-500">Set</span>}</Td>
                <Td>
                  <div className="flex flex-wrap gap-2">
                    {canManage && m.canDeactivate && (
                      <Button variant="destructive" disabled={deactivate.isPending} onClick={() => { deactivate.reset(); setDeactivating({ membershipId: m.membershipId, name: m.name }); }}>
                        Deactivate
                      </Button>
                    )}
                    {canManage && m.canReactivate && (
                      <Button variant="secondary" disabled={reactivate.isPending} onClick={() => reactivate.mutate(m.membershipId)}>
                        Reactivate
                      </Button>
                    )}
                    {editable && (
                      <Button variant="destructive" disabled={remove.isPending} onClick={() => { remove.reset(); setRemoving({ membershipId: m.membershipId, name: m.name }); }}>
                        Remove
                      </Button>
                    )}
                  </div>
                </Td>
              </tr>
            );
          })}
        </DataTable>
      )}

      {canManage && (
        <Card title="Add a team member" className="mt-6 max-w-2xl">
          <form onSubmit={submit} noValidate className="space-y-4">
            {add.error && !fields.length && <Alert>{errorText(add.error)}</Alert>}
            {created && (
              <Alert tone="success">
                {created.name} ({created.email}) was added to the team as {ROLE_LABELS_CLIENT[created.role]}. If this is a new person, give them the temporary password you entered through a secure channel, and they must change it at first sign-in. If they already have a TraceStock account, they sign in with their existing password.
              </Alert>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Name" htmlFor="m-name" error={fieldError(fields, "name")}>
                <TextInput id="m-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} invalid={!!fieldError(fields, "name")} />
              </Field>
              <Field label="Email" htmlFor="m-email" hint="If this person already has an account, they keep their password." error={fieldError(fields, "email")}>
                <TextInput id="m-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} invalid={!!fieldError(fields, "email")} />
              </Field>
              <Field label="Role" htmlFor="m-role" error={fieldError(fields, "role")}>
                <Select id="m-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                  {roleOptions.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Temporary password" htmlFor="m-pass" hint="At least 8 characters, with at least one letter and one number. Used only if this person is new to TraceStock." error={fieldError(fields, "temporaryPassword")}>
                <TextInput id="m-pass" type="password" autoComplete="new-password" value={form.temporaryPassword} onChange={(e) => setForm({ ...form, temporaryPassword: e.target.value })} invalid={!!fieldError(fields, "temporaryPassword")} />
              </Field>
            </div>
            <Button type="submit" disabled={add.isPending}>{add.isPending ? "Adding…" : "Add member"}</Button>
          </form>
        </Card>
      )}
    </>
  );
}

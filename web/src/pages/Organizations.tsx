import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../lib/api";
import { useSignOut } from "../lib/session";
import type { Me } from "../lib/types";
import { Alert, Button, Card, Field, PageHeader, TextInput } from "../components/ui";

export function Organizations({ me }: { me: Me }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const signOut = useSignOut();
  const [name, setName] = useState("");

  const create = useMutation({
    mutationFn: () => api<{ organization: { id: string } }>("/orgs", { method: "POST", body: { name } }),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      navigate(`/o/${data.organization.id}/dashboard`);
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    create.mutate();
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <div className="mb-4 flex items-center justify-between">
        <span className="text-sm text-slate-600">Signed in as {me.user.email}</span>
        <button type="button" onClick={() => signOut.mutate()} className="text-sm font-medium text-teal-800 underline">
          Sign out
        </button>
      </div>
      <PageHeader title="Your organizations" description="Each organization has its own products, stock and team. You only see data for organizations you belong to." />

      {me.organizations.length === 0 ? (
        <Alert tone="info">You do not belong to an organization yet. Create one below.</Alert>
      ) : (
        <ul className="mb-8 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-surface">
          {me.organizations.map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-900">{o.name}</p>
                <p className="text-sm text-slate-600">Your role: {o.roleLabel}</p>
              </div>
              <Link
                to={`/o/${o.id}/dashboard`}
                className="shrink-0 rounded-md bg-teal-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-teal-800"
              >
                Open
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Card title="Create a new organization">
        <form onSubmit={submit} className="space-y-4" noValidate>
          {create.error && <Alert>{errorText(create.error)}</Alert>}
          <Field label="Organization name" htmlFor="org-name" hint="You will be its owner.">
            <TextInput id="org-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? "Creating…" : "Create organization"}
          </Button>
        </form>
      </Card>
    </div>
  );
}

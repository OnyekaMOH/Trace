import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../lib/api";
import { Alert, Button, Field, TextInput, fieldError } from "../components/ui";
import { useDocumentTitle } from "../lib/document-title";
import type { ApiFieldError } from "../lib/api";
import { ApiError } from "../lib/api";

export function Register() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: "", email: "", password: "", organizationName: "" });
  useDocumentTitle("Create account");
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const register = useMutation({
    mutationFn: () => api<{ message: string }>("/auth/register", { method: "POST", body: form }),
    onSuccess: async (data) => {
      // The answer is the same whether or not the email already had an account, so the person signs in next.
      queryClient.removeQueries({ queryKey: ["me"] });
      navigate("/login", { replace: true, state: { notice: data.message } });
    },
  });

  const fields: ApiFieldError[] = register.error instanceof ApiError ? register.error.fields : [];

  function submit(e: FormEvent) {
    e.preventDefault();
    register.mutate();
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md">
        <h1 className="text-center text-2xl font-semibold text-slate-900">Create your TraceStock account</h1>
        <p className="mt-1 text-center text-sm text-slate-600">You will be the owner of the organization you create.</p>
        <form onSubmit={submit} noValidate className="mt-6 space-y-4 rounded-lg border border-slate-200 bg-surface p-6 shadow-sm">
          {register.error && <Alert>{errorText(register.error)}</Alert>}
          <Field label="Your name" htmlFor="name" error={fieldError(fields, "name")}>
            <TextInput id="name" autoComplete="name" autoFocus value={form.name} onChange={set("name")} invalid={!!fieldError(fields, "name")} />
          </Field>
          <Field label="Work email" htmlFor="email" hint="Use a Gmail address (for example name@gmail.com). Password reset emails are currently only reliable for Gmail accounts." error={fieldError(fields, "email")}>
            <TextInput id="email" type="email" autoComplete="email" value={form.email} onChange={set("email")} invalid={!!fieldError(fields, "email")} />
          </Field>
          <Field label="Password" htmlFor="password" hint="At least 10 characters, with letters and numbers." error={fieldError(fields, "password")}>
            <TextInput id="password" type="password" autoComplete="new-password" value={form.password} onChange={set("password")} invalid={!!fieldError(fields, "password")} />
          </Field>
          <Field label="Organization name" htmlFor="organizationName" error={fieldError(fields, "organizationName")}>
            <TextInput id="organizationName" value={form.organizationName} onChange={set("organizationName")} invalid={!!fieldError(fields, "organizationName")} />
          </Field>
          <Button type="submit" className="w-full" disabled={register.isPending}>
            {register.isPending ? "Creating account…" : "Create account"}
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-slate-600">
          Already registered?{" "}
          <Link className="font-medium text-teal-800 underline" to="/login">
            Sign in
          </Link>
        </p>
        <p className="mt-2 text-center text-xs text-slate-600">
          <Link className="underline" to="/privacy">Privacy notice</Link>
        </p>
      </div>
    </div>
  );
}

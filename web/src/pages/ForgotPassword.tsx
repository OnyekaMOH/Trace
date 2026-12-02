import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { api, errorText } from "../lib/api";
import { useDocumentTitle } from "../lib/document-title";
import { Alert, Button, Field, TextInput } from "../components/ui";

// Asks for a reset link. The answer is the same whether or not the email has an account.
export function ForgotPassword() {
  useDocumentTitle("Forgot password");
  const [email, setEmail] = useState("");
  const request = useMutation({
    mutationFn: () => api<{ message: string }>("/auth/forgot-password", { method: "POST", body: { email } }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    request.mutate();
  }

  return (
    <div className="flex min-h-screen items-start justify-center bg-slate-50 px-4 py-10 sm:items-center">
      <main className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold text-slate-900">Forgot your password?</h1>
        <p className="mt-1 text-sm text-slate-600">Enter the email for your account. If it exists, we will send a link to choose a new password.</p>
        {request.isSuccess ? (
          <div className="mt-6 space-y-4 rounded-lg border border-slate-200 bg-surface p-6 shadow-sm">
            <Alert tone="info">{request.data.message}</Alert>
            <p className="text-sm text-slate-700">
              <Link to="/login" className="font-medium text-teal-800 underline underline-offset-2">Back to sign in</Link>
            </p>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4 rounded-lg border border-slate-200 bg-surface p-6 shadow-sm" noValidate>
            {request.error && <Alert>{errorText(request.error)}</Alert>}
            <Field label="Email" htmlFor="email">
              <TextInput id="email" type="email" inputMode="email" autoComplete="email" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Button type="submit" className="w-full" disabled={request.isPending}>
              {request.isPending ? "Sending…" : "Send reset link"}
            </Button>
            <p className="text-center text-sm">
              <Link to="/login" className="font-medium text-teal-800 underline underline-offset-2">Back to sign in</Link>
            </p>
          </form>
        )}
      </main>
    </div>
  );
}

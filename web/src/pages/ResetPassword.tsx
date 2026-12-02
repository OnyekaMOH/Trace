import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { api, errorText } from "../lib/api";
import { useDocumentTitle } from "../lib/document-title";
import { Alert, Button, Field, TextInput } from "../components/ui";

// Opened from the link in the reset email. The code in the link is one-time and expires.
export function ResetPassword() {
  useDocumentTitle("Choose a new password");
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const code = params.get("oobCode") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);

  const reset = useMutation({
    mutationFn: () => api<void>("/auth/reset-password", { method: "POST", body: { code, newPassword: password } }),
    onSuccess: () => navigate("/login", { replace: true, state: { notice: "Your password has been changed. Sign in with your new password." } }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 10) return setClientError("Use at least 10 characters.");
    if (password !== confirm) return setClientError("The two passwords do not match.");
    setClientError(null);
    reset.mutate();
  }

  if (!code) {
    return (
      <div className="flex min-h-screen items-start justify-center bg-slate-50 px-4 py-10 sm:items-center">
        <main className="w-full max-w-sm space-y-4 rounded-lg border border-slate-200 bg-surface p-6 shadow-sm">
          <h1 className="text-2xl font-semibold text-slate-900">This link is incomplete</h1>
          <p className="text-sm text-slate-700">Open the link from the reset email exactly as it was sent, or ask for a new one.</p>
          <Link to="/forgot-password" className="font-medium text-teal-800 underline underline-offset-2">Request a new link</Link>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-start justify-center bg-slate-50 px-4 py-10 sm:items-center">
      <main className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold text-slate-900">Choose a new password</h1>
        <p className="mt-1 text-sm text-slate-600">At least 10 characters. Your other signed-in devices will be signed out.</p>
        <form onSubmit={submit} className="mt-6 space-y-4 rounded-lg border border-slate-200 bg-surface p-6 shadow-sm" noValidate>
          {(clientError || reset.error) && <Alert>{clientError ?? errorText(reset.error)}</Alert>}
          <Field label="New password" htmlFor="new-password" hint="At least 10 characters.">
            <TextInput id="new-password" type="password" autoComplete="new-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Field label="Confirm new password" htmlFor="confirm-password">
            <TextInput id="confirm-password" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full" disabled={reset.isPending}>
            {reset.isPending ? "Saving…" : "Save new password"}
          </Button>
        </form>
      </main>
    </div>
  );
}

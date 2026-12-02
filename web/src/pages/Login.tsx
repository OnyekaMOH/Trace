import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import { api, errorText, ApiError } from "../lib/api";
import type { Me } from "../lib/types";
import { Alert, Button, Field, TextInput } from "../components/ui";
import { useDocumentTitle } from "../lib/document-title";

// Small inventory mark used on the sign-in page. Decorative, so it is hidden from screen readers.
function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false" className={className}>
      <rect width="32" height="32" rx="7" fill="currentColor" className="text-teal-700" />
      <path d="M9 11h14M9 16h14M9 21h9" stroke="white" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const from = (location.state as { from?: string } | null)?.from;
  const notice = (location.state as { notice?: string } | null)?.notice;
  useDocumentTitle("Sign in");

  const login = useMutation({
    mutationFn: () => api<{ user: unknown }>("/auth/login", { method: "POST", body: { email, password } }),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: ["me"] });
      const me = await queryClient.fetchQuery({ queryKey: ["me"], queryFn: () => api<Me>("/auth/me") });
      if (from) return navigate(from, { replace: true });
      if (me.organizations.length === 1) return navigate(`/o/${me.organizations[0]!.id}/dashboard`, { replace: true });
      navigate("/orgs", { replace: true });
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    login.mutate();
  }

  return (
    <div className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-2">
      {/* Brand panel: shown beside the form on wide screens, as a short header on phones and tablets. */}
      <aside className="bg-teal-700 px-6 py-8 text-white lg:flex lg:flex-col lg:justify-between lg:px-12 lg:py-16">
        <div className="flex items-center gap-3">
          <BrandMark className="h-9 w-9" />
          <span className="text-lg font-semibold">TraceStock</span>
        </div>
        <div className="mt-8 lg:mt-0">
          <h2 className="text-2xl font-semibold tracking-tight lg:text-4xl lg:leading-tight">Know what you hold, where it is, and who moved it.</h2>
          <ul className="mt-6 hidden space-y-3 text-base text-white lg:block">
            <li>Every receipt, issue, transfer and adjustment is recorded with a name and a time.</li>
            <li>Entries are never edited or deleted. A mistake is fixed with a correction.</li>
            <li>See low-stock products before they run out.</li>
          </ul>
        </div>
        <p className="mt-8 hidden text-sm font-medium text-white lg:block">Fictional demo data only. Not for real customers (yet).</p>
      </aside>

      <main className="flex items-start justify-center px-4 py-10 sm:items-center lg:px-12">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold text-slate-900">Sign in</h1>
          <p className="mt-1 text-sm text-slate-600">Use the email and password for your organization.</p>

          <form onSubmit={submit} className="mt-6 space-y-4 rounded-lg border border-slate-200 bg-surface p-6 shadow-sm" noValidate>
            {notice && <Alert tone="info">{notice}</Alert>}
            {login.error && (
              <Alert>
                {login.error instanceof ApiError && login.error.status === 429 ? login.error.message : errorText(login.error)}
              </Alert>
            )}
            <Field label="Email" htmlFor="email">
              <TextInput id="email" type="email" inputMode="email" autoComplete="email" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <div>
              <Field label="Password" htmlFor="password">
                <div className="relative">
                  <TextInput
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pr-20"
                  />
                  <button
                    type="button"
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute inset-y-0 right-0 mr-1 mt-1 rounded px-3 text-sm font-medium text-teal-800 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </Field>
            </div>
            <Button type="submit" className="w-full" disabled={login.isPending}>
              {login.isPending ? "Signing in…" : "Sign in"}
            </Button>
          </form>

          <p className="mt-3 text-center text-sm">
            <Link className="font-medium text-teal-800 underline underline-offset-2" to="/forgot-password">
              Forgot your password?
            </Link>
          </p>

          <p className="mt-4 text-center text-sm text-slate-700">
            New to TraceStock?{" "}
            <Link className="font-medium text-teal-800 underline underline-offset-2" to="/register">
              Create an account
            </Link>
          </p>
          <p className="mt-2 text-center text-xs">
            <Link className="text-slate-600 underline underline-offset-2" to="/privacy">Privacy notice</Link>
          </p>
        </div>
      </main>
    </div>
  );
}

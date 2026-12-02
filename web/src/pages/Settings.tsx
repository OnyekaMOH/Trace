import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, errorText } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import { useMe } from "../lib/me";
import { getThemePref, setThemePref, type ThemePref } from "../lib/theme";
import { useSignOut } from "../lib/session";
import { ROLE_DESCRIPTIONS } from "../lib/roles";
import type { Role } from "../lib/types";
import { Alert, Button, Card, Field, PageHeader, Spinner, TextInput } from "../components/ui";
import { DevicesCard } from "../components/DevicesCard";

export function Settings() {
  const { orgId, role, allowed } = useOrg();
  const me = useMe();
  const queryClient = useQueryClient();
  const signOut = useSignOut();
  const [theme, setTheme] = useState<ThemePref>(() => getThemePref());

  const org = useQuery({
    queryKey: orgKey(orgId, "organization"),
    queryFn: () => api<{ organization: { id: string; name: string } }>(`/orgs/${orgId}`),
  });
  // null means "not edited yet": show the saved name. Editing stores the new value.
  const [editedName, setEditedName] = useState<string | null>(null);
  const savedName = org.data?.organization.name ?? "";
  const orgName = editedName ?? savedName;
  const setOrgName = setEditedName;

  const saveOrg = useMutation({
    mutationFn: () => api(`/orgs/${orgId}`, { method: "PATCH", body: { name: orgName } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      await queryClient.invalidateQueries({ queryKey: orgKey(orgId, "organization") });
    },
  });

  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [pwMessage, setPwMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const changePassword = useMutation({
    mutationFn: () => api<void>("/auth/change-password", { method: "POST", body: { currentPassword: pw.currentPassword, newPassword: pw.newPassword } }),
    onSuccess: async () => {
      setPw({ currentPassword: "", newPassword: "", confirm: "" });
      setPwMessage({ tone: "success", text: "Password changed. You are still signed in on this device; other devices were signed out." });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (err) => setPwMessage({ tone: "error", text: errorText(err) }),
  });

  function submitPassword(e: FormEvent) {
    e.preventDefault();
    setPwMessage(null);
    if (pw.newPassword !== pw.confirm) {
      setPwMessage({ tone: "error", text: "The new passwords do not match." });
      return;
    }
    changePassword.mutate();
  }

  const myRole = (me.data?.organizations.find((o) => o.id === orgId)?.role ?? role) as Role;

  return (
    <>
      <PageHeader title="Settings" description="Your account and this organization's details." />
      <div className="grid max-w-4xl gap-6">
        <Card title="Your account">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-slate-600">Name</dt><dd className="font-medium">{me.data?.user.name ?? "…"}</dd></div>
            <div><dt className="text-slate-600">Email</dt><dd className="font-medium">{me.data?.user.email ?? "…"}</dd></div>
            <div className="sm:col-span-2"><dt className="text-slate-600">Role in this organization</dt><dd className="font-medium">{myRole}: <span className="font-normal text-slate-700">{ROLE_DESCRIPTIONS[myRole]}</span></dd></div>
          </dl>
        </Card>

        <Card title="Appearance">
          <p className="mb-3 text-sm text-slate-700">Choose how TraceStock looks on this device. System follows your computer's light or dark setting.</p>
          {/* Native radios: arrow keys move the choice and screen readers announce the group. */}
          <fieldset className="inline-flex overflow-hidden rounded-md border border-slate-500">
            <legend className="sr-only">Appearance</legend>
            {(["light", "dark", "system"] as ThemePref[]).map((option) => (
              <label key={option} className="cursor-pointer">
                <input
                  type="radio"
                  name="appearance"
                  value={option}
                  checked={theme === option}
                  onChange={() => {
                    setTheme(option);
                    setThemePref(option);
                  }}
                  className="peer sr-only"
                />
                <span className="block px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 peer-checked:bg-teal-700 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-teal-600">
                  {option === "light" ? "Light" : option === "dark" ? "Dark" : "System"}
                </span>
              </label>
            ))}
          </fieldset>
        </Card>

        <Card title="Change password">
          <form onSubmit={submitPassword} noValidate className="grid gap-4 sm:grid-cols-2">
            {pwMessage && <div className="sm:col-span-2"><Alert tone={pwMessage.tone === "success" ? "success" : "error"}>{pwMessage.text}</Alert></div>}
            <Field label="Current password" htmlFor="cur-pw">
              <TextInput id="cur-pw" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
            </Field>
            <Field label="New password" htmlFor="new-pw" hint="At least 8 characters, with at least one letter and one number.">
              <TextInput id="new-pw" type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
            </Field>
            <Field label="Confirm new password" htmlFor="confirm-pw">
              <TextInput id="confirm-pw" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
            </Field>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={changePassword.isPending || !pw.currentPassword || pw.newPassword.length < 8}>
                {changePassword.isPending ? "Saving…" : "Change password"}
              </Button>
            </div>
          </form>
        </Card>

        <Card title="Organization">
          {org.isPending && <Spinner />}
          {org.error && <Alert>{org.error.message}</Alert>}
          {org.data && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                saveOrg.mutate();
              }}
            >
              {saveOrg.error && <Alert>{saveOrg.error instanceof ApiError ? saveOrg.error.message : errorText(saveOrg.error)}</Alert>}
              <Field label="Organization name" htmlFor="org-name-edit">
                <TextInput id="org-name-edit" value={orgName} disabled={!allowed("org:update")} onChange={(e) => setOrgName(e.target.value)} />
              </Field>
              {allowed("org:update") ? (
                <Button type="submit" disabled={saveOrg.isPending || orgName.trim().length < 2 || orgName === org.data.organization.name}>
                  {saveOrg.isPending ? "Saving…" : "Save organization name"}
                </Button>
              ) : (
                <p className="text-sm text-slate-600">Only owners and administrators can change the organization name.</p>
              )}
            </form>
          )}
        </Card>

        <DevicesCard />

        <Card title="Session">
          <p className="mb-3 text-sm text-slate-700">Signing out ends the session on this device. Sessions also expire automatically after the period set by your administrator.</p>
          <Button variant="secondary" onClick={() => signOut.mutate()} disabled={signOut.isPending}>Sign out</Button>
        </Card>
      </div>
    </>
  );
}

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api, errorText } from "../lib/api";
import { Alert, Badge, Button, Card, Spinner, fmtDateTime } from "./ui";

interface Device {
  id: string;
  createdAt: string;
  expiresAt: string;
  userAgent: string | null;
  ipAddress: string | null;
  current: boolean;
}

// Turns a browser's user-agent text into a short label such as "Chrome on macOS".
// Unknown browsers or systems fall back to a generic label, so nothing is guessed wrongly.
export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return "Unknown device";
  const ua = userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const system = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return system ? `${browser} on ${system}` : browser;
}

// Lists the devices signed in to this account, and lets the person sign one out or sign out all others.
export function DevicesCard() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const devices = useQuery({
    queryKey: ["sessions"],
    queryFn: () => api<{ sessions: Device[] }>("/auth/sessions"),
  });

  const signOutOne = useMutation({
    mutationFn: (device: Device) => api<void>(`/auth/sessions/${device.id}`, { method: "DELETE" }),
    onSuccess: async (_data, device) => {
      if (device.current) {
        // This was the device in use, so the session has ended.
        queryClient.clear();
        navigate("/login", { replace: true });
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["sessions"] });
    },
  });

  const signOutOthers = useMutation({
    mutationFn: () => api<void>("/auth/sessions/revoke-others", { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sessions"] }),
  });

  const list = devices.data?.sessions ?? [];
  const others = list.filter((d) => !d.current);
  const error = signOutOne.error ?? signOutOthers.error;

  return (
    <Card title="Your devices" actions={others.length > 0 ? (
      <Button variant="secondary" onClick={() => signOutOthers.mutate()} disabled={signOutOthers.isPending}>
        {signOutOthers.isPending ? "Signing out…" : "Sign out other devices"}
      </Button>
    ) : undefined}>
      <p className="mb-3 text-sm text-slate-700">These devices are signed in to your account. If you don&apos;t recognise one, sign it out and change your password.</p>
      {error && <div className="mb-3"><Alert>{errorText(error)}</Alert></div>}
      {devices.isPending && <Spinner label="Loading devices" />}
      {devices.error && <Alert>{errorText(devices.error)}</Alert>}
      {devices.data && list.length === 0 && <p className="text-sm text-slate-600">No devices are signed in.</p>}
      {list.length > 0 && (
        <ul aria-label="Signed-in devices" className="divide-y divide-slate-200">
          {list.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                  {describeDevice(d.userAgent)}
                  {d.current && <Badge tone="info">This device</Badge>}
                </p>
                <p className="text-xs text-slate-600">
                  Signed in {fmtDateTime(d.createdAt)}
                  {d.ipAddress ? ` · ${d.ipAddress}` : ""}
                </p>
              </div>
              {!d.current && (
                <Button variant="destructive" onClick={() => signOutOne.mutate(d)} disabled={signOutOne.isPending}>
                  Sign out this device
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

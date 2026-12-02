// A random key for one submission. Uses the browser's random numbers, which also work on plain http addresses.
export function newIdempotencyKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface ApiFieldError {
  path: string;
  message: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: ApiFieldError[];
  readonly details: Record<string, unknown>;

  constructor(status: number, code: string, message: string, fields: ApiFieldError[] = [], details: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.details = details;
  }
}

type Method = "GET" | "POST" | "PATCH" | "DELETE";

// Single entry point for all API calls. Session is a HttpOnly cookie, so the browser sends it
// automatically and JavaScript never sees the token.
export async function api<T>(path: string, options: { method?: Method; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const init: RequestInit = {
    method: options.method ?? "GET",
    credentials: "same-origin",
    headers: { Accept: "application/json", ...options.headers },
  };
  if (options.body !== undefined) {
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }

  let res: Response;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError(0, "NETWORK", "Cannot reach the TraceStock server. Check that it is running and try again.");
  }

  if (res.status === 204) return undefined as T;

  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string; details?: Record<string, unknown> & { fields?: ApiFieldError[] } } } | null)?.error;
    throw new ApiError(
      res.status,
      err?.code ?? "ERROR",
      err?.message ?? "Something went wrong. Please try again.",
      err?.details?.fields ?? [],
      err?.details ?? {},
    );
  }
  return data as T;
}

// Builds a query string, skipping empty values.
export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "" || v === false) continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

// Builds a readable message for a form-level error, including per-field messages.
export function errorText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.fields.length > 0) return `${err.message} ${err.fields.map((f) => f.message).join(" ")}`;
    return err.message;
  }
  return "Something went wrong. Please try again.";
}

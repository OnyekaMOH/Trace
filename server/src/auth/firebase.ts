// Password reset emails and one-time reset links are handled by Firebase Authentication (free plan).
// Account passwords stay in our own database: Firebase only sends the email and checks the one-time code.
// The Firebase password set here is never used for sign-in.
import { randomBytes } from "node:crypto";
import { getConfig } from "../config.js";

const BASE = "https://identitytoolkit.googleapis.com/v1";

export class FirebaseError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "FirebaseError";
  }
}

export function passwordResetEnabled(): boolean {
  return Boolean(getConfig().FIREBASE_WEB_API_KEY);
}

async function call<T>(method: string, body: Record<string, unknown>): Promise<T> {
  const key = getConfig().FIREBASE_WEB_API_KEY;
  if (!key) throw new FirebaseError("NOT_CONFIGURED");
  const res = await fetch(`${BASE}/${method}?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T;
  if (!res.ok) throw new FirebaseError(data.error?.message ?? "UNKNOWN");
  return data;
}

// Sends the reset email. The account must already exist in our database; this creates the matching
// Firebase account first if needed (with a random password nobody knows).
export async function sendPasswordResetEmail(email: string): Promise<void> {
  try {
    await call("accounts:signUp", { email, password: randomBytes(24).toString("base64url"), returnSecureToken: false });
  } catch (err) {
    // EMAIL_EXISTS means the Firebase account is already there, which is what we want.
    if (!(err instanceof FirebaseError && err.code === "EMAIL_EXISTS")) throw err;
  }
  await call("accounts:sendOobCode", { requestType: "PASSWORD_RESET", email });
}

// Checks a one-time reset code and sets a new password on the Firebase account. Returns the email the code was issued for.
export async function consumeResetCode(oobCode: string, newPassword: string): Promise<string> {
  const data = await call<{ email: string }>("accounts:resetPassword", { oobCode, newPassword });
  return data.email;
}

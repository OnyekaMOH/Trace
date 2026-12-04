import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getConfig } from "../config.js";

// Firebase holds the passwords for accounts that have moved over (see auth/password-move.ts).
// Two settings are needed: the service account key (server side) and the Web API key (password checks).
// Without them, Firebase features are off and the app keeps working with database passwords only.

let cachedAuth: Auth | null | undefined;

export function firebaseConfigured(): boolean {
  const config = getConfig();
  return Boolean(config.FIREBASE_SERVICE_ACCOUNT_BASE64 && config.FIREBASE_WEB_API_KEY);
}

function adminAuth(): Auth | null {
  if (cachedAuth !== undefined) return cachedAuth;
  const encoded = getConfig().FIREBASE_SERVICE_ACCOUNT_BASE64;
  if (!encoded) {
    cachedAuth = null;
    return cachedAuth;
  }
  try {
    const serviceAccount: unknown = JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
    const app = getApps()[0] ?? initializeApp({ credential: cert(serviceAccount as never) });
    cachedAuth = getAuth(app);
  } catch {
    // Never log the key or the parsing error: either could contain part of the secret.
    console.error("Firebase: the service account key could not be read.");
    cachedAuth = null;
  }
  return cachedAuth;
}

// Creates the Firebase account for this email, or replaces its password if it already exists.
export async function setFirebasePassword(email: string, password: string): Promise<string> {
  const auth = adminAuth();
  if (!auth) throw new FirebaseUnavailable();
  try {
    const existing = await auth.getUserByEmail(email);
    await auth.updateUser(existing.uid, { password });
    return existing.uid;
  } catch (error) {
    if ((error as { code?: string }).code !== "auth/user-not-found") throw error;
    const created = await auth.createUser({ email, password });
    return created.uid;
  }
}

// Checks an email and password against Firebase. Returns false for a wrong password or an unknown email.
export async function verifyFirebasePassword(email: string, password: string): Promise<boolean> {
  const key = getConfig().FIREBASE_WEB_API_KEY;
  if (!key) throw new FirebaseUnavailable();
  let res: Response;
  try {
    res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: false }),
    });
  } catch {
    throw new FirebaseUnavailable();
  }
  if (res.ok) return true;
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
  const message = data.error?.message ?? "";
  const wrongCredentials = ["INVALID_PASSWORD", "EMAIL_NOT_FOUND", "INVALID_LOGIN_CREDENTIALS", "USER_DISABLED"];
  if (wrongCredentials.some((m) => message.startsWith(m))) return false;
  throw new FirebaseUnavailable();
}

export class FirebaseUnavailable extends Error {
  constructor() {
    super("FIREBASE_UNAVAILABLE");
    this.name = "FirebaseUnavailable";
  }
}

// Asks Firebase to email a password reset link. The link opens Firebase's own reset page, which sets the new
// password in Firebase. When continueUrl is given, that page's Continue button returns the person to it.
export async function sendPasswordResetLink(email: string, continueUrl?: string): Promise<void> {
  const key = getConfig().FIREBASE_WEB_API_KEY;
  if (!key) throw new FirebaseUnavailable();
  let res: Response;
  try {
    res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ requestType: "PASSWORD_RESET", email, ...(continueUrl ? { continueUrl } : {}) }),
    });
  } catch {
    throw new FirebaseUnavailable();
  }
  if (!res.ok) throw new FirebaseUnavailable();
}

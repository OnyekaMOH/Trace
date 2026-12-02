import { beforeEach, vi } from "vitest";

// Replaces the real Firebase connection with an in-memory fake for every test. No network calls are made.
// The fake keeps one password and one Firebase id per email, as Firebase does, and records reset emails sent.
const fakeFirebase = vi.hoisted(() => ({
  passwords: new Map<string, string>(),
  uids: new Map<string, string>(),
  resetEmailsSent: [] as string[],
  reset() {
    this.passwords.clear();
    this.uids.clear();
    this.resetEmailsSent.length = 0;
  },
}));

vi.mock("../src/lib/firebase.js", () => ({
  firebaseConfigured: () => true,
  FirebaseUnavailable: class FirebaseUnavailable extends Error {},
  setFirebasePassword: async (email: string, password: string) => {
    fakeFirebase.passwords.set(email, password);
    if (!fakeFirebase.uids.has(email)) fakeFirebase.uids.set(email, `uid-${fakeFirebase.uids.size + 1}`);
    return fakeFirebase.uids.get(email)!;
  },
  verifyFirebasePassword: async (email: string, password: string) => fakeFirebase.passwords.get(email) === password,
  sendPasswordResetLink: async (email: string) => {
    if (!fakeFirebase.uids.has(email)) throw new Error("no Firebase account for this email");
    fakeFirebase.resetEmailsSent.push(email);
  },
}));

beforeEach(() => {
  fakeFirebase.reset();
});

import { prisma } from "../db.js";
import { hashPassword, verifyPassword } from "./password.js";
import { firebaseConfigured, setFirebasePassword, verifyFirebasePassword } from "../lib/firebase.js";

// One place that decides where an account's password lives.
// - Accounts that have not moved yet keep their password in the database (passwordHash).
// - The first successful sign-in of an unmoved account moves it: the same password is set in Firebase,
//   the database password is cleared, and every later check goes to Firebase.
// - Without Firebase configured (local development only), the database password is used as before.

interface AccountPasswordFields {
  id: string;
  email: string;
  passwordHash: string | null;
  firebaseUid: string | null;
}

// True when the password is correct. Throws FirebaseUnavailable if Firebase is needed but cannot be reached.
export async function checkAccountPassword(user: AccountPasswordFields, password: string): Promise<boolean> {
  if (user.firebaseUid) {
    return verifyFirebasePassword(user.email, password);
  }
  if (!user.passwordHash) return false;
  if (!(await verifyPassword(password, user.passwordHash))) return false;
  if (firebaseConfigured()) {
    const uid = await setFirebasePassword(user.email, password);
    await prisma.user.update({ where: { id: user.id }, data: { firebaseUid: uid, passwordHash: null } });
  }
  return true;
}

// Sets a new password for the account, in Firebase when it is configured, otherwise in the database.
export async function setAccountPassword(user: AccountPasswordFields, password: string): Promise<void> {
  if (firebaseConfigured()) {
    const uid = await setFirebasePassword(user.email, password);
    await prisma.user.update({ where: { id: user.id }, data: { firebaseUid: uid, passwordHash: null } });
    return;
  }
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password) } });
}

// The password fields for a brand-new account, written when it is created.
export async function newAccountPasswordFields(email: string, password: string): Promise<{ firebaseUid: string | null; passwordHash: string | null }> {
  if (firebaseConfigured()) {
    return { firebaseUid: await setFirebasePassword(email, password), passwordHash: null };
  }
  return { firebaseUid: null, passwordHash: await hashPassword(password) };
}

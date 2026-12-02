import { test as setup, expect } from "@playwright/test";
import { PASSWORD, signIn } from "./helpers";

const AUTH_FILE = "e2e/.auth/owner.json";

// Runs once before the other tests: signs in and saves the session cookie for reuse.
setup("sign in once and save the session", async ({ page }) => {
  if (!PASSWORD) throw new Error("Set E2E_DEMO_PASSWORD to the demo owner password printed by pnpm db:seed.");
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.context().storageState({ path: AUTH_FILE });
});

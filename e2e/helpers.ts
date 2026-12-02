import { expect, type Page } from "@playwright/test";

// Demo owner credentials come from the environment (set when running; never stored in the repository).
export const EMAIL = "demo.owner@example.com";
export const PASSWORD = process.env.E2E_DEMO_PASSWORD ?? "";

// The demo organization created by pnpm db:seed. Older demo copies may exist in the same database.
export const DEMO_ORG_NAME = "Uselu Market Supplies (fictional demo)";

// Opens the demo organization from the organization list and waits for its dashboard.
// Matching by name keeps the tests on the seeded demo, even when older demo copies are listed too.
export async function openDemoOrg(page: Page): Promise<string> {
  await page.goto("/orgs");
  await page
    .getByRole("listitem")
    .filter({ hasText: DEMO_ORG_NAME })
    .getByRole("link", { name: "Open" })
    .click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible({ timeout: 15_000 });
  const match = page.url().match(/\/o\/([0-9a-f-]+)\//);
  if (!match) throw new Error("Could not determine organization id from URL");
  return match[1]!;
}

// Signs in through the form and ends on the demo organization's dashboard. Only the setup project and
// the sign-in tests do this: the server limits sign-in attempts, so other tests reuse the saved session.
export async function signIn(page: Page): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /Dashboard|Your organizations/ })).toBeVisible({ timeout: 15_000 });
  if (await page.getByRole("heading", { name: "Your organizations" }).isVisible()) {
    await page
      .getByRole("listitem")
      .filter({ hasText: DEMO_ORG_NAME })
      .getByRole("link", { name: "Open" })
      .click();
  }
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible({ timeout: 15_000 });
}

// Opens the app with the saved session and waits for the demo dashboard.
export async function openApp(page: Page): Promise<void> {
  await openDemoOrg(page);
}

// Returns the demo organization's id (the page ends on its dashboard).
export async function currentOrgId(page: Page): Promise<string> {
  return openDemoOrg(page);
}

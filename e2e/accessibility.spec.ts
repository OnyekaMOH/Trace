import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { currentOrgId, PASSWORD } from "./helpers";

// Automated accessibility checks against WCAG 2.1 Level AA. These catch many problems (labels, contrast,
// structure) but not all: a person must still test with a screen reader and the keyboard.

test.beforeAll(() => {
  if (!PASSWORD) throw new Error("Set E2E_DEMO_PASSWORD to the demo owner password printed by pnpm db:seed.");
});

const PAGES = [
  "dashboard",
  "products",
  "products/new",
  "stock",
  "movements",
  "low-stock",
  "reports",
  "locations",
  "categories",
  "members",
  "audit",
  "login-history",
  "settings",
  "record/receive",
  "record/issue",
];

async function scan(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations.map((v) => `${v.id} (${v.nodes.length} place${v.nodes.length === 1 ? "" : "s"}): ${v.help}`);
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} mode`, () => {
    test.use({ colorScheme: scheme });

    test("forgot-password page", async ({ page }) => {
      await page.goto("/forgot-password");
      await expect(page.getByRole("heading", { name: "Forgot your password?" })).toBeVisible();
      expect(await scan(page)).toEqual([]);
    });

    test("privacy notice", async ({ page }) => {
      await page.goto("/privacy");
      await expect(page.getByRole("heading", { name: "Privacy notice" })).toBeVisible();
      expect(await scan(page)).toEqual([]);
    });

    test("sign-in page", async ({ page }) => {
      await page.goto("/login");
      await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
      expect(await scan(page)).toEqual([]);
    });

    for (const path of PAGES) {
      test(`${path}`, async ({ page }) => {
        const orgId = await currentOrgId(page);
        await page.goto(`/o/${orgId}/${path}`);
        await expect(page.locator("h1").first()).toBeVisible();
        expect(await scan(page)).toEqual([]);
      });
    }
  });
}

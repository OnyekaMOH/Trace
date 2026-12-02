import { test, expect, type Page } from "@playwright/test";
import { PASSWORD, currentOrgId, openApp, signIn } from "./helpers";

test.beforeAll(() => {
  if (!PASSWORD) throw new Error("Set E2E_DEMO_PASSWORD to the demo owner password printed by pnpm db:seed.");
});

// The product field is a searchable picker: type part of the name, then click the matching product.
async function pickProduct(page: Page, search: string, optionName: RegExp): Promise<void> {
  await page.getByRole("combobox", { name: "Product" }).fill(search);
  await page.getByRole("option", { name: optionName }).click();
}

test.describe("with the saved session", () => {
  test("sign in shows the dashboard with live metrics", async ({ page }) => {
    await openApp(page);
    await expect(page.getByText("Active products", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Needs reordering" })).toBeVisible();
  });

  test("product search and detail show stock by location", async ({ page }) => {
    await openApp(page);
    await page.getByRole("link", { name: "Products", exact: true }).click();
    await page.getByLabel("Search by name, SKU or barcode").fill("GLV");
    await page.getByRole("search").getByRole("button", { name: "Search" }).click();
    await page.getByRole("link", { name: /Disposable gloves/ }).click();
    await expect(page.getByRole("heading", { name: /Disposable gloves/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Stock by location" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recent movements" })).toBeVisible();
  });

  test("issuing more than is available is refused with a clear message", async ({ page }) => {
    await openApp(page);
    const orgId = await currentOrgId(page);
    await page.goto(`/o/${orgId}/record/issue`);
    await pickProduct(page, "gloves", /Disposable gloves, medium/);
    await page.getByLabel("Location", { exact: true }).selectOption({ label: "Ring Road warehouse (RRW)" });
    await page.getByLabel("Quantity").fill("999999");
    await page.getByRole("button", { name: "Record issue" }).click();
    await expect(page.getByText(/Not enough stock/)).toBeVisible();
  });

  test("a valid issue is recorded and appears in movement history", async ({ page }) => {
    await openApp(page);
    const orgId = await currentOrgId(page);
    // Receive one unit first, so the demo stock never runs out when this test runs again and again.
    await page.goto(`/o/${orgId}/record/receive`);
    await pickProduct(page, "disinfectant", /Pine disinfectant floor cleaner 750 ml/);
    await page.getByLabel("Location", { exact: true }).selectOption({ label: "Ring Road warehouse (RRW)" });
    await page.getByLabel("Quantity").fill("1");
    await page.getByRole("button", { name: "Record receipt" }).click();
    await expect(page.getByText(/Recorded: Received/)).toBeVisible();

    await page.goto(`/o/${orgId}/record/issue`);
    await pickProduct(page, "disinfectant", /Pine disinfectant floor cleaner 750 ml/);
    await page.getByLabel("Location", { exact: true }).selectOption({ label: "Ring Road warehouse (RRW)" });
    await page.getByLabel("Quantity").fill("1");
    const ref = `E2E-REF-${Date.now()}`;
    await page.getByLabel("Reference (optional)").fill(ref);
    await page.getByRole("button", { name: "Record issue" }).click();
    await expect(page.getByText(/Recorded: Issued/)).toBeVisible();

    await page.goto(`/o/${orgId}/movements?q=${ref}`);
    await expect(page.getByText(ref, { exact: true })).toBeVisible();
  });

  test("low-stock page lists products under threshold", async ({ page }) => {
    await openApp(page);
    await page.getByRole("link", { name: "Low stock", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Low stock" })).toBeVisible();
    await expect(page.getByText("Disposable gloves, medium")).toBeVisible();
  });
});

// These two tests need their own sign-in, so they start without the saved session.
test.describe("sign-in and sign-out (fresh browser session)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("signing in reaches the dashboard", async ({ page }) => {
    await signIn(page);
    await expect(page.getByText("Active products", { exact: true })).toBeVisible();
  });

  test("sign out returns to the sign-in page and blocks the dashboard", async ({ page }) => {
    await signIn(page);
    await page.getByRole("button", { name: "Sign out" }).first().click();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible({ timeout: 15_000 });
    await page.goto("/o/" + "00000000-0000-4000-8000-000000000000" + "/dashboard");
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible({ timeout: 15_000 });
  });
});

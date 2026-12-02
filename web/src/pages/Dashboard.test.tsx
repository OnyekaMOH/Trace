import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import { Dashboard } from "./Dashboard";
import { mockApi, renderWithQuery } from "../test/render";

const DASHBOARD = {
  metrics: { activeProducts: 5, lowStockProducts: 2, activeLocations: 2, totalUnitsOnHand: 115, movementsLast7Days: 1 },
  lowStock: [{ productId: "p1", sku: "STP-01", name: "Stapler", unitOfMeasure: "each", onHand: 4, reorderThreshold: 5 }],
  recentMovements: [],
};

function renderDashboard() {
  mockApi(() => DASHBOARD);
  return renderWithQuery(
    <MemoryRouter initialEntries={["/o/org-1/dashboard"]}>
      <Routes>
        <Route path="/o/:orgId" element={<Outlet context={{ orgId: "org-1", role: "OWNER" }} />}>
          <Route path="dashboard" element={<Dashboard />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("Dashboard", () => {
  it("renders the metric list with valid structure (only div, dt and dd, no links nested inside)", async () => {
    const { container } = renderDashboard();
    await waitFor(() => expect(screen.getByText("Active products")).toBeTruthy());
    const dl = container.querySelector("dl");
    expect(dl).not.toBeNull();
    for (const child of Array.from(dl!.children)) expect(child.tagName).toBe("DIV");
    for (const card of Array.from(dl!.children)) {
      for (const child of Array.from(card.children)) expect(["DT", "DD", "A"]).toContain(child.tagName);
    }
    expect(dl!.querySelector("a dt")).toBeNull();
    expect(dl!.querySelector("a dd")).toBeNull();
  });

  it("gives each metric card an accessible link to its page", async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByRole("link", { name: "Active products: 5" })).toBeTruthy());
    expect(screen.getByRole("link", { name: "Low-stock products: 2" }).getAttribute("href")).toBe("/o/org-1/low-stock");
  });
});

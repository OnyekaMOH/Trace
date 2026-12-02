import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProductPicker } from "./ProductPicker";
import { mockApi, renderWithQuery } from "../test/render";

const PRODUCTS = [
  { id: "p-nit", name: "Disposable gloves, medium", sku: "GLV-NIT", onHand: 5, unitOfMeasure: "box" },
  { id: "p-vin", name: "Disposable gloves, large", sku: "GLV-VIN", onHand: 9, unitOfMeasure: "box" },
  { id: "p-sta", name: "Stapler", sku: "STP-01", onHand: 4, unitOfMeasure: "each" },
];

// Answers the product search from the fixture list, filtering by the q parameter like the server does.
function serve() {
  mockApi((_method, url) => {
    const parsed = new URL(url, "http://test.local");
    const single = parsed.pathname.match(/\/products\/([^/]+)$/);
    if (single) return { product: PRODUCTS.find((p) => p.id === single[1]) };
    const q = (parsed.searchParams.get("q") ?? "").toLowerCase();
    const products = PRODUCTS.filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
    return { products, pagination: { page: 1, pageSize: 20, total: products.length, totalPages: 1 } };
  });
}

function Harness({ onChange, initial = "" }: { onChange: (id: string) => void; initial?: string }) {
  return <ProductPicker id="picker" orgId="org-1" value={initial} onChange={onChange} />;
}

describe("ProductPicker", () => {
  it("searches the server and lists matching products, not just a first page", async () => {
    serve();
    const user = userEvent.setup();
    renderWithQuery(<Harness onChange={() => undefined} />);
    await user.type(screen.getByRole("combobox"), "glove");
    // Focusing the box first shows every product; the search for "glove" then replaces that list.
    // Wait until the "glove" search replaces the full list, then check its results.
    await waitFor(() => expect(screen.queryByRole("option", { name: /Stapler/ })).toBeNull());
    expect(await screen.findByRole("option", { name: /Disposable gloves, medium/ })).toBeTruthy();
    expect(screen.getByRole("option", { name: /Disposable gloves, large/ })).toBeTruthy();
  });

  it("chooses the highlighted product with the keyboard", async () => {
    serve();
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithQuery(<Harness onChange={onChange} />);
    await user.type(screen.getByRole("combobox"), "glove");
    await waitFor(() => expect(screen.getByRole("option", { name: /Disposable gloves, large/ })).toBeTruthy());
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onChange).toHaveBeenCalledWith("p-vin");
  });

  it("chooses a product with a mouse click", async () => {
    serve();
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithQuery(<Harness onChange={onChange} />);
    await user.type(screen.getByRole("combobox"), "stap");
    await user.click(await screen.findByRole("option", { name: /Stapler/ }));
    expect(onChange).toHaveBeenCalledWith("p-sta");
  });

  it("closes on Escape and says when nothing matches", async () => {
    serve();
    const user = userEvent.setup();
    renderWithQuery(<Harness onChange={() => undefined} />);
    const box = screen.getByRole("combobox");
    await user.type(box, "zzz");
    expect(await screen.findByText(/No products match/)).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(box.getAttribute("aria-expanded")).toBe("false");
  });

  it("shows the name of the product already selected", async () => {
    serve();
    renderWithQuery(<Harness onChange={() => undefined} initial="p-sta" />);
    await waitFor(() => expect((screen.getByRole("combobox") as HTMLInputElement).value).toBe("Stapler (STP-01)"));
  });
});

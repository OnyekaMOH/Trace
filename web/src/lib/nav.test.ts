import { describe, expect, it, vi } from "vitest";
import type { NavigateFunction } from "react-router-dom";
import { goBack } from "./nav";

describe("goBack", () => {
  it("goes back one page when there is in-app history", () => {
    window.history.replaceState({ idx: 3 }, "", "/o/1/products/new");
    const navigate = vi.fn() as unknown as NavigateFunction;
    goBack(navigate, "/o/1/products");
    expect(navigate).toHaveBeenCalledWith(-1);
  });

  it("uses the fallback for a page opened directly, with no history", () => {
    window.history.replaceState(null, "", "/o/1/products/new");
    const navigate = vi.fn() as unknown as NavigateFunction;
    goBack(navigate, "/o/1/products");
    expect(navigate).toHaveBeenCalledWith("/o/1/products");
  });
});

import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { useDocumentTitle } from "./document-title";

function Page({ title }: { title?: string }) {
  useDocumentTitle(title);
  return null;
}

describe("useDocumentTitle", () => {
  it("sets the page title with the app name", () => {
    render(<Page title="Products" />);
    expect(document.title).toBe("Products · TraceStock");
  });

  it("falls back to the app name when there is no page title", () => {
    render(<Page />);
    expect(document.title).toBe("TraceStock");
  });
});

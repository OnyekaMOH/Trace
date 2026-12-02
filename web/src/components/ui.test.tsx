import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConfirmDialog, Field, TextInput } from "./ui";
import { renderWithQuery } from "../test/render";

describe("Field", () => {
  it("links the hint to the input so screen readers announce it", () => {
    renderWithQuery(
      <Field label="Quantity" htmlFor="qty" hint="Whole number greater than zero.">
        <TextInput id="qty" type="number" />
      </Field>,
    );
    const input = screen.getByRole("spinbutton", { name: "Quantity" });
    expect(input.getAttribute("aria-describedby")).toBe("qty-hint");
    expect(screen.getByText("Whole number greater than zero.").id).toBe("qty-hint");
  });

  it("replaces the hint with an alert error and links the input to it", () => {
    renderWithQuery(
      <Field label="Quantity" htmlFor="qty" hint="Whole number greater than zero." error="Enter a whole number.">
        <TextInput id="qty" invalid />
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Quantity" });
    expect(input.getAttribute("aria-describedby")).toBe("qty-error");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toBe("Enter a whole number.");
    expect(screen.queryByText("Whole number greater than zero.")).toBeNull();
  });

  it("keeps an explicit aria-describedby when one is given", () => {
    renderWithQuery(
      <Field label="Name" htmlFor="name" hint="Shown to others.">
        <TextInput id="name" aria-describedby="custom" />
      </Field>,
    );
    expect(screen.getByRole("textbox", { name: "Name" }).getAttribute("aria-describedby")).toBe("custom");
  });
});

describe("ConfirmDialog", () => {
  it("shows the title, message and error, and puts Cancel first so it gets initial focus", () => {
    renderWithQuery(
      <ConfirmDialog
        open
        title="Delete category?"
        message="This cannot be undone."
        confirmLabel="Delete category"
        error="Could not delete."
        onConfirm={() => undefined}
        onCancel={() => undefined}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: "Delete category?" });
    expect(dialog.textContent).toContain("This cannot be undone.");
    expect(screen.getByRole("alert").textContent).toBe("Could not delete.");
    const buttons = screen.getAllByRole("button").map((b) => b.textContent);
    expect(buttons).toEqual(["Cancel", "Delete category"]);
  });

  it("calls onConfirm and onCancel from the matching buttons", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    renderWithQuery(
      <ConfirmDialog open title="Remove?" message="Sure?" confirmLabel="Remove" onConfirm={onConfirm} onCancel={onCancel} />,
    );
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("disables both buttons while the action is pending", () => {
    renderWithQuery(
      <ConfirmDialog open pending title="Remove?" message="Sure?" confirmLabel="Remove" onConfirm={() => undefined} onCancel={() => undefined} />,
    );
    expect((screen.getByRole("button", { name: "Working…" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

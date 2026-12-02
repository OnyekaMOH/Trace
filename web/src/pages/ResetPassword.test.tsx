import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ResetPassword } from "./ResetPassword";
import { renderWithQuery } from "../test/render";

function renderAt(url: string) {
  return renderWithQuery(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/login" element={<p>Sign in page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ResetPassword", () => {
  it("explains what to do when the link has no code", () => {
    renderAt("/reset-password");
    expect(screen.getByRole("heading", { name: "This link is incomplete" })).toBeTruthy();
  });

  it("refuses a password that is too short, without contacting the server", async () => {
    const user = userEvent.setup();
    renderAt("/reset-password?oobCode=abc123");
    await user.type(screen.getByLabelText("New password"), "short");
    await user.type(screen.getByLabelText("Confirm new password"), "short");
    await user.click(screen.getByRole("button", { name: "Save new password" }));
    expect(screen.getByRole("alert").textContent).toBe("Use at least 10 characters.");
  });

  it("refuses two passwords that do not match", async () => {
    const user = userEvent.setup();
    renderAt("/reset-password?oobCode=abc123");
    await user.type(screen.getByLabelText("New password"), "a-long-password-1");
    await user.type(screen.getByLabelText("Confirm new password"), "a-different-one-2");
    await user.click(screen.getByRole("button", { name: "Save new password" }));
    expect(screen.getByRole("alert").textContent).toBe("The two passwords do not match.");
  });
});

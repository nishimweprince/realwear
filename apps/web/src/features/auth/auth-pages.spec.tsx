import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import { AcceptInvitationPage } from "./accept-invitation-page";
import { ForgotPasswordPage } from "./forgot-password-page";

afterEach(() => vi.restoreAllMocks());

describe("public auth pages", () => {
  it("shows the same generic recovery success after submission", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({
      data: {
        message:
          "If the account is eligible, password reset instructions have been sent.",
      },
    });
    render(
      <MemoryRouter initialEntries={["/forgot-password?workspace=northstar"]}>
        <ForgotPasswordPage />
      </MemoryRouter>,
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: "Email address" }),
      "unknown@example.test",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Send reset instructions" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Check your email" }),
    ).toBeVisible();
    expect(screen.getByText(/if the account is eligible/i)).toBeVisible();
    expect(post).toHaveBeenCalledWith("/auth/password/forgot", {
      organizationSlug: "northstar",
      email: "unknown@example.test",
    });
  });

  it("renders the explicit expired invitation lifecycle state", async () => {
    window.history.replaceState(
      null,
      "",
      "/accept-invitation#token=expired-invitation-token-value",
    );
    vi.spyOn(api, "post").mockResolvedValue({ data: { state: "expired" } });
    render(
      <MemoryRouter initialEntries={["/accept-invitation"]}>
        <AcceptInvitationPage />
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(screen.getByText("This invitation cannot be used")).toBeVisible(),
    );
    expect(screen.getByText(/invitation is expired/i)).toBeVisible();
    expect(window.location.hash).toBe("");
  });
});

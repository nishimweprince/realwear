import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DatePicker } from "./date-picker";

describe("DatePicker", () => {
  it("navigates with abbreviated month and year selects limited by min and max", async () => {
    const user = userEvent.setup();
    render(
      <DatePicker
        value="2024-08-15"
        onValueChange={vi.fn()}
        min="2023-03-10"
        max="2024-08-20"
        ariaLabel="Event date"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Event date" }));

    await user.click(screen.getByRole("combobox", { name: "Choose the Year" }));
    expect(screen.getByRole("option", { name: "2023" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "2024" })).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: "2022" }),
    ).not.toBeInTheDocument();
    await user.keyboard("{Escape}");

    await user.click(
      screen.getByRole("combobox", { name: "Choose the Month" }),
    );
    expect(screen.getByRole("option", { name: "Aug" })).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: "August" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Aug" })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("option", { name: "Sep" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await user.keyboard("{Escape}");

    expect(
      screen.getByRole("button", { name: /August 20th, 2024/i }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: /August 21st, 2024/i }),
    ).toBeDisabled();
  });
});

import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { AgendaField } from "./agenda-field";

function Field() {
  const [value, setValue] = useState("");
  return <AgendaField value={value} onChange={setValue} />;
}

describe("AgendaField", () => {
  it("is required, counts input, and identifies whitespace-only content", () => {
    render(<Field />);
    const agenda = screen.getByRole("textbox", { name: "Consultation agenda" });
    expect(agenda).toBeRequired();
    expect(agenda).toHaveAttribute("maxlength", "500");
    fireEvent.change(agenda, { target: { value: "   " } });
    expect(agenda).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.getByText("Enter a meaningful agenda, not spaces."),
    ).toBeVisible();
    expect(screen.getByText("3/500")).toBeVisible();
    fireEvent.change(agenda, { target: { value: "Inspect pump seal" } });
    expect(agenda).toHaveAttribute("aria-invalid", "false");
    expect(screen.getByText("17/500")).toBeVisible();
  });
});

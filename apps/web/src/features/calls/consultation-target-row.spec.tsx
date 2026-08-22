import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ConsultationTarget } from "../../api/types";
import { ConsultationTargetRow } from "./calls-page";

const person: ConsultationTarget = {
  key: "contact:person-1",
  sourceType: "contact",
  sourceId: "person-1",
  targetType: "person",
  displayName: "Jordan Lee",
  detail: "2 routes · 1 online",
  availability: "online",
  selectable: true,
  unavailableReason: null,
  routes: [
    {
      type: "user",
      id: "user-1",
      label: "Jordan Lee · Portal",
      availability: "available",
      recommended: true,
    },
    {
      type: "device",
      id: "device-1",
      label: "Jordan's Navigator",
      availability: "online",
      recommended: false,
    },
  ],
};

describe("ConsultationTargetRow", () => {
  it("shows one logical person and lets the caller choose delivery routes", () => {
    const toggle = vi.fn();
    const toggleRoute = vi.fn();
    render(
      <ConsultationTargetRow
        target={person}
        selection={{ key: person.key }}
        onToggle={toggle}
        onToggleRoute={toggleRoute}
      />,
    );

    expect(screen.getByText("Jordan Lee")).toBeInTheDocument();
    expect(screen.getByLabelText(/Jordan Lee · Portal/)).toBeChecked();
    expect(screen.getByLabelText(/Jordan's Navigator/)).toBeChecked();
    fireEvent.click(screen.getByLabelText(/Jordan's Navigator/));
    expect(toggleRoute).toHaveBeenCalledWith("device-1");
  });

  it("keeps unavailable and self targets visible but disabled with a reason", () => {
    const toggle = vi.fn();
    render(
      <ConsultationTargetRow
        target={{
          ...person,
          availability: "unavailable",
          selectable: false,
          unavailableReason: "This is the current host",
          routes: [],
        }}
        onToggle={toggle}
        onToggleRoute={vi.fn()}
      />,
    );

    expect(screen.getByText("This is the current host")).toBeInTheDocument();
    expect(screen.getByRole("button")).toBeDisabled();
    fireEvent.click(screen.getByRole("button"));
    expect(toggle).not.toHaveBeenCalled();
  });

  it("keeps another device on the host's assigned person selectable", () => {
    const toggle = vi.fn();
    render(
      <ConsultationTargetRow
        target={{
          ...person,
          detail: "1 other route · 1 online",
          routes: [
            {
              type: "device",
              id: "device-2",
              label: "Jordan's separate Navigator",
              availability: "online",
              recommended: true,
            },
          ],
        }}
        onToggle={toggle}
        onToggleRoute={vi.fn()}
      />,
    );

    expect(screen.getByText("1 other route · 1 online")).toBeVisible();
    expect(screen.queryByText("Jordan Lee · Portal")).toBeNull();
    const target = screen.getByRole("button");
    expect(target).toBeEnabled();
    fireEvent.click(target);
    expect(toggle).toHaveBeenCalledOnce();
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ActivityChart } from "./activity-chart";
import { HorizontalBarChart } from "./horizontal-bar-chart";

describe("FIELDLINE charts", () => {
  it("renders a named, keyboard-focusable single-point activity chart with exact values", async () => {
    render(
      <ActivityChart
        rows={[{ date: "2026-08-24", started: 1, completed: 0, failed: 0 }]}
      />,
    );
    expect(
      await screen.findByRole("img", {
        name: "Consultations started, completed, and failed over time",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("View exact daily values")).toBeInTheDocument();
    expect(screen.getByText("2026-08-24")).toBeInTheDocument();
  });

  it("provides an intentional empty state instead of an empty SVG", () => {
    render(<ActivityChart rows={[]} />);
    expect(
      screen.getByText("No consultation activity in this range"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("retains long labels and large exact values outside the chart surface", async () => {
    render(
      <HorizontalBarChart
        ariaLabel="Device availability"
        rows={[
          {
            key: "available",
            label: "Provisioned field devices available for immediate response",
            value: 987654,
            color: "#4f8795",
          },
          { key: "offline", label: "Offline", value: 0, color: "#a8742a" },
        ]}
      />,
    );
    expect(
      await screen.findByRole("img", { name: "Device availability" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(
        "Provisioned field devices available for immediate response",
      ),
    ).toHaveLength(2);
    expect(screen.getByText("987654")).toBeInTheDocument();
  });
});

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeviceRingBanner } from "./device-ring-banner";

const { respondToRing, context } = vi.hoisted(() => ({
  respondToRing: vi.fn(),
  context: {
    status: "online" as const,
    ring: null as null | {
      callId: string;
      callerUserId: string | null;
      callerDeviceId: string | null;
      callerName: string;
      agenda: string;
      mode: "audio" | "video";
      recordingMode: "off" | "screenshots" | "full";
      expiresInSeconds: number;
      expiresAt: string;
    },
  },
}));

vi.mock("../device-gateway/device-gateway-context", () => ({
  useDeviceGateway: () => ({
    ...context,
    connect: vi.fn(),
    disconnect: vi.fn(),
    respondToRing,
  }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-08-21T12:00:00.000Z"));
  respondToRing.mockReset();
  respondToRing.mockResolvedValue(undefined);
  context.ring = {
    callId: "call-1",
    callerUserId: "user-1",
    callerDeviceId: null,
    callerName: "Field Operator",
    agenda: "Inspect hydraulic pressure",
    mode: "video",
    recordingMode: "off",
    expiresInSeconds: 5,
    expiresAt: "2026-08-21T12:00:05.000Z",
  };
});

afterEach(() => vi.useRealTimers());

describe("DeviceRingBanner", () => {
  it("shows a live countdown and wires accept and decline", async () => {
    const { rerender } = render(<DeviceRingBanner />);
    expect(screen.getByText("Inspect hydraulic pressure")).toBeVisible();
    expect(screen.getByText(/Field Operator/)).toBeVisible();
    expect(screen.getByRole("timer")).toHaveTextContent("0:05");
    fireEvent.click(screen.getByRole("button", { name: "Accept & prepare" }));
    await act(async () => Promise.resolve());
    expect(respondToRing).toHaveBeenCalledWith("accept");

    rerender(<DeviceRingBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    await act(async () => Promise.resolve());
    expect(respondToRing).toHaveBeenCalledWith("decline");
  });

  it("disappears when the countdown reaches zero", () => {
    render(<DeviceRingBanner />);
    act(() => vi.advanceTimersByTime(5_000));
    expect(
      screen.queryByLabelText("Incoming consultation call"),
    ).not.toBeInTheDocument();
  });
});

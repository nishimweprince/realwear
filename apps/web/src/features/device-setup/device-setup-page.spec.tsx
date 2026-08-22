import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDeviceSessionStore } from "../../stores/device-session-store";
import { DeviceSetupPage } from "./device-setup-page";

const { post, connect, disconnect } = vi.hoisted(() => ({
  post: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
}));
vi.mock("../../api/client", () => ({
  publicApi: { post },
  apiErrorMessage: () => "This setup link is invalid",
}));
vi.mock("../device-gateway/device-gateway-context", () => ({
  useDeviceGateway: () => ({
    status: "idle",
    ring: null,
    respondToRing: vi.fn(),
    connect,
    disconnect,
  }),
}));

const invitation = {
  organizationName: "Northstar Energy",
  deviceId: "33333333-3333-4333-8333-333333333333",
  label: "Bay 3 Headset",
  type: "web" as const,
  internalId: "NORTHS-0042",
  identifier: "bay-3-headset",
  status: "unprovisioned" as const,
  alreadyPaired: false,
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  capabilities: ["call"],
};

function renderPage(token = "selector.secret") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/device-setup?t=${token}`]}>
        <Routes>
          <Route path="/device-setup" element={<DeviceSetupPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  post.mockReset();
  connect.mockReset();
  disconnect.mockReset();
  useDeviceSessionStore.getState().reset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("DeviceSetupPage", () => {
  it("shows the resolved device, its internal ID, and detected hardware", async () => {
    post.mockResolvedValue({ data: invitation });

    renderPage();

    expect(await screen.findByText("NORTHS-0042")).toBeInTheDocument();
    expect(screen.getByText("Northstar Energy")).toBeInTheDocument();
    expect(screen.getByLabelText("Device name")).toHaveValue("Bay 3 Headset");
    expect(screen.getByLabelText("Device identifier")).toHaveValue(
      "bay-3-headset",
    );
    await waitFor(() =>
      expect(screen.getByText("Detected hardware")).toBeInTheDocument(),
    );
  });

  it("claims with the operator's own identifier and persists the credential", async () => {
    post.mockImplementation((url: string) => {
      if (url.endsWith("/resolve"))
        return Promise.resolve({ data: invitation });
      if (url.endsWith("/claim"))
        return Promise.resolve({
          data: {
            device: {
              id: invitation.deviceId,
              label: "Bay 3 Headset",
              internalId: "NORTHS-0042",
              identifier: "ASSET-99",
              organizationId: "org-1",
            },
            credential: "secret-credential",
            accessToken: "access-token",
            expiresAt: new Date().toISOString(),
          },
        });
      return Promise.resolve({ data: {} });
    });

    renderPage();
    const identifier = await screen.findByLabelText("Device identifier");
    await userEvent.clear(identifier);
    await userEvent.type(identifier, "ASSET-99");
    await userEvent.click(
      screen.getByRole("button", { name: /enroll this device/i }),
    );

    expect(
      await screen.findByText("This device is enrolled"),
    ).toBeInTheDocument();
    const claimCall = post.mock.calls.find(([url]) =>
      String(url).endsWith("/claim"),
    );
    expect(claimCall?.[1]).toMatchObject({
      token: "selector.secret",
      identifier: "ASSET-99",
    });
    expect(
      JSON.parse(window.localStorage.getItem("fieldline.device") ?? "{}"),
    ).toMatchObject({
      deviceId: invitation.deviceId,
      credential: "secret-credential",
      internalId: "NORTHS-0042",
    });
    expect(connect).toHaveBeenCalledOnce();

    act(() => {
      useDeviceSessionStore.getState().setActiveCall("call-1", "video");
      useDeviceSessionStore.getState().handleCallEnded({
        callId: "call-1",
        status: "ended",
        endReason: "host_ended",
        endedAt: "2026-08-22T06:34:52.000Z",
      });
    });
    expect(screen.getByText("Call released")).toBeVisible();
    expect(screen.getByText("Ended by the host")).toBeVisible();
    expect(
      screen.getByText("This device is ready for another consultation."),
    ).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", {
        name: "Dismiss ended consultation notice",
      }),
    );
    expect(screen.queryByText("Call released")).not.toBeInTheDocument();
  });

  it("explains itself when opened without a token", async () => {
    renderPage("");

    expect(
      await screen.findByText("This page needs a setup link"),
    ).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("surfaces a rejected setup link", async () => {
    post.mockRejectedValue(new Error("invalid"));

    renderPage();

    expect(
      await screen.findByText("This setup link cannot be used"),
    ).toBeInTheDocument();
  });
});

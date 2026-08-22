import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  CallParticipant,
  ControlGrant,
  SessionUser,
} from "../../api/types";
import { useSessionStore } from "../../stores/session-store";
import { AuthContext } from "../auth/auth-context";
import { ControlCustodyPanel } from "./control-custody-panel";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../../api/client", () => ({
  api: { get, post: vi.fn() },
  apiErrorMessage: () => "Request failed",
}));

const user: SessionUser = {
  id: "11111111-1111-4111-8111-111111111111",
  organizationId: "22222222-2222-4222-8222-222222222222",
  organizationName: "Northstar",
  organizationSlug: "northstar",
  email: "admin@example.test",
  firstName: "Avery",
  lastName: "Morgan",
  roles: ["OrgAdmin"],
  permissions: ["call.control"],
};

const participant: CallParticipant = {
  id: "participant-1",
  participantType: "device",
  userId: null,
  deviceId: "33333333-3333-4333-8333-333333333333",
  contactId: null,
  joinedAt: new Date().toISOString(),
  leftAt: null,
  role: "participant",
  displayName: "Navigator HMT-1",
  mediaIdentity: "device:33333333-3333-4333-8333-333333333333",
  mediaParticipantSid: null,
};

describe("ControlCustodyPanel", () => {
  it("shows requested custody as wearer-gated and keeps controls disabled", async () => {
    const grant: ControlGrant = {
      id: "grant-1",
      callId: "call-1",
      deviceId: participant.deviceId!,
      holderUserId: user.id,
      holderName: "Avery Morgan",
      deviceLabel: participant.displayName,
      status: "requested",
      requestedActions: ["zoom", "torch", "capture"],
      grantedActions: [],
      requestedAt: new Date().toISOString(),
      grantedAt: null,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      releasedAt: null,
      releaseReason: null,
      lastIssuedSequence: 0,
      lastExecutedSequence: 0,
    };
    get.mockResolvedValue({ data: [grant] });
    useSessionStore.getState().setSession("token", user);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <AuthContext.Provider
        value={{
          initializing: false,
          user,
          login: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <QueryClientProvider client={queryClient}>
          <ControlCustodyPanel
            callId="call-1"
            participants={[participant]}
            onCapture={vi.fn()}
          />
        </QueryClientProvider>
      </AuthContext.Provider>,
    );

    expect(
      await screen.findByText(
        /requested control; the wearer has not granted it/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/waiting for the wearer to grant control by voice/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Zoom in" }),
    ).not.toBeInTheDocument();
  });

  it("disables camera actions once a held grant has locally lapsed, before the next poll", async () => {
    const grant: ControlGrant = {
      id: "grant-2",
      callId: "call-1",
      deviceId: participant.deviceId!,
      holderUserId: user.id,
      holderName: "Avery Morgan",
      deviceLabel: participant.displayName,
      status: "active",
      requestedActions: ["zoom", "torch", "capture"],
      grantedActions: ["zoom", "torch", "capture"],
      requestedAt: new Date().toISOString(),
      grantedAt: new Date().toISOString(),
      // Already in the past — the grant is stale even though this stale
      // response is still what the panel currently has.
      expiresAt: new Date(Date.now() - 1_000).toISOString(),
      releasedAt: null,
      releaseReason: null,
      lastIssuedSequence: 0,
      lastExecutedSequence: 0,
    };
    get.mockResolvedValue({ data: [grant] });
    useSessionStore.getState().setSession("token", user);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <AuthContext.Provider
        value={{
          initializing: false,
          user,
          login: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <QueryClientProvider client={queryClient}>
          <ControlCustodyPanel
            callId="call-1"
            participants={[participant]}
            onCapture={vi.fn()}
          />
        </QueryClientProvider>
      </AuthContext.Provider>,
    );

    expect(
      await screen.findByText(/reached its time limit/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /trigger capture/i }),
    ).toBeDisabled();
  });
});

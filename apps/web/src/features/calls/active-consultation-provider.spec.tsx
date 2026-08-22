import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConnectionState } from "livekit-client";
import type { ReactNode } from "react";
import {
  Link,
  MemoryRouter,
  Route,
  Routes,
} from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Call } from "../../api/types";
import { AuthContext } from "../auth/auth-context";
import { useActiveConsultation } from "./active-consultation-context";
import { ActiveConsultationProvider } from "./active-consultation-provider";

const state = vi.hoisted(() => ({
  mounts: 0,
  unmounts: 0,
  messages: [
    {
      id: "message-1",
      timestamp: 100,
      message: "Check the upper seal",
      from: { identity: "user:operator", name: "Jordan Lee" },
    },
  ],
  get: vi.fn(),
  post: vi.fn(),
}));

vi.mock("@livekit/components-react", async () => {
  const React = await import("react");
  return {
    LiveKitRoom: ({ children }: { children: ReactNode }) => {
      React.useEffect(() => {
        state.mounts += 1;
        return () => {
          state.unmounts += 1;
        };
      }, []);
      return <div data-testid="persistent-livekit-room">{children}</div>;
    },
    RoomAudioRenderer: () => null,
    useConnectionState: () => ConnectionState.Connected,
    useLocalParticipant: () => ({
      localParticipant: {
        identity: "user:host",
        setMicrophoneEnabled: vi.fn(),
        setCameraEnabled: vi.fn(),
        setScreenShareEnabled: vi.fn(),
      },
      isMicrophoneEnabled: true,
      isCameraEnabled: true,
      isScreenShareEnabled: false,
    }),
    useChat: () => ({
      chatMessages: state.messages,
      send: vi.fn(),
      isSending: false,
    }),
  };
});

vi.mock("../../api/client", () => ({
  api: { get: state.get, post: state.post },
  apiErrorMessage: (error: unknown) =>
    error instanceof Error ? error.message : "Request failed",
}));

const call = {
  id: "call-1",
  agenda: "Inspect pump seal alignment",
  mode: "video",
  recordingMode: "off",
  status: "active",
} as Call;

function CallRoute() {
  const consultation = useActiveConsultation();
  if (!consultation.session) {
    return (
      <button
        type="button"
        onClick={() =>
          consultation.startSession({
            call,
            connection: {
              token: "token-1",
              url: "wss://media.example.test",
              roomName: "consultation-call-1",
              identity: "user:host",
              provider: "livekit",
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
            },
            devices: {},
          })
        }
      >
        Join consultation
      </button>
    );
  }
  return <Link to="/people">Browse people</Link>;
}

function PeopleRoute() {
  const consultation = useActiveConsultation();
  return (
    <div>
      <p>{consultation.session?.call.agenda}</p>
      <p>{consultation.messages[0]?.message}</p>
      <Link to="/calls/call-1/live">Return to call</Link>
    </div>
  );
}

function TestApp() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider
        value={{
          initializing: false,
          user: {
            id: "host",
            organizationId: "org-1",
            email: "host@example.test",
            firstName: "Alex",
            lastName: "Host",
            organizationName: "Fieldline",
            organizationSlug: "fieldline",
            roles: ["Operator"],
            permissions: ["call.join"],
          },
          login: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <MemoryRouter initialEntries={["/calls/call-1/live"]}>
          <ActiveConsultationProvider>
            <Routes>
              <Route path="/calls/:id/live" element={<CallRoute />} />
              <Route path="/people" element={<PeopleRoute />} />
            </Routes>
          </ActiveConsultationProvider>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  state.mounts = 0;
  state.unmounts = 0;
  state.get.mockReset().mockResolvedValue({ data: call });
  state.post.mockReset();
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getDisplayMedia: vi.fn() },
  });
});

describe("ActiveConsultationProvider", () => {
  it("keeps one LiveKit room and its chat state mounted across navigation", async () => {
    render(<TestApp />);

    fireEvent.click(screen.getByRole("button", { name: "Join consultation" }));
    await screen.findByTestId("persistent-livekit-room");
    expect(state.mounts).toBe(1);

    fireEvent.click(screen.getByRole("link", { name: "Browse people" }));

    expect(
      screen.getByText("Inspect pump seal alignment"),
    ).toBeInTheDocument();
    expect(screen.getByText("Check the upper seal")).toBeInTheDocument();
    expect(state.mounts).toBe(1);
    expect(state.unmounts).toBe(0);

    fireEvent.click(screen.getByRole("link", { name: "Return to call" }));
    await waitFor(() =>
      expect(
        screen.getByRole("link", { name: "Browse people" }),
      ).toBeVisible(),
    );
    expect(state.mounts).toBe(1);
    expect(state.unmounts).toBe(0);
  });
});

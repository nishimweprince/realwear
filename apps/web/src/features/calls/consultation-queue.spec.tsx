import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ConsultationQueueEntry,
  ConsultationQueueResponse,
} from "../../api/types";
import {
  ConsultationQueue,
  ConsultationQueueDrawer,
} from "./consultation-queue";

const { get, post } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}));

vi.mock("../../api/client", () => ({
  api: { get, post },
  apiErrorMessage: (error: unknown) =>
    error instanceof Error ? error.message : "Request failed",
}));

vi.mock("../auth/auth-context", () => ({
  useAuth: () => ({ user: { permissions: ["call.join"] } }),
}));

function entry(
  callId: string,
  agenda: string,
  overrides: Partial<ConsultationQueueEntry> = {},
): ConsultationQueueEntry {
  return {
    invitationId: `invitation-${callId}`,
    callId,
    agenda,
    legacyAgenda: false,
    mode: "video",
    recordingMode: "off",
    invitationStatus: "invited",
    callStatus: "ringing",
    createdAt: "2026-08-22T12:00:00.000Z",
    expiresAt: "2030-08-22T12:15:00.000Z",
    isCurrent: false,
    action: "join",
    actionReason: null,
    caller: {
      type: "user",
      id: `caller-${callId}`,
      displayName: "Jordan Lee",
      endpointLabel: "Portal",
    },
    ...overrides,
  };
}

function renderQueue(
  props: React.ComponentProps<typeof ConsultationQueue> = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <ConsultationQueue {...props} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  post.mockResolvedValue({ data: {} });
});

describe("ConsultationQueue", () => {
  it("renders explicit loading, empty, and error recovery states", async () => {
    get.mockReturnValueOnce(new Promise(() => undefined));
    const loading = renderQueue();
    expect(screen.getByText("Loading consultation queue…")).toBeVisible();
    loading.unmount();

    get.mockResolvedValueOnce({
      data: { serverTime: "2026-08-22T12:00:00.000Z", entries: [] },
    });
    const empty = renderQueue();
    expect(await screen.findByText("Queue clear")).toBeVisible();
    empty.unmount();

    get.mockRejectedValueOnce(new Error("network unavailable"));
    renderQueue();
    expect(
      await screen.findByText("The consultation queue could not be loaded."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  });

  it("leads with FIFO agendas and exposes Current, Switch, and Decline actions", async () => {
    const entries = [
      entry("current", "Diagnose hydraulic pressure loss", {
        invitationStatus: "accepted",
        callStatus: "active",
        isCurrent: true,
        action: "none",
        actionReason: "This is the current consultation",
      }),
      entry("next", "Confirm replacement bearing dimensions", {
        action: "switch",
      }),
    ];
    get.mockResolvedValue({
      data: {
        serverTime: "2026-08-22T12:00:00.000Z",
        entries,
      } satisfies ConsultationQueueResponse,
    });
    const onSwitch = vi.fn().mockResolvedValue(undefined);
    renderQueue({ currentCallId: "current", onSwitch });

    expect(
      await screen.findByText("Diagnose hydraulic pressure loss"),
    ).toBeVisible();
    const agendas = screen.getAllByText(
      /Diagnose hydraulic|Confirm replacement/,
    );
    expect(agendas[0]).toHaveTextContent("Diagnose hydraulic pressure loss");
    expect(screen.getByRole("button", { name: "Current" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Switch" }));
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith(entries[1]));
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/calls/next/invitations/me/respond", {
        response: "decline",
      }),
    );
  });

  it("deduplicates the responsive queue observers", async () => {
    get.mockResolvedValue({
      data: {
        serverTime: "2026-08-22T12:00:00.000Z",
        entries: [entry("next", "Inspect seal wear")],
      } satisfies ConsultationQueueResponse,
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <ConsultationQueueDrawer />
          <ConsultationQueue />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(await screen.findAllByText("Inspect seal wear")).not.toHaveLength(0);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
  });

  it("marks previously joined work as Rejoin when this client has no room", async () => {
    get.mockResolvedValue({
      data: {
        serverTime: "2026-08-22T12:00:00.000Z",
        entries: [
          entry("prior", "Recheck motor alignment", {
            invitationStatus: "accepted",
            callStatus: "active",
            action: "rejoin",
          }),
        ],
      } satisfies ConsultationQueueResponse,
    });
    renderQueue();
    expect(await screen.findByRole("button", { name: "Rejoin" })).toBeEnabled();
  });

  it("does not treat another browser session as this client's connected room", async () => {
    get.mockResolvedValue({
      data: {
        serverTime: "2026-08-22T12:00:00.000Z",
        entries: [
          entry("elsewhere", "Check remote tab ownership", {
            isCurrent: true,
            action: "none",
            actionReason: "This is the current consultation",
          }),
          entry("next", "Inspect a separate request", { action: "switch" }),
        ],
      } satisfies ConsultationQueueResponse,
    });
    renderQueue();
    expect(await screen.findAllByRole("button", { name: "Join" })).toHaveLength(
      2,
    );
    expect(screen.queryByRole("button", { name: "Current" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Switch" })).toBeNull();
  });

  it("announces failure-safe switch recovery and honors reduced-motion styling", async () => {
    get.mockResolvedValue({
      data: {
        serverTime: "2026-08-22T12:00:00.000Z",
        entries: [entry("next", "Inspect seal wear")],
      } satisfies ConsultationQueueResponse,
    });
    renderQueue({
      currentCallId: "current",
      switching: true,
      switchError: "Room authorization expired.",
    });
    const progress = await screen.findByText(
      "Securing the next room before leaving this one…",
    );
    expect(progress.querySelector("svg")).toHaveClass(
      "motion-reduce:animate-none",
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The current room is still connected",
    );
  });

  it("exposes the collapsed mobile drawer with an accessible visible count", async () => {
    get.mockResolvedValue({
      data: {
        serverTime: "2026-08-22T12:00:00.000Z",
        entries: [entry("next", "Inspect seal wear")],
      } satisfies ConsultationQueueResponse,
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <ConsultationQueueDrawer currentCallId="current" />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    const trigger = await screen.findByRole("button", {
      name: "Open consultation queue, 1 waiting",
    });
    expect(trigger).toHaveTextContent("1");
    fireEvent.click(trigger);
    expect(
      await screen.findByRole("dialog", { name: "Consultation queue" }),
    ).toBeVisible();
    expect(screen.getByText("Inspect seal wear")).toBeVisible();
  });
});

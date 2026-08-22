import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConnectionQuality,
  ConnectionState,
  DisconnectReason,
  Track,
} from "livekit-client";
import type { Call } from "../../api/types";
import { LiveKitCallStage, LiveRoomContents } from "./livekit-call-stage";

const state = vi.hoisted(() => ({
  connection: "disconnected",
  localParticipant: {
    identity: "user:host",
    publishData: vi.fn(),
    setMicrophoneEnabled: vi.fn(),
    setCameraEnabled: vi.fn(),
    setScreenShareEnabled: vi.fn(),
  },
  participants: [] as { identity: string; name?: string }[],
  quality: "good" as ConnectionQuality,
  qualityParticipant: undefined as unknown,
  renderError: false,
  tracks: [] as Array<{
    participant: { identity: string; name?: string };
    source: string;
    publication?: object;
  }>,
  screenShareEnabled: false,
  onDisconnected: undefined as
    ((reason?: DisconnectReason) => void) | undefined,
  mounts: 0,
}));

vi.mock("@livekit/components-react", async () => {
  const React = await import("react");
  return {
    LiveKitRoom: ({
      children,
      onDisconnected,
    }: {
      children: React.ReactNode;
      onDisconnected?: (reason?: DisconnectReason) => void;
    }) => {
      state.onDisconnected = onDisconnected;
      React.useEffect(() => {
        state.mounts += 1;
      }, []);
      return <>{children}</>;
    },
    RoomAudioRenderer: () => null,
    useConnectionState: () => state.connection,
    useConnectionQualityIndicator: (options?: { participant?: unknown }) => {
      state.qualityParticipant = options?.participant;
      if (!options?.participant) {
        throw new Error(
          "No participant provided, make sure you are inside a participant context or pass the participant explicitly",
        );
      }
      return { quality: state.quality };
    },
    useParticipants: () => state.participants,
    useTracks: () => {
      if (state.renderError) throw new Error("LiveKit render failure");
      return state.tracks;
    },
    useLocalParticipant: () => ({
      localParticipant: state.localParticipant,
      isMicrophoneEnabled: true,
      isCameraEnabled: true,
      isScreenShareEnabled: state.screenShareEnabled,
    }),
    VideoTrack: ({
      trackRef,
      ...props
    }: {
      trackRef: { source: string };
      [key: string]: unknown;
    }) => <div data-testid={`video-${trackRef.source}`} {...props} />,
    isTrackReference: (trackRef: { publication?: object }) =>
      Boolean(trackRef.publication),
  };
});

const call = {
  id: "call-1",
  mode: "video",
  recordingMode: "off",
} as Call;

beforeEach(() => {
  vi.useFakeTimers();
  state.connection = ConnectionState.Disconnected;
  state.participants = [];
  state.quality = ConnectionQuality.Good;
  state.qualityParticipant = undefined;
  state.renderError = false;
  state.tracks = [];
  state.screenShareEnabled = false;
  state.onDisconnected = undefined;
  state.mounts = 0;
  state.localParticipant.setScreenShareEnabled
    .mockReset()
    .mockResolvedValue(undefined);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getDisplayMedia: vi.fn() },
  });
});

afterEach(() => vi.useRealTimers());

describe("LiveRoomContents connection recovery", () => {
  it("provides the local participant to the connection quality hook", () => {
    render(
      <LiveRoomContents
        call={call}
        onEnd={vi.fn()}
        ending={false}
        endLabel="End"
        onRetry={vi.fn()}
      />,
    );

    expect(state.qualityParticipant).toBe(state.localParticipant);
  });

  it("does not mistake LiveKit's initial disconnected state for a failure", () => {
    render(
      <LiveRoomContents
        call={call}
        onEnd={vi.fn()}
        ending={false}
        endLabel="End"
        onRetry={vi.fn()}
      />,
    );
    act(() => vi.advanceTimersByTime(2_000));
    expect(
      screen.queryByText("Could not connect the media session"),
    ).not.toBeInTheDocument();
  });

  it("shows a debounced failure after an attempted connection and offers retry", () => {
    const retry = vi.fn();
    const { rerender } = render(
      <LiveRoomContents
        call={call}
        onEnd={vi.fn()}
        ending={false}
        endLabel="End"
        onRetry={retry}
      />,
    );
    state.connection = ConnectionState.Connecting;
    rerender(
      <LiveRoomContents
        call={call}
        onEnd={vi.fn()}
        ending={false}
        endLabel="End"
        onRetry={retry}
      />,
    );
    state.connection = ConnectionState.Disconnected;
    rerender(
      <LiveRoomContents
        call={call}
        onEnd={vi.fn()}
        ending={false}
        endLabel="End"
        onRetry={retry}
      />,
    );

    act(() => vi.advanceTimersByTime(1_499));
    expect(
      screen.queryByText("Could not connect the media session"),
    ).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("remounts the room for a clean retry attempt", () => {
    const props = {
      call,
      connection: {
        token: "token",
        url: "wss://media.example.test",
      } as never,
      devices: {},
      onEnd: vi.fn(),
      ending: false,
    };
    const { rerender } = render(<LiveKitCallStage {...props} />);
    expect(state.mounts).toBe(1);
    state.connection = ConnectionState.Connecting;
    rerender(<LiveKitCallStage {...props} />);
    state.connection = ConnectionState.Disconnected;
    rerender(<LiveKitCallStage {...props} />);
    act(() => vi.advanceTimersByTime(1_500));
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(state.mounts).toBe(2);
  });

  it.each([DisconnectReason.ROOM_DELETED, DisconnectReason.ROOM_CLOSED])(
    "treats terminal LiveKit disconnect reason %s as an ended consultation",
    (reason) => {
      const roomEnded = vi.fn();
      render(
        <LiveKitCallStage
          call={call}
          connection={
            {
              token: "token",
              url: "wss://media.example.test",
            } as never
          }
          devices={{}}
          onEnd={vi.fn()}
          onRoomEnded={roomEnded}
          ending={false}
        />,
      );

      act(() => state.onDisconnected?.(reason));

      expect(roomEnded).toHaveBeenCalledOnce();
      expect(screen.getByText("Consultation ended")).toBeVisible();
      act(() => vi.advanceTimersByTime(2_000));
      expect(
        screen.queryByText("Could not connect the media session"),
      ).not.toBeInTheDocument();
    },
  );

  it("keeps a non-terminal LiveKit disconnect in the recovery path", () => {
    const roomEnded = vi.fn();
    render(
      <LiveKitCallStage
        call={call}
        connection={
          {
            token: "token",
            url: "wss://media.example.test",
          } as never
        }
        devices={{}}
        onEnd={vi.fn()}
        onRoomEnded={roomEnded}
        ending={false}
      />,
    );

    act(() => state.onDisconnected?.(DisconnectReason.SIGNAL_CLOSE));

    expect(roomEnded).not.toHaveBeenCalled();
    expect(screen.queryByText("Consultation ended")).not.toBeInTheDocument();
  });

  it("contains LiveKit render failures inside a recoverable media panel", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    state.renderError = true;
    render(
      <LiveKitCallStage
        call={call}
        connection={
          {
            token: "token",
            url: "wss://media.example.test",
          } as never
        }
        devices={{}}
        onEnd={vi.fn()}
        ending={false}
      />,
    );

    expect(
      screen.getByRole("alert", { name: /media session could not open/i }),
    ).toBeInTheDocument();

    state.renderError = false;
    fireEvent.click(screen.getByRole("button", { name: /try media again/i }));
    expect(screen.getByText("Waiting for participant media")).toBeVisible();
    consoleError.mockRestore();
  });

  it("shows a prominent banner while the room is reconnecting mid-call", () => {
    state.connection = ConnectionState.Reconnecting;
    render(
      <LiveRoomContents
        call={call}
        onEnd={vi.fn()}
        ending={false}
        endLabel="End"
        onRetry={vi.fn()}
      />,
    );
    expect(
      screen.getByText(/connection dropped and is trying to recover/i),
    ).toBeInTheDocument();
  });

  it("lists connected participants by name instead of only a count", () => {
    state.participants = [
      { identity: "user:host", name: "Jordan Lee" },
      { identity: "device:headset-1" },
    ];
    render(
      <LiveRoomContents
        call={call}
        onEnd={vi.fn()}
        ending={false}
        endLabel="End"
        onRetry={vi.fn()}
      />,
    );
    expect(screen.getByText(/2 in room/)).toBeInTheDocument();
    expect(screen.getByText(/Jordan Lee/)).toBeInTheDocument();
    expect(screen.getByText(/headset-1/)).toBeInTheDocument();
  });

  it("allows screen sharing during an audio-only consultation", () => {
    state.connection = ConnectionState.Connected;
    render(
      <LiveRoomContents
        call={{ ...call, mode: "audio" }}
        onEnd={vi.fn()}
        ending={false}
        endLabel="End"
        onRetry={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Share screen" }));

    expect(
      state.localParticipant.setScreenShareEnabled,
    ).toHaveBeenCalledWith(true);
  });

  it("keeps the call usable when the screen picker is cancelled", async () => {
    state.connection = ConnectionState.Connected;
    state.localParticipant.setScreenShareEnabled.mockRejectedValueOnce(
      Object.assign(new Error("Permission denied"), {
        name: "NotAllowedError",
      }),
    );
    render(
      <LiveRoomContents
        call={call}
        onEnd={vi.fn()}
        ending={false}
        endLabel="End"
        onRetry={vi.fn()}
      />,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Share screen" }));
      await Promise.resolve();
    });

    expect(screen.getByText(/screen sharing was not started/i)).toBeVisible();
    expect(screen.getByRole("button", { name: "Share screen" })).toBeEnabled();
  });

  it("features shared screens while retaining camera tiles", () => {
    state.connection = ConnectionState.Connected;
    state.tracks = [
      {
        participant: { identity: "user:presenter", name: "Presenter" },
        source: Track.Source.ScreenShare,
        publication: {},
      },
      {
        participant: { identity: "user:host", name: "Host" },
        source: Track.Source.Camera,
        publication: {},
      },
    ];
    render(
      <LiveRoomContents
        call={call}
        onEnd={vi.fn()}
        ending={false}
        endLabel="End"
        onRetry={vi.fn()}
        fullscreen
      />,
    );

    expect(screen.getByTestId("screen-share-layout")).toHaveClass("flex-1");
    expect(screen.getByTestId("participant-strip")).toBeVisible();
    expect(
      document.querySelector('[data-consultation-stage="fullscreen"]'),
    ).toHaveClass("flex-1", "min-h-0");
    expect(
      document.querySelector('[data-media-tile="participant"]'),
    ).toHaveClass("aspect-square", "w-28");
    expect(screen.getByText("Presenter · Screen")).toBeVisible();
    expect(screen.getByTestId(`video-${Track.Source.ScreenShare}`)).toHaveClass(
      "object-contain",
    );
    expect(screen.getByTestId(`video-${Track.Source.Camera}`)).toHaveClass(
      "object-cover",
    );
  });

  it("escalates the failure message after repeated retry attempts", () => {
    const props = {
      call,
      onEnd: vi.fn(),
      ending: false,
      endLabel: "End",
      retryCount: 2,
      onRetry: vi.fn(),
    };
    const { rerender } = render(<LiveRoomContents {...props} />);
    state.connection = ConnectionState.Connecting;
    rerender(<LiveRoomContents {...props} />);
    state.connection = ConnectionState.Disconnected;
    rerender(<LiveRoomContents {...props} />);
    act(() => vi.advanceTimersByTime(1_500));

    expect(
      screen.getByText(/still failing after 2 attempts/i),
    ).toBeInTheDocument();
  });
});

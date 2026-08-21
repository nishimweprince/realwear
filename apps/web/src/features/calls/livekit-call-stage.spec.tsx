import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectionState } from "livekit-client";
import type { Call } from "../../api/types";
import { LiveKitCallStage, LiveRoomContents } from "./livekit-call-stage";

const state = vi.hoisted(() => ({
  connection: "disconnected",
  localParticipant: {
    identity: "user:host",
    publishData: vi.fn(),
    setMicrophoneEnabled: vi.fn(),
    setCameraEnabled: vi.fn(),
  },
  mounts: 0,
}));

vi.mock("@livekit/components-react", async () => {
  const React = await import("react");
  return {
    LiveKitRoom: ({ children }: { children: React.ReactNode }) => {
      React.useEffect(() => {
        state.mounts += 1;
      }, []);
      return <>{children}</>;
    },
    RoomAudioRenderer: () => null,
    useConnectionState: () => state.connection,
    useParticipants: () => [],
    useTracks: () => [],
    useLocalParticipant: () => ({
      localParticipant: state.localParticipant,
      isMicrophoneEnabled: true,
      isCameraEnabled: true,
    }),
    VideoTrack: () => null,
    isTrackReference: () => false,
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
  state.mounts = 0;
});

afterEach(() => vi.useRealTimers());

describe("LiveRoomContents connection recovery", () => {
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
});

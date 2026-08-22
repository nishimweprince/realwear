import {
  LiveKitRoom,
  RoomAudioRenderer,
  VideoTrack,
  isTrackReference,
  useConnectionQualityIndicator,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useTracks,
} from "@livekit/components-react";
import {
  Camera,
  CameraOff,
  Image as ImageIcon,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Radio,
  RefreshCw,
  SignalHigh,
  SignalLow,
  SignalMedium,
  SignalZero,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import {
  ConnectionQuality,
  ConnectionState,
  DisconnectReason,
  Track,
} from "livekit-client";
import {
  Component,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import type { Call, MediaConnection } from "../../api/types";
import { Button } from "../../components/ui/button";
import { cn, initials } from "../../lib/utils";
import type { DeviceSelection } from "./device-preflight";

const RETRY_GUIDANCE_THRESHOLD = 2;

const QUALITY_DISPLAY: Record<
  ConnectionQuality,
  { label: string; icon: typeof SignalHigh; className: string }
> = {
  [ConnectionQuality.Excellent]: {
    label: "Excellent signal",
    icon: SignalHigh,
    className: "text-[#83b6c3]",
  },
  [ConnectionQuality.Good]: {
    label: "Good signal",
    icon: SignalMedium,
    className: "text-[#83b6c3]",
  },
  [ConnectionQuality.Poor]: {
    label: "Poor signal",
    icon: SignalLow,
    className: "text-[#d8b774]",
  },
  [ConnectionQuality.Lost]: {
    label: "Signal lost",
    icon: SignalZero,
    className: "text-[#c67c7c]",
  },
  [ConnectionQuality.Unknown]: {
    label: "Signal unknown",
    icon: SignalZero,
    className: "text-[#c2d1db]",
  },
};

interface LiveKitCallStageProps {
  call: Call;
  connection: MediaConnection;
  devices: DeviceSelection;
  onEnd: () => void;
  ending: boolean;
  endLabel?: string;
  onRoomEnded?: () => void;
  children?: ReactNode;
}

type ConnectedLiveKitCallStageProps = Omit<
  LiveKitCallStageProps,
  "connection" | "devices" | "onRoomEnded"
> & {
  retryCount?: number;
  onRetry: () => void;
  fullscreen?: boolean;
};

export function LiveKitCallStage(props: LiveKitCallStageProps) {
  return (
    <LiveKitStageErrorBoundary key={props.connection.token}>
      <LiveKitRoomStage {...props} />
    </LiveKitStageErrorBoundary>
  );
}

export function ConnectedLiveKitCallStage({
  retryCount = 0,
  onRetry,
  fullscreen = false,
  ...props
}: ConnectedLiveKitCallStageProps) {
  return (
    <LiveKitStageErrorBoundary>
      <LiveRoomContents
        call={props.call}
        onEnd={props.onEnd}
        ending={props.ending}
        endLabel={props.endLabel ?? "End for everyone"}
        retryCount={retryCount}
        onRetry={onRetry}
        fullscreen={fullscreen}
      >
        {props.children}
      </LiveRoomContents>
    </LiveKitStageErrorBoundary>
  );
}

function LiveKitRoomStage({
  call,
  connection,
  devices,
  onEnd,
  ending,
  endLabel = "End for everyone",
  onRoomEnded,
  children,
}: LiveKitCallStageProps) {
  // Bumping this remounts LiveKitRoom for a clean retry after a connection
  // that never came up (see the "Try again" button below) — a media
  // connection can fail for reasons a fresh attempt sometimes resolves
  // (a transient blip), separate from whatever room token is in use.
  const [attempt, setAttempt] = useState(0);
  const [roomEnded, setRoomEnded] = useState(false);
  if (roomEnded) return <EndedMediaState />;
  return (
    <LiveKitRoom
      key={attempt}
      token={connection.token}
      serverUrl={connection.url}
      connect
      audio={devices.microphoneId ? { deviceId: devices.microphoneId } : true}
      video={
        call.mode === "video"
          ? devices.cameraId
            ? { deviceId: devices.cameraId }
            : true
          : false
      }
      options={{ adaptiveStream: true, dynacast: true }}
      onDisconnected={(reason) => {
        if (
          reason === DisconnectReason.ROOM_DELETED ||
          reason === DisconnectReason.ROOM_CLOSED
        ) {
          setRoomEnded(true);
          onRoomEnded?.();
        }
      }}
      className="contents"
    >
      <LiveRoomContents
        call={call}
        onEnd={onEnd}
        ending={ending}
        endLabel={endLabel}
        retryCount={attempt}
        onRetry={() => setAttempt((n) => n + 1)}
      >
        {children}
      </LiveRoomContents>
      <RoomAudioRenderer />
    </LiveKitRoom>
  );
}

function EndedMediaState() {
  return (
    <div
      role="status"
      className="grid min-h-[360px] place-items-center rounded-xl border border-[#315c77] bg-[#112f43] p-6 text-center shadow-[0_20px_54px_rgba(23,59,87,.16)]"
    >
      <div>
        <PhoneOff className="mx-auto text-[#83b6c3]" size={30} aria-hidden />
        <p className="mt-3 text-[13px] font-medium text-white">
          Consultation ended
        </p>
        <p className="mt-2 text-[11px] text-[#c2d1db]">
          Closing the media session…
        </p>
      </div>
    </div>
  );
}

export function LiveRoomContents({
  call,
  onEnd,
  ending,
  endLabel,
  retryCount = 0,
  onRetry,
  fullscreen = false,
  children,
}: {
  call: Call;
  onEnd: () => void;
  ending: boolean;
  endLabel: string;
  retryCount?: number;
  onRetry: () => void;
  fullscreen?: boolean;
  children?: React.ReactNode;
}) {
  const connectionState = useConnectionState();
  const participants = useParticipants();
  const tracks = useTracks([
    { source: Track.Source.Camera, withPlaceholder: true },
    { source: Track.Source.ScreenShare, withPlaceholder: false },
  ]);
  const {
    localParticipant,
    isMicrophoneEnabled,
    isCameraEnabled,
    isScreenShareEnabled,
  } = useLocalParticipant();
  const { quality } = useConnectionQualityIndicator({
    participant: localParticipant,
  });
  const connected = connectionState === ConnectionState.Connected;
  const reconnecting = connectionState === ConnectionState.Reconnecting;
  const [mediaError, setMediaError] = useState<string | null>(null);
  const screenShareSupported = Boolean(
    navigator.mediaDevices?.getDisplayMedia,
  );
  const screenShares = tracks.filter(
    (trackRef) => trackRef.source === Track.Source.ScreenShare,
  );
  const cameraTracks = tracks.filter(
    (trackRef) => trackRef.source === Track.Source.Camera,
  );
  const participantNames = participants.map(
    (participant) =>
      participant.name ?? participant.identity.replace(/^(user|device):/, ""),
  );

  // The room starts in Disconnected before the very first connect attempt
  // even begins, so only treat Disconnected as a real failure once we've
  // actually observed a Connecting/Reconnecting attempt in between — and
  // debounce briefly so a normal, fast connect never flashes this banner.
  const [showFailure, setShowFailure] = useState(false);
  const attemptedRef = useRef(false);
  // Synchronizing with an external system (LiveKit's room connection state),
  // not a value derivable from props/state, throughout this effect.
  useEffect(() => {
    if (
      connectionState === ConnectionState.Connecting ||
      connectionState === ConnectionState.Reconnecting
    ) {
      attemptedRef.current = true;
      // oxlint-disable-next-line react/set-state-in-effect
      setShowFailure(false);
      return;
    }
    if (connectionState === ConnectionState.Connected) {
      // oxlint-disable-next-line react/set-state-in-effect
      setShowFailure(false);
      return;
    }
    if (
      connectionState === ConnectionState.Disconnected &&
      attemptedRef.current
    ) {
      const timer = window.setTimeout(() => {
        // oxlint-disable-next-line react/set-state-in-effect
        setShowFailure(true);
      }, 1500);
      return () => window.clearTimeout(timer);
    }
  }, [connectionState]);

  useEffect(() => {
    const publish = (event: Event) => {
      const frame = (event as CustomEvent<Record<string, unknown>>).detail;
      void localParticipant.publishData(
        new TextEncoder().encode(JSON.stringify(frame)),
        { reliable: true, topic: "control" },
      );
    };
    window.addEventListener("fieldline:control-frame", publish);
    return () => window.removeEventListener("fieldline:control-frame", publish);
  }, [localParticipant]);

  return (
    <div
      className={cn(fullscreen && "flex min-h-0 flex-1 flex-col")}
      data-consultation-stage={fullscreen ? "fullscreen" : "standard"}
    >
      <div
        data-consultation-capture-surface="true"
        className={cn(
          "relative overflow-hidden rounded-xl border border-[#315c77] bg-[#112f43] p-3 shadow-[0_20px_54px_rgba(23,59,87,.16)] sm:p-4",
          fullscreen ? "flex min-h-0 flex-1 flex-col" : "min-h-[360px]",
        )}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px] text-[#c2d1db]">
          <span className="inline-flex items-center gap-2">
            <span
              className={cn(
                "size-2 rounded-full",
                connected ? "bg-[#83b6c3]" : "animate-pulse bg-[#d8b774]",
              )}
            />
            <span data-consultation-capture-text>
              {connected ? "Media connected" : connectionState}
            </span>
            <QualityIcon quality={quality} />
          </span>
          <span
            data-consultation-capture-text
            className="max-w-full truncate"
            title={participantNames.join(", ")}
          >
            {participants.length} in room
            {participantNames.length > 0 && ` · ${participantNames.join(", ")}`}
          </span>
        </div>
        {reconnecting && (
          <div
            role="status"
            className="mb-3 flex items-center gap-2 rounded-lg bg-[#4a3a1a] px-3 py-2 text-[11px] text-[#f4dfa8] ring-1 ring-[#d8b774]/40"
          >
            <RefreshCw className="animate-spin" size={13} />
            The connection dropped and is trying to recover — audio and video
            may be degraded until it does.
          </div>
        )}
        {showFailure ? (
          <div
            className={cn(
              "grid place-items-center rounded-lg bg-[#173b57] p-6 text-center ring-1 ring-white/10",
              fullscreen ? "min-h-0 flex-1" : "min-h-[290px]",
            )}
          >
            <div className="max-w-sm">
              <TriangleAlert className="mx-auto text-[#d8b774]" size={30} />
              <p className="mt-3 text-[13px] font-medium text-white">
                Could not connect the media session
              </p>
              <p className="mt-2 text-[11px] leading-5 text-[#c2d1db]">
                {retryCount >= RETRY_GUIDANCE_THRESHOLD
                  ? `Still failing after ${retryCount} attempts — this points to a network path (firewall, VPN, or hotel/venue Wi-Fi) blocking the media connection rather than a one-off blip. Try a different network, or contact your network administrator.`
                  : "Signaling reached the server, but the audio/video connection itself never came up. This is usually a blocked network path rather than an account or call problem."}
              </p>
              <Button
                size="sm"
                variant="secondary"
                className="mt-4"
                onClick={onRetry}
              >
                <RefreshCw size={14} /> Try again
              </Button>
            </div>
          </div>
        ) : screenShares.length > 0 ? (
          <div
            data-testid="screen-share-layout"
            className={cn(
              "grid min-h-0 gap-3",
              fullscreen ? "flex-1" : "min-h-[290px]",
              cameraTracks.length > 0 &&
                "grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_9rem] lg:grid-rows-[minmax(0,1fr)]",
            )}
          >
            <div
              className={cn(
                "grid min-h-0 place-items-center gap-3",
                screenShares.length > 1 && "md:grid-cols-2",
              )}
            >
              {screenShares.map((trackRef) => (
                <MediaTile
                  key={`${trackRef.participant.identity}-${trackRef.source}`}
                  trackRef={trackRef}
                  localIdentity={localParticipant.identity}
                  featured
                  fullscreen={fullscreen}
                />
              ))}
            </div>
            {cameraTracks.length > 0 && (
              <div
                data-testid="participant-strip"
                className="flex min-h-0 gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto lg:pb-0"
              >
                {cameraTracks.map((trackRef) => (
                  <MediaTile
                    key={`${trackRef.participant.identity}-${trackRef.source}`}
                    trackRef={trackRef}
                    localIdentity={localParticipant.identity}
                    compact
                    fullscreen={fullscreen}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          <div
            className={cn(
              "grid gap-3",
              fullscreen ? "min-h-0 flex-1 auto-rows-fr" : "min-h-[290px]",
              cameraTracks.length > 1 ? "md:grid-cols-2" : "grid-cols-1",
            )}
          >
            {cameraTracks.map((trackRef) => (
              <MediaTile
                key={`${trackRef.participant.identity}-${trackRef.source}`}
                trackRef={trackRef}
                localIdentity={localParticipant.identity}
                fullscreen={fullscreen}
              />
            ))}
            {tracks.length === 0 && (
              <div
                className={cn(
                  "grid place-items-center rounded-lg bg-[#173b57] text-center text-[#c2d1db] ring-1 ring-white/10",
                  fullscreen ? "min-h-0" : "min-h-[290px]",
                )}
              >
                <div>
                  <UserRound className="mx-auto" size={34} />
                  <p className="mt-3 text-[12px]">
                    Waiting for participant media
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      {mediaError && (
        <p
          role="alert"
          className="mt-2 rounded-md border border-[#e3c9c9] bg-[#fbf1f1] px-3 py-2 text-[11px] text-[#874343]"
        >
          {mediaError}
        </p>
      )}
      <div
        className={cn(
          "z-20 flex shrink-0 flex-wrap items-center justify-center gap-2 rounded-xl border border-[#c7d5de] bg-white/95 p-2 shadow-[0_14px_38px_rgba(23,59,87,.14)] backdrop-blur-sm",
          fullscreen ? "mt-2" : "sticky bottom-3 mt-3",
        )}
      >
        <Button
          variant={isMicrophoneEnabled ? "secondary" : "danger"}
          size="sm"
          onClick={() =>
            void localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)
          }
        >
          {isMicrophoneEnabled ? <Mic size={15} /> : <MicOff size={15} />}
          {isMicrophoneEnabled ? "Mute" : "Unmute"}
        </Button>
        {call.mode === "video" && (
          <Button
            variant={isCameraEnabled ? "secondary" : "danger"}
            size="sm"
            onClick={() =>
              void localParticipant.setCameraEnabled(!isCameraEnabled)
            }
          >
            {isCameraEnabled ? <Camera size={15} /> : <CameraOff size={15} />}
            {isCameraEnabled ? "Camera off" : "Camera on"}
          </Button>
        )}
        <Button
          variant={isScreenShareEnabled ? "primary" : "secondary"}
          size="sm"
          aria-pressed={isScreenShareEnabled}
          disabled={!screenShareSupported || !connected}
          title={
            screenShareSupported
              ? undefined
              : "Screen sharing is not supported by this browser"
          }
          onClick={() => {
            setMediaError(null);
            void localParticipant
              .setScreenShareEnabled(!isScreenShareEnabled)
              .catch((error: unknown) => {
                const name = error instanceof Error ? error.name : "";
                setMediaError(
                  name === "NotAllowedError"
                    ? "Screen sharing was not started. Choose a screen or allow access to continue."
                    : error instanceof Error
                      ? error.message
                      : "Screen sharing could not be changed.",
                );
              });
          }}
        >
          <MonitorUp size={15} />
          {isScreenShareEnabled ? "Stop sharing" : "Share screen"}
        </Button>
        {children}
        <span className="mx-1 hidden h-6 w-px bg-[#d7e1e8] sm:block" />
        <Button variant="danger" size="sm" disabled={ending} onClick={onEnd}>
          <PhoneOff size={15} /> {ending ? "Ending…" : endLabel}
        </Button>
        {call.recordingMode === "full" ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fbf1f1] px-2.5 py-1 text-[10px] font-medium text-[#874343]">
            <Radio className="animate-pulse" size={12} /> REC
          </span>
        ) : call.recordingMode === "screenshots" ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fbf6ed] px-2.5 py-1 text-[10px] font-medium text-[#765a2b]">
            <ImageIcon size={12} /> Screenshots enabled
          </span>
        ) : null}
      </div>
    </div>
  );
}

function MediaTile({
  trackRef,
  localIdentity,
  featured = false,
  compact = false,
  fullscreen = false,
}: {
  trackRef: ReturnType<typeof useTracks>[number];
  localIdentity: string;
  featured?: boolean;
  compact?: boolean;
  fullscreen?: boolean;
}) {
  const isScreen = trackRef.source === Track.Source.ScreenShare;
  return (
    <div
      data-media-tile={isScreen ? "screen" : compact ? "participant" : "camera"}
      className={cn(
        "relative grid place-items-center overflow-hidden rounded-lg bg-[#173b57] ring-1 ring-white/10",
        featured
          ? fullscreen
            ? "h-full min-h-0 w-full"
            : "min-h-[360px] w-full"
          : compact
            ? "aspect-square w-28 shrink-0 lg:w-full"
            : fullscreen
              ? "h-full min-h-0"
              : "min-h-[260px]",
      )}
    >
      {isTrackReference(trackRef) ? (
        <VideoTrack
          trackRef={trackRef}
          className={cn(
            "absolute inset-0 size-full",
            isScreen ? "object-contain" : "object-cover",
          )}
        />
      ) : (
        <div className="text-center text-white">
          <div
            data-consultation-capture-text
            className="mx-auto grid size-16 place-items-center rounded-full bg-[#2b6083] text-xl ring-1 ring-[#668ba3]"
          >
            {initials(
              trackRef.participant.name ?? trackRef.participant.identity,
              "",
            )}
          </div>
          <p className="mt-3 text-[12px] text-[#c2d1db]">Camera is off</p>
        </div>
      )}
      <span
        data-consultation-capture-text
        className="absolute bottom-3 left-3 rounded-full bg-[#112f43]/80 px-2.5 py-1 text-[10px] text-white backdrop-blur-sm"
      >
        {trackRef.participant.name ?? trackRef.participant.identity}
        {trackRef.participant.identity === localIdentity && " · You"}
        {isScreen && " · Screen"}
      </span>
    </div>
  );
}

class LiveKitStageErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("LiveKit media stage failed", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section
        role="alert"
        aria-labelledby="livekit-stage-error-title"
        className="grid min-h-[360px] place-items-center rounded-xl border border-[#315c77] bg-[#112f43] p-6 text-center shadow-[0_20px_54px_rgba(23,59,87,.16)]"
      >
        <div className="max-w-md">
          <TriangleAlert className="mx-auto text-[#d8b774]" size={32} />
          <h2
            id="livekit-stage-error-title"
            className="mt-3 text-base font-medium text-white"
          >
            Media session could not open
          </h2>
          <p className="mt-2 text-[12px] leading-5 text-[#c2d1db]">
            The consultation is still available, but audio and video failed to
            initialize. Try opening the media session again.
          </p>
          <Button
            className="mt-4"
            size="sm"
            variant="secondary"
            onClick={() => this.setState({ failed: false })}
          >
            <RefreshCw size={14} /> Try media again
          </Button>
        </div>
      </section>
    );
  }
}

function QualityIcon({ quality }: { quality: ConnectionQuality }) {
  const display =
    QUALITY_DISPLAY[quality] ?? QUALITY_DISPLAY[ConnectionQuality.Unknown];
  const Icon = display.icon;
  return (
    <span
      className={cn("inline-flex items-center", display.className)}
      title={display.label}
    >
      <Icon size={13} aria-hidden />
      <span className="sr-only">{display.label}</span>
    </span>
  );
}

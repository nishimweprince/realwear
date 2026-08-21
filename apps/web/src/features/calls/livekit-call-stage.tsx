import {
  LiveKitRoom,
  RoomAudioRenderer,
  VideoTrack,
  isTrackReference,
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
  PhoneOff,
  Radio,
  UserRound,
} from "lucide-react";
import { ConnectionState, Track } from "livekit-client";
import { useEffect } from "react";
import type { Call, MediaConnection } from "../../api/types";
import { Button } from "../../components/ui/button";
import { cn, initials } from "../../lib/utils";
import type { DeviceSelection } from "./device-preflight";

export function LiveKitCallStage({
  call,
  connection,
  devices,
  onEnd,
  ending,
  endLabel = "End for everyone",
  children,
}: {
  call: Call;
  connection: MediaConnection;
  devices: DeviceSelection;
  onEnd: () => void;
  ending: boolean;
  endLabel?: string;
  children?: React.ReactNode;
}) {
  return (
    <LiveKitRoom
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
      className="contents"
    >
      <LiveRoomContents
        call={call}
        onEnd={onEnd}
        ending={ending}
        endLabel={endLabel}
      >
        {children}
      </LiveRoomContents>
      <RoomAudioRenderer />
    </LiveKitRoom>
  );
}

function LiveRoomContents({
  call,
  onEnd,
  ending,
  endLabel,
  children,
}: {
  call: Call;
  onEnd: () => void;
  ending: boolean;
  endLabel: string;
  children?: React.ReactNode;
}) {
  const connectionState = useConnectionState();
  const participants = useParticipants();
  const tracks = useTracks([
    { source: Track.Source.Camera, withPlaceholder: true },
  ]);
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } =
    useLocalParticipant();
  const connected = connectionState === ConnectionState.Connected;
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
    <>
      <div className="relative min-h-[360px] overflow-hidden rounded-xl border border-[#315c77] bg-[#112f43] p-3 shadow-[0_20px_54px_rgba(23,59,87,.16)] sm:p-4">
        <div className="mb-3 flex items-center justify-between text-[10px] text-[#c2d1db]">
          <span className="inline-flex items-center gap-2">
            <span
              className={cn(
                "size-2 rounded-full",
                connected ? "bg-[#83b6c3]" : "animate-pulse bg-[#d8b774]",
              )}
            />
            {connected ? "Media connected" : connectionState}
          </span>
          <span>{participants.length} in room</span>
        </div>
        <div
          className={cn(
            "grid min-h-[290px] gap-3",
            tracks.length > 1 ? "md:grid-cols-2" : "grid-cols-1",
          )}
        >
          {tracks.map((trackRef) => (
            <div
              key={`${trackRef.participant.identity}-${trackRef.source}`}
              className="relative grid min-h-[260px] place-items-center overflow-hidden rounded-lg bg-[#173b57] ring-1 ring-white/10"
            >
              {isTrackReference(trackRef) ? (
                <VideoTrack
                  trackRef={trackRef}
                  data-consultation-video="true"
                  className="absolute inset-0 size-full object-cover"
                />
              ) : (
                <div className="text-center text-white">
                  <div className="mx-auto grid size-16 place-items-center rounded-full bg-[#2b6083] text-xl ring-1 ring-[#668ba3]">
                    {initials(
                      trackRef.participant.name ??
                        trackRef.participant.identity,
                      "",
                    )}
                  </div>
                  <p className="mt-3 text-[12px] text-[#c2d1db]">
                    Camera is off
                  </p>
                </div>
              )}
              <span className="absolute bottom-3 left-3 rounded-full bg-[#112f43]/80 px-2.5 py-1 text-[10px] text-white backdrop-blur-sm">
                {trackRef.participant.name ?? trackRef.participant.identity}
                {trackRef.participant.identity === localParticipant.identity &&
                  " · You"}
              </span>
            </div>
          ))}
          {tracks.length === 0 && (
            <div className="grid min-h-[290px] place-items-center rounded-lg bg-[#173b57] text-center text-[#c2d1db] ring-1 ring-white/10">
              <div>
                <UserRound className="mx-auto" size={34} />
                <p className="mt-3 text-[12px]">
                  Waiting for participant media
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="sticky bottom-3 z-20 mt-3 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#c7d5de] bg-white/95 p-2 shadow-[0_14px_38px_rgba(23,59,87,.14)] backdrop-blur-sm">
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
    </>
  );
}

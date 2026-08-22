import {
  Image as ImageIcon,
  Mic,
  PhoneOff,
  Radio,
  UserRound,
  Video,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Call, CallParticipant } from "../../api/types";
import { Button } from "../../components/ui/button";
import { cn, initials } from "../../lib/utils";

export function FakeCallStage({
  call,
  participants,
  onEnd,
  ending,
  endLabel = "End for everyone",
  fullscreen = false,
  children,
}: {
  call: Call;
  participants: CallParticipant[];
  onEnd: () => void;
  ending: boolean;
  endLabel?: string;
  fullscreen?: boolean;
  children?: ReactNode;
}) {
  const activeParticipants = participants.filter((item) => !item.leftAt);
  return (
    <div
      data-consultation-stage={fullscreen ? "fullscreen" : "standard"}
      className={cn(fullscreen && "flex min-h-0 flex-1 flex-col")}
    >
      <div
        data-consultation-capture-surface="true"
        className={cn(
          "relative overflow-hidden rounded-xl border border-[#315c77] bg-[#112f43] p-3 shadow-[0_20px_54px_rgba(23,59,87,.16)] sm:p-4",
          fullscreen ? "flex min-h-0 flex-1 flex-col" : "min-h-[360px]",
        )}
      >
        <div className="mb-3 flex items-center justify-between text-[10px] text-[#c2d1db]">
          <span className="inline-flex items-center gap-2">
            <span className="size-2 rounded-full bg-[#83b6c3]" />
            <span data-consultation-capture-text>
              Fake media provider connected
            </span>
          </span>
          <span data-consultation-capture-text>
            {activeParticipants.length} in room
          </span>
        </div>
        <div
          className={cn(
            "grid gap-3 md:grid-cols-2",
            fullscreen ? "min-h-0 flex-1 auto-rows-fr" : "min-h-[290px]",
          )}
        >
          {activeParticipants.map((participant) => (
            <div
              key={participant.id}
              data-media-tile="camera"
              className={cn(
                "relative grid place-items-center overflow-hidden rounded-lg bg-[#173b57] ring-1 ring-white/10",
                fullscreen ? "min-h-0" : "min-h-[260px]",
              )}
            >
              <div className="text-center text-white">
                <div
                  data-consultation-capture-text
                  className="mx-auto grid size-16 place-items-center rounded-full bg-[#2b6083] text-xl ring-1 ring-[#668ba3]"
                >
                  {initials(participant.displayName, "")}
                </div>
                <p className="mt-3 inline-flex items-center gap-2 text-[12px] text-[#c2d1db]">
                  {call.mode === "video" ? (
                    <Video size={14} />
                  ) : (
                    <Mic size={14} />
                  )}
                  Simulated media tile
                </p>
              </div>
              <span
                data-consultation-capture-text
                className="absolute bottom-3 left-3 rounded-full bg-[#112f43]/80 px-2.5 py-1 text-[10px] text-white"
              >
                {participant.displayName}
                {participant.endpointLabel &&
                  ` — ${participant.endpointLabel}`}{" "}
                · {participant.role}
              </span>
            </div>
          ))}
          {activeParticipants.length === 0 && (
            <div
              className={cn(
                "col-span-full grid place-items-center rounded-lg bg-[#173b57] text-center text-[#c2d1db] ring-1 ring-white/10",
                fullscreen ? "min-h-0" : "min-h-[290px]",
              )}
            >
              <div>
                <UserRound className="mx-auto" size={34} />
                <p className="mt-3 text-[12px]">Waiting for participants</p>
              </div>
            </div>
          )}
        </div>
      </div>
      <div
        className={cn(
          "z-20 flex shrink-0 flex-wrap items-center justify-center gap-2 rounded-xl border border-[#c7d5de] bg-white/95 p-2 shadow-[0_14px_38px_rgba(23,59,87,.14)] backdrop-blur-sm",
          fullscreen ? "mt-2" : "sticky bottom-3 mt-3",
        )}
      >
        <Button variant="secondary" size="sm">
          <Mic size={15} /> Mute
        </Button>
        {call.mode === "video" && (
          <Button variant="secondary" size="sm">
            <Video size={15} /> Camera off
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
    </div>
  );
}

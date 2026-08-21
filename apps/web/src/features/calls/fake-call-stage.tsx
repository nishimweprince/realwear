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
import { initials } from "../../lib/utils";

export function FakeCallStage({
  call,
  participants,
  onEnd,
  ending,
  endLabel = "End for everyone",
  children,
}: {
  call: Call;
  participants: CallParticipant[];
  onEnd: () => void;
  ending: boolean;
  endLabel?: string;
  children?: ReactNode;
}) {
  const activeParticipants = participants.filter((item) => !item.leftAt);
  return (
    <>
      <div className="relative min-h-[360px] overflow-hidden rounded-xl border border-[#315c77] bg-[#112f43] p-3 shadow-[0_20px_54px_rgba(23,59,87,.16)] sm:p-4">
        <div className="mb-3 flex items-center justify-between text-[10px] text-[#c2d1db]">
          <span className="inline-flex items-center gap-2">
            <span className="size-2 rounded-full bg-[#83b6c3]" />
            Fake media provider connected
          </span>
          <span>{activeParticipants.length} in room</span>
        </div>
        <div className="grid min-h-[290px] gap-3 md:grid-cols-2">
          {activeParticipants.map((participant) => (
            <div
              key={participant.id}
              className="relative grid min-h-[260px] place-items-center overflow-hidden rounded-lg bg-[#173b57] ring-1 ring-white/10"
            >
              <div className="text-center text-white">
                <div className="mx-auto grid size-16 place-items-center rounded-full bg-[#2b6083] text-xl ring-1 ring-[#668ba3]">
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
              <span className="absolute bottom-3 left-3 rounded-full bg-[#112f43]/80 px-2.5 py-1 text-[10px] text-white">
                {participant.displayName}
                {participant.endpointLabel &&
                  ` — ${participant.endpointLabel}`}{" "}
                · {participant.role}
              </span>
            </div>
          ))}
          {activeParticipants.length === 0 && (
            <div className="col-span-full grid min-h-[290px] place-items-center rounded-lg bg-[#173b57] text-center text-[#c2d1db] ring-1 ring-white/10">
              <div>
                <UserRound className="mx-auto" size={34} />
                <p className="mt-3 text-[12px]">Waiting for participants</p>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="sticky bottom-3 z-20 mt-3 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#c7d5de] bg-white/95 p-2 shadow-[0_14px_38px_rgba(23,59,87,.14)] backdrop-blur-sm">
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
    </>
  );
}

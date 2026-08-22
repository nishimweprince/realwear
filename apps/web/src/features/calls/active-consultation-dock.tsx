import {
  MessageSquareText,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  RotateCcw,
} from "lucide-react";
import { ConnectionState } from "livekit-client";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from "../../components/ui/dialog";
import { cn } from "../../lib/utils";
import { useActiveConsultation } from "./active-consultation-context";
import { ConsultationChat } from "./consultation-chat";

export function ActiveConsultationDock() {
  const {
    session,
    connectionState,
    isMicrophoneEnabled,
    toggleMicrophone,
    unreadMessages,
    ending,
    actionError,
    canEndForEveryone,
    endSession,
    leaveSession,
  } = useActiveConsultation();
  const location = useLocation();
  const navigate = useNavigate();
  const [chatOpen, setChatOpen] = useState(false);

  if (!session || location.pathname === `/calls/${session.call.id}/live`) {
    return null;
  }

  const connected =
    session.connection.provider === "fake" ||
    connectionState === ConnectionState.Connected;
  const reconnecting = connectionState === ConnectionState.Reconnecting;
  const terminate = canEndForEveryone ? endSession : leaveSession;

  return (
    <aside
      aria-label="Active consultation"
      className="fixed bottom-3 left-3 right-3 z-40 overflow-hidden rounded-xl border border-[#315c77] bg-[#112f43] text-white shadow-[0_24px_70px_rgba(17,47,67,.34)] sm:left-auto sm:right-5 sm:w-[390px] lg:right-7"
    >
      <div className="h-1 bg-[#4f8795]" aria-hidden />
      <div className="p-3.5">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg border border-[#426b86] bg-[#173b57]">
            {reconnecting ? (
              <RotateCcw className="animate-spin text-[#d8b774]" size={17} />
            ) : (
              <Radio className="text-[#83b6c3]" size={17} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[10px] text-[#aec3d0]">
              <span
                className={cn(
                  "size-2 rounded-full",
                  connected ? "bg-[#83b6c3]" : "animate-pulse bg-[#d8b774]",
                )}
              />
              {reconnecting
                ? "Reconnecting"
                : connected
                  ? "Call connected"
                  : "Connecting"}
            </div>
            <p
              className="mt-1 truncate text-[13px] font-medium"
              title={session.call.agenda ?? undefined}
            >
              {session.call.agenda?.trim() || "Live consultation"}
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            className="border-[#668ba3] bg-[#173b57] text-white hover:bg-[#285a7d]"
            onClick={() => navigate(`/calls/${session.call.id}/live`)}
          >
            Return
          </Button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#315c77] pt-3">
          <Button
            size="sm"
            variant={isMicrophoneEnabled ? "secondary" : "danger"}
            className={cn(
              isMicrophoneEnabled &&
                "border-[#668ba3] bg-[#173b57] text-white hover:bg-[#285a7d]",
            )}
            onClick={() => void toggleMicrophone()}
          >
            {isMicrophoneEnabled ? <Mic size={14} /> : <MicOff size={14} />}
            {isMicrophoneEnabled ? "Mute" : "Unmute"}
          </Button>

          {session.connection.provider === "livekit" && (
            <Dialog open={chatOpen} onOpenChange={setChatOpen}>
              <DialogTrigger asChild>
                <Button
                  size="sm"
                  variant="secondary"
                  className="relative border-[#668ba3] bg-[#173b57] text-white hover:bg-[#285a7d]"
                >
                  <MessageSquareText size={14} /> Chat
                  {unreadMessages > 0 && (
                    <span className="ml-0.5 grid min-w-5 place-items-center rounded-full bg-[#d8b774] px-1 text-[9px] font-medium text-[#173b57]">
                      {unreadMessages > 99 ? "99+" : unreadMessages}
                    </span>
                  )}
                </Button>
              </DialogTrigger>
              <DialogContent
                title="Call chat"
                description="Stay in the consultation while you work elsewhere."
                className="max-w-md overflow-hidden"
              >
                <ConsultationChat compact />
              </DialogContent>
            </Dialog>
          )}

          <Button
            size="sm"
            variant="danger"
            className="ml-auto"
            disabled={ending}
            onClick={() => void terminate().catch(() => undefined)}
          >
            <PhoneOff size={14} />
            {ending
              ? "Ending…"
              : canEndForEveryone
                ? "End for everyone"
                : "Leave call"}
          </Button>
        </div>
        {actionError && (
          <p role="alert" className="mt-2 text-[10px] text-[#f0b9b9]">
            {actionError}
          </p>
        )}
      </div>
    </aside>
  );
}

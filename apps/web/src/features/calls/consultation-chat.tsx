import { ConnectionState } from "livekit-client";
import { MessageSquareText, Send, WifiOff } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import { useActiveConsultation } from "./active-consultation-context";

export function ConsultationChat({ compact = false }: { compact?: boolean }) {
  const {
    connectionState,
    messages,
    draft,
    setDraft,
    sendDraft,
    isSendingMessage,
    chatError,
    markChatRead,
    session,
  } = useActiveConsultation();
  const listRef = useRef<HTMLDivElement>(null);
  const connected = connectionState === ConnectionState.Connected;

  useEffect(() => {
    markChatRead();
  }, [markChatRead, messages.length]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (typeof list.scrollTo === "function") {
      list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
    } else {
      list.scrollTop = list.scrollHeight;
    }
  }, [messages.length]);

  return (
    <section
      aria-label="Call chat"
      className={cn("flex min-h-0 flex-col bg-white", compact ? "h-[56vh]" : "h-[520px]")}
    >
      <div className="border-b border-[#d7e1e8] bg-[#f9fbfc] px-3 py-2.5">
        <p className="flex items-center gap-2 text-[12px] font-medium text-[#173b57]">
          <MessageSquareText size={15} className="text-[#3f7ca6]" /> Live chat
        </p>
        <p className="mt-1 text-[10px] leading-4 text-[#667987]">
          Messages are available only during this call.
        </p>
      </div>

      <div
        ref={listRef}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-4"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="grid h-full min-h-36 place-items-center text-center">
            <div className="max-w-52">
              <MessageSquareText
                className="mx-auto text-[#83a5b9]"
                size={27}
                aria-hidden
              />
              <p className="mt-2 text-[12px] font-medium text-[#28475e]">
                No messages yet
              </p>
              <p className="mt-1 text-[10px] leading-4 text-[#667987]">
                Share a note with everyone currently in the room.
              </p>
            </div>
          </div>
        ) : (
          messages.map((message) => {
            const mine = message.from?.identity === session?.connection.identity;
            const sender = mine
              ? "You"
              : message.from?.name ??
                message.from?.identity.replace(/^(user|device):/, "") ??
                "Participant";
            return (
              <article
                key={`${message.from?.identity ?? "unknown"}:${message.id}`}
                className={cn("flex", mine ? "justify-end" : "justify-start")}
              >
                <div
                  className={cn(
                    "max-w-[88%] rounded-lg border px-3 py-2",
                    mine
                      ? "border-[#3f7ca6] bg-[#eaf2f7] text-[#173b57]"
                      : "border-[#d7e1e8] bg-white text-[#28475e]",
                  )}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[10px] font-medium">
                      {sender}
                    </span>
                    <time className="shrink-0 text-[9px] text-[#667987]">
                      {new Intl.DateTimeFormat(undefined, {
                        hour: "numeric",
                        minute: "2-digit",
                      }).format(message.timestamp)}
                    </time>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-[12px] leading-5">
                    {message.message}
                  </p>
                </div>
              </article>
            );
          })
        )}
      </div>

      <form
        className="border-t border-[#d7e1e8] p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void sendDraft();
        }}
      >
        {!connected && (
          <p className="mb-2 flex items-center gap-1.5 text-[10px] text-[#8a652b]">
            <WifiOff size={12} /> Messages can be sent after the call reconnects.
          </p>
        )}
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <label htmlFor={compact ? "dock-call-message" : "call-message"} className="sr-only">
              Message everyone in the call
            </label>
            <textarea
              id={compact ? "dock-call-message" : "call-message"}
              value={draft}
              maxLength={2_000}
              rows={2}
              placeholder="Message everyone"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void sendDraft();
                }
              }}
              className="min-h-16 w-full resize-none rounded-md border border-[#b9cbd6] bg-white px-3 py-2 text-[12px] leading-5 text-[#173b57] placeholder:text-[#8194a1]"
            />
            <p className="mt-1 text-right text-[9px] text-[#8194a1]">
              {draft.length}/2,000
            </p>
          </div>
          <Button
            type="submit"
            size="icon"
            aria-label="Send message"
            disabled={!connected || !draft.trim() || isSendingMessage}
          >
            <Send size={15} />
          </Button>
        </div>
        {chatError && (
          <p role="alert" className="mt-2 text-[10px] text-[#874343]">
            {chatError}
          </p>
        )}
      </form>
    </section>
  );
}

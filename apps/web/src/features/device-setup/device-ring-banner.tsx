import { Clock3, PhoneIncoming, Video } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../../components/ui/button";
import { formatRemaining, useCountdown } from "../../lib/use-countdown";
import { useDeviceSessionStore } from "../../stores/device-session-store";
import { useDeviceGateway } from "../device-gateway/device-gateway-context";

export function DeviceRingBanner() {
  const { ring, respondToRing } = useDeviceGateway();
  const [pending, setPending] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const remaining = useCountdown(ring?.expiresAt ?? new Date(0).toISOString());

  useEffect(() => {
    if (ring && remaining === 0) {
      useDeviceSessionStore.getState().setRing(null);
    }
  }, [remaining, ring]);

  if (!ring || remaining === 0) return null;

  async function respond(response: "accept" | "decline") {
    setPending(response);
    setError(null);
    try {
      await respondToRing(response);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The invitation could not be updated",
      );
    } finally {
      setPending(null);
    }
  }

  return (
    <aside
      aria-label="Incoming consultation call"
      aria-live="assertive"
      className="mt-5 overflow-hidden rounded-lg border border-[#b8cedb] bg-[#edf5f8] text-left"
    >
      <div className="flex items-center gap-3 border-b border-[#cbdde6] px-4 py-3">
        <span className="grid size-9 place-items-center rounded-full bg-white text-[#3f7ca6] ring-1 ring-[#c7d5de]">
          <PhoneIncoming size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-[#173b57]">
            {ring.agenda}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] capitalize text-[#667987]">
            <span className="normal-case">{ring.callerName}</span>{" "}
            <span>·</span>
            {ring.mode === "video" ? <Video size={12} /> : null}
            {ring.mode} call <span>·</span> <Clock3 size={12} />
            <span role="timer">{formatRemaining(remaining)}</span>
          </p>
        </div>
      </div>
      <div className="flex gap-2 px-4 py-3">
        <Button
          size="sm"
          variant="quiet"
          disabled={Boolean(pending)}
          onClick={() => void respond("decline")}
        >
          {pending === "decline" ? "Declining…" : "Decline"}
        </Button>
        <Button
          size="sm"
          disabled={Boolean(pending)}
          onClick={() => void respond("accept")}
        >
          {pending === "accept" ? "Accepting…" : "Accept & prepare"}
        </Button>
      </div>
      {error && (
        <p
          role="alert"
          className="border-t border-[#dababa] bg-[#fbf1f1] px-4 py-2 text-[11px] text-[#874343]"
        >
          {error}
        </p>
      )}
    </aside>
  );
}

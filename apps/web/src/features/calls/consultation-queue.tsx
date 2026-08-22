import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Clock3,
  CornerDownRight,
  LoaderCircle,
  ListOrdered,
  PhoneIncoming,
  RotateCcw,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api, apiErrorMessage } from "../../api/client";
import type {
  ConsultationQueueEntry,
  ConsultationQueueResponse,
} from "../../api/types";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from "../../components/ui/dialog";
import { formatRemaining, useCountdown } from "../../lib/use-countdown";
import { cn } from "../../lib/utils";
import { useAuth } from "../auth/auth-context";

type ConsultationQueueProps = {
  currentCallId?: string | null;
  variant?: "banner" | "rail";
  showEmpty?: boolean;
  onSwitch?: (entry: ConsultationQueueEntry) => Promise<void>;
  onOpen?: (entry: ConsultationQueueEntry) => void;
  switching?: boolean;
  switchError?: string | null;
};

function useConsultationQueueQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["consultation-queue"],
    queryFn: async () =>
      (await api.get<ConsultationQueueResponse>("/calls/queue")).data,
    enabled,
    refetchInterval: enabled ? 5_000 : false,
    // The room mounts both responsive queue views (one is CSS-hidden). Keep
    // those observers on one cache window so mounting the second view does
    // not immediately issue another identical request.
    staleTime: 4_000,
    refetchOnWindowFocus: false,
  });
}

export function ConsultationQueueDrawer(
  props: Pick<
    ConsultationQueueProps,
    "currentCallId" | "onSwitch" | "onOpen" | "switching" | "switchError"
  >,
) {
  const { user } = useAuth();
  const enabled = Boolean(user?.permissions.includes("call.join"));
  const queue = useConsultationQueueQuery(enabled);
  if (!enabled) return null;
  const count = queue.data?.entries.length ?? 0;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="secondary"
          size="sm"
          aria-label={`Open consultation queue, ${count} waiting`}
        >
          <ListOrdered size={15} /> Queue
          <span className="min-w-5 rounded-full bg-[#3f7ca6] px-1.5 py-0.5 text-[10px] tabular-nums text-white">
            {count}
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Consultation queue"
        description="Agenda-first requests for this browser session, ordered oldest first."
        className="max-w-lg"
      >
        <div className="p-4">
          <ConsultationQueue {...props} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ConsultationQueue({
  currentCallId = null,
  variant = "rail",
  showEmpty = variant === "rail",
  onSwitch,
  onOpen,
  switching = false,
  switchError = null,
}: ConsultationQueueProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const enabled = Boolean(user?.permissions.includes("call.join"));
  const queue = useConsultationQueueQuery(enabled);
  const respond = useMutation({
    mutationFn: async ({
      entry,
      response,
    }: {
      entry: ConsultationQueueEntry;
      response: "accept" | "decline";
    }) => {
      await api.post(`/calls/${entry.callId}/invitations/me/respond`, {
        response,
      });
      return { entry, response };
    },
    onSuccess: ({ entry, response }) => {
      void queryClient.invalidateQueries({ queryKey: ["consultation-queue"] });
      void queryClient.invalidateQueries({ queryKey: ["calls"] });
      if (response === "accept") {
        if (onOpen) onOpen(entry);
        else navigate(`/calls/${entry.callId}/live`);
      }
    },
  });

  if (!enabled) return null;
  if (queue.isPending) {
    return showEmpty ? (
      <QueueFrame count={null} variant={variant}>
        <p
          role="status"
          className="flex items-center gap-2 px-4 py-5 text-[11px] text-[#667987]"
        >
          <LoaderCircle
            size={14}
            className="animate-spin motion-reduce:animate-none"
          />
          Loading consultation queue…
        </p>
      </QueueFrame>
    ) : null;
  }
  if (queue.isError) {
    return (
      <QueueFrame count={null} variant={variant}>
        <div role="alert" className="px-4 py-4 text-[11px] text-[#874343]">
          <p>The consultation queue could not be loaded.</p>
          <Button
            className="mt-2"
            size="sm"
            variant="quiet"
            onClick={() => void queue.refetch()}
          >
            <RotateCcw size={13} /> Try again
          </Button>
        </div>
      </QueueFrame>
    );
  }
  if (!queue.data.entries.length) {
    return showEmpty ? (
      <QueueFrame count={0} variant={variant}>
        <div className="px-4 py-5 text-[11px] leading-5 text-[#667987]">
          <p className="font-medium text-[#435d70]">Queue clear</p>
          <p>No teammates are waiting for this browser session.</p>
        </div>
      </QueueFrame>
    ) : null;
  }

  async function activate(entry: ConsultationQueueEntry) {
    if (currentCallId && entry.callId !== currentCallId && onSwitch) {
      await onSwitch(entry);
      return;
    }
    if (entry.invitationStatus === "invited") {
      respond.mutate({ entry, response: "accept" });
      return;
    }
    if (onOpen) onOpen(entry);
    else navigate(`/calls/${entry.callId}/live`);
  }

  return (
    <QueueFrame count={queue.data.entries.length} variant={variant}>
      <ol className="divide-y divide-[#d7e5eb]">
        {queue.data.entries.map((entry, index) => (
          <QueueRow
            key={entry.invitationId}
            entry={entry}
            index={index}
            current={entry.callId === currentCallId}
            hasLocalCurrent={Boolean(currentCallId)}
            pending={respond.isPending || switching}
            onActivate={() => void activate(entry)}
            onDecline={() => respond.mutate({ entry, response: "decline" })}
          />
        ))}
      </ol>
      {respond.isError && (
        <p
          role="alert"
          className="border-t border-[#dababa] bg-[#fbf1f1] px-4 py-2 text-[11px] text-[#874343]"
        >
          {apiErrorMessage(respond.error)}
        </p>
      )}
      {switching && (
        <p
          role="status"
          className="flex items-center gap-2 border-t border-[#cbdde6] bg-[#edf5f8] px-4 py-2 text-[11px] text-[#435d70]"
        >
          <LoaderCircle
            size={13}
            className="animate-spin motion-reduce:animate-none"
          />
          Securing the next room before leaving this one…
        </p>
      )}
      {switchError && (
        <p
          role="alert"
          className="border-t border-[#dababa] bg-[#fbf1f1] px-4 py-2 text-[11px] text-[#874343]"
        >
          Switch failed. The current room is still connected. {switchError}
        </p>
      )}
    </QueueFrame>
  );
}

function QueueFrame({
  count,
  variant,
  children,
}: {
  count: number | null;
  variant: "banner" | "rail";
  children: React.ReactNode;
}) {
  return (
    <aside
      aria-label="Consultation queue"
      className={cn(
        "overflow-hidden border border-[#b8cedb] bg-[#f7fafb]",
        variant === "banner"
          ? "mb-5 rounded-lg shadow-[0_10px_28px_rgba(23,59,87,.06)]"
          : "rounded-md",
      )}
    >
      <div className="flex items-center gap-2 border-b border-[#cbdde6] bg-[#edf5f8] px-4 py-2.5">
        <PhoneIncoming size={15} className="text-[#3f7ca6]" />
        <div>
          <p className="text-[12px] font-medium text-[#28475e]">
            Consultation queue
          </p>
          <p className="text-[9px] uppercase tracking-[.1em] text-[#667987]">
            Oldest request first
          </p>
        </div>
        {count !== null && (
          <span
            aria-label={`${count} consultations waiting`}
            aria-live="polite"
            className="ml-auto min-w-6 rounded-full bg-[#3f7ca6] px-2 py-0.5 text-center text-[10px] tabular-nums text-white"
          >
            {count}
          </span>
        )}
      </div>
      {children}
    </aside>
  );
}

function QueueRow({
  entry,
  index,
  current,
  hasLocalCurrent,
  pending,
  onActivate,
  onDecline,
}: {
  entry: ConsultationQueueEntry;
  index: number;
  current: boolean;
  hasLocalCurrent: boolean;
  pending: boolean;
  onActivate: () => void;
  onDecline: () => void;
}) {
  const remaining = useCountdown(entry.expiresAt);
  const lifetimeSeconds = Math.max(
    0,
    Math.floor(
      (new Date(entry.expiresAt).getTime() -
        new Date(entry.createdAt).getTime()) /
        1_000,
    ),
  );
  const waitingMinutes = Math.max(
    0,
    Math.floor((lifetimeSeconds - remaining) / 60),
  );
  const waitingLabel =
    waitingMinutes === 0
      ? "Waiting under 1 min"
      : `Waiting ${waitingMinutes} min`;
  const actionLabel = current
    ? "Current"
    : hasLocalCurrent
      ? "Switch"
      : entry.action === "rejoin"
        ? "Rejoin"
        : "Join";
  return (
    <li
      className={cn(
        "relative grid grid-cols-[2rem_1fr] gap-2 px-3 py-3",
        current && "bg-white ring-1 ring-inset ring-[#3f7ca6]",
      )}
    >
      <div className="relative flex justify-center">
        <span
          className={cn(
            "z-10 grid size-6 place-items-center rounded-full border bg-white text-[10px] tabular-nums",
            current
              ? "border-[#3f7ca6] font-semibold text-[#285f82]"
              : "border-[#c7d5de] text-[#667987]",
          )}
        >
          {index + 1}
        </span>
        <span
          className="absolute bottom-[-12px] top-6 w-px bg-[#d7e1e8] last:hidden"
          aria-hidden
        />
      </div>
      <div className="min-w-0">
        <p className="text-[13px] font-medium leading-5 text-[#173b57]">
          {entry.agenda}
        </p>
        {entry.legacyAgenda && (
          <p className="mt-1 text-[10px] text-[#8a6a32]">
            Legacy call · agenda unavailable
          </p>
        )}
        <p className="mt-1 truncate text-[10px] text-[#667987]">
          {entry.caller.displayName} · {entry.caller.endpointLabel}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-1 text-[10px] capitalize text-[#667987]">
          <Clock3 size={11} /> {waitingLabel}
          <span>·</span>
          <span role="timer">expires in {formatRemaining(remaining)}</span>
          <span>·</span> {entry.mode}
          <span>·</span> capture {entry.recordingMode}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            disabled={pending || current || remaining === 0}
            title={current ? (entry.actionReason ?? undefined) : undefined}
            onClick={onActivate}
          >
            {actionLabel === "Switch" && <CornerDownRight size={13} />}
            {actionLabel}
          </Button>
          {current && entry.actionReason && (
            <span className="text-[10px] text-[#667987]">
              {entry.actionReason}
            </span>
          )}
          {!current && entry.invitationStatus === "invited" && (
            <Button
              size="sm"
              variant="quiet"
              disabled={pending}
              onClick={onDecline}
            >
              <X size={13} /> Decline
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

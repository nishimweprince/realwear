import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Clock3, PhoneIncoming, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api, apiErrorMessage } from "../../api/client";
import type { CallInvitation } from "../../api/types";
import { Button } from "../../components/ui/button";
import { useAuth } from "../auth/auth-context";

export function InvitationCenter() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const enabled = Boolean(user?.permissions.includes("call.join"));
  const invitations = useQuery({
    queryKey: ["call-invitations"],
    queryFn: async () =>
      (await api.get<CallInvitation[]>("/calls/invitations")).data,
    enabled,
    refetchInterval: enabled ? 5_000 : false,
    staleTime: 0,
  });
  const respond = useMutation({
    mutationFn: async ({
      invitation,
      response,
    }: {
      invitation: CallInvitation;
      response: "accept" | "decline";
    }) => {
      await api.post(`/calls/${invitation.callId}/invitations/me/respond`, {
        response,
      });
      return { invitation, response };
    },
    onSuccess: ({ invitation, response }) => {
      void queryClient.invalidateQueries({ queryKey: ["call-invitations"] });
      if (response === "accept") navigate(`/calls/${invitation.callId}/live`);
    },
  });

  if (!enabled || !invitations.data?.length) return null;

  return (
    <aside
      className="mb-5 overflow-hidden rounded-lg border border-[#b8cedb] bg-[#edf5f8] shadow-[0_10px_28px_rgba(23,59,87,.06)]"
      aria-label="Consultation invitations"
      aria-live="polite"
    >
      <div className="flex items-center gap-2 border-b border-[#cbdde6] px-4 py-2.5 text-[12px] font-medium text-[#28475e]">
        <BellRing size={15} />
        Incoming consultations
        <span className="ml-auto rounded-full bg-[#3f7ca6] px-2 py-0.5 text-[10px] text-white">
          {invitations.data.length}
        </span>
      </div>
      <div className="divide-y divide-[#d7e5eb]">
        {invitations.data.map((invitation) => (
          <div
            key={invitation.id}
            className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center"
          >
            <div className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-[#3f7ca6] ring-1 ring-[#c7d5de]">
              <PhoneIncoming size={17} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-[#173b57]">
                {invitation.host
                  ? `${invitation.host.firstName} ${invitation.host.lastName}`
                  : "A teammate"}{" "}
                is starting a {invitation.call.mode} consultation
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[#667987]">
                <Clock3 size={12} />
                Invitation expires{" "}
                {new Date(invitation.expiresAt).toLocaleTimeString([], {
                  hour: "numeric",
                  minute: "2-digit",
                })}
                {invitation.call.recordingMode !== "off" &&
                  ` · Capture: ${invitation.call.recordingMode}`}
              </p>
            </div>
            <div className="flex gap-2">
              {invitation.status === "accepted" ? (
                <Button
                  size="sm"
                  onClick={() => navigate(`/calls/${invitation.callId}/live`)}
                >
                  Join room
                </Button>
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="quiet"
                    disabled={respond.isPending}
                    onClick={() =>
                      respond.mutate({ invitation, response: "decline" })
                    }
                  >
                    <X size={14} /> Decline
                  </Button>
                  <Button
                    size="sm"
                    disabled={respond.isPending}
                    onClick={() =>
                      respond.mutate({ invitation, response: "accept" })
                    }
                  >
                    Accept &amp; prepare
                  </Button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      {respond.isError && (
        <p className="border-t border-[#dababa] bg-[#fbf1f1] px-4 py-2 text-[11px] text-[#874343]">
          {apiErrorMessage(respond.error)}
        </p>
      )}
    </aside>
  );
}

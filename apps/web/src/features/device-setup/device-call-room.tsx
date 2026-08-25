import { useMutation } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { apiErrorMessage, deviceApi } from "../../api/client";
import type { CallConnectionResponse, CallParticipant } from "../../api/types";
import { Button } from "../../components/ui/button";
import { useDeviceSessionStore } from "../../stores/device-session-store";
import {
  DevicePreflight,
  type DeviceSelection,
} from "../calls/device-preflight";
import { FakeCallStage } from "../calls/fake-call-stage";
import { LiveKitCallStage } from "../calls/livekit-call-stage";
import { useDeviceGateway } from "../device-gateway/device-gateway-context";

export function DeviceCallRoom({
  callId,
  mode,
}: {
  callId: string;
  mode: "audio" | "video";
}) {
  const gateway = useDeviceGateway();
  const [joined, setJoined] = useState<{
    response: CallConnectionResponse;
    selection: DeviceSelection;
  } | null>(null);
  const handleCallEnded = useDeviceSessionStore(
    (state) => state.handleCallEnded,
  );
  const leaveLocal = () =>
    useDeviceSessionStore.getState().setActiveCallId(null);
  const leaveCall = useMutation({
    mutationFn: async () => {
      await gateway.ensureAccessToken();
      await deviceApi
        .post(`/device/calls/${callId}/leave`)
        .catch(() => undefined);
    },
    onSettled: leaveLocal,
  });
  const join = useMutation({
    mutationFn: async (selection: DeviceSelection) => {
      await gateway.ensureAccessToken();
      return {
        response: (
          await deviceApi.post<CallConnectionResponse>(
            `/device/calls/${callId}/join`,
          )
        ).data,
        selection,
      };
    },
    onSuccess: setJoined,
  });

  if (!joined) {
    return (
      <div className="p-5 text-left sm:p-7">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <p className="equipment-label text-[#667987]">
              Incoming consultation
            </p>
            <h1 className="mt-2 text-2xl font-medium text-[#173b57]">
              Prepare to join
            </h1>
          </div>
          <Button variant="quiet" size="sm" onClick={leaveLocal}>
            Leave
          </Button>
        </div>
        <DevicePreflight
          mode={mode}
          simulated={import.meta.env.VITE_MEDIA_PROVIDER === "fake"}
          onReady={(selection) => join.mutate(selection)}
        />
        {join.isPending && (
          <p className="mt-4 flex items-center justify-center gap-2 text-[12px] text-[#667987]">
            <LoaderCircle className="animate-spin" size={15} /> Issuing secure
            room access…
          </p>
        )}
        {join.isError && (
          <p
            role="alert"
            className="mx-auto mt-4 max-w-xl rounded-md bg-[#fbf1f1] p-3 text-center text-[12px] text-[#874343]"
          >
            {apiErrorMessage(join.error)}
          </p>
        )}
      </div>
    );
  }

  const { call, connection } = joined.response;
  const fakeParticipant: CallParticipant = {
    id: connection.identity,
    participantType: "device",
    userId: null,
    deviceId: connection.identity.replace(/^device:/, ""),
    contactId: null,
    joinedAt: new Date().toISOString(),
    leftAt: null,
    role: "participant",
    displayName: "This device",
    mediaIdentity: connection.identity,
    mediaParticipantSid: null,
  };

  return (
    <div className="p-4 text-left sm:p-5">
      <header className="mb-4 border-b border-[#d7e1e8] pb-4">
        <p className="equipment-label text-[#667987]">Live consultation</p>
        <h1 className="mt-2 text-2xl font-medium text-[#173b57]">
          {call.mode === "video" ? "Video" : "Audio"} field session
        </h1>
      </header>
      {connection.provider === "livekit" ? (
        <LiveKitCallStage
          call={call}
          connection={connection}
          devices={joined.selection}
          ending={leaveCall.isPending}
          endLabel="Leave call"
          onRoomEnded={() =>
            handleCallEnded({
              callId,
              status: "ended",
              endReason: null,
              endedAt: new Date().toISOString(),
            })
          }
          onEnd={() => leaveCall.mutate()}
        />
      ) : (
        <FakeCallStage
          call={call}
          participants={[fakeParticipant]}
          ending={leaveCall.isPending}
          endLabel="Leave call"
          onEnd={() => leaveCall.mutate()}
        />
      )}
    </div>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Flashlight, Minus, Plus, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, apiErrorMessage } from "../../api/client";
import type {
  CallParticipant,
  ControlAction,
  ControlGrant,
} from "../../api/types";
import { Can } from "../../components/permissions/can";
import { Button } from "../../components/ui/button";
import { useAuth } from "../auth/auth-context";

export function ControlCustodyPanel({
  callId,
  participants,
  onCapture,
}: {
  callId: string;
  participants: CallParticipant[];
  onCapture: () => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [now, setNow] = useState(() => Date.now());
  const [zoom, setZoom] = useState(1);
  const [torch, setTorch] = useState(false);
  const deviceParticipants = participants.filter(
    (participant) => participant.deviceId && !participant.leftAt,
  );
  const device = deviceParticipants[0];
  const deviceId = device?.deviceId;
  const grants = useQuery({
    queryKey: ["control-grants", callId],
    queryFn: async () =>
      (await api.get<ControlGrant[]>(`/calls/${callId}/control-grants`)).data,
    refetchInterval: 2_000,
  });
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const latest = useMemo(
    () =>
      (grants.data ?? []).find(
        (grant) => !deviceId || grant.deviceId === deviceId,
      ),
    [deviceId, grants.data],
  );
  const open = latest && !latest.releasedAt ? latest : null;
  const request = useMutation({
    mutationFn: () =>
      api.post(`/calls/${callId}/control-grants`, {
        deviceId: device!.deviceId,
        actions: ["zoom", "torch", "capture"],
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["control-grants", callId] }),
  });
  const issue = useMutation({
    mutationFn: async ({
      action,
      args,
    }: {
      action: ControlAction;
      args: Record<string, unknown>;
    }) =>
      (
        await api.post(`/calls/${callId}/control-grants/${open!.id}/actions`, {
          action,
          args,
        })
      ).data as {
        v: 1;
        grantId: string;
        seq: number;
        action: ControlAction;
        args: Record<string, unknown>;
      },
    onSuccess: (frame) => {
      window.dispatchEvent(
        new CustomEvent("fieldline:control-frame", { detail: frame }),
      );
      if (frame.action === "capture") onCapture();
    },
  });
  const revoke = useMutation({
    mutationFn: () =>
      api.post(`/calls/${callId}/control-grants/${open!.id}/revoke`),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["control-grants", callId] }),
  });
  const remaining = open
    ? Math.max(0, Math.ceil((new Date(open.expiresAt).getTime() - now) / 1000))
    : 0;
  const holdsCustody =
    open &&
    open.holderUserId === user?.id &&
    ["granted", "active"].includes(open.status);

  return (
    <section
      className="border-t border-[#e1e8ed] pt-4"
      aria-label="Camera control custody"
    >
      <div className="rounded-lg border border-[#b9cedb] bg-[#f6f9fb] p-3">
        <p className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[.08em] text-[#3f6178]">
          <ShieldCheck size={14} /> Control custody
        </p>
        {!device ? (
          <p className="mt-2 text-[11px] leading-5 text-[#667987]">
            Control is unavailable because no headset device is active in this
            consultation.
          </p>
        ) : open ? (
          <div className="mt-2 space-y-1 text-[11px] text-[#435d70]">
            <p className="font-medium text-[#173b57]">{open.deviceLabel}</p>
            <p>{custodyCopy(open.status, open.holderName)}</p>
            <p>
              Actions:{" "}
              {(open.grantedActions.length
                ? open.grantedActions
                : open.requestedActions
              ).join(", ")}
            </p>
            <p role="timer">
              {remaining > 0
                ? `${open.status === "requested" ? "Request expires in" : "Time remaining"} ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`
                : open.status === "requested"
                  ? "The request expired without a response from the wearer."
                  : "The grant has reached its time limit."}
            </p>
          </div>
        ) : latest ? (
          <div className="mt-2 text-[11px] leading-5 text-[#667987]">
            <p className="font-medium capitalize text-[#173b57]">
              Control {latest.status}
            </p>
            <p>
              {latest.status === "lapsed"
                ? "The time-boxed grant ended normally. Request another when needed."
                : "Custody was released. The headset no longer accepts this grant id."}
            </p>
          </div>
        ) : (
          <p className="mt-2 text-[11px] leading-5 text-[#667987]">
            {device.displayName} is available. Requesting control asks the
            wearer; it does not seize the camera.
          </p>
        )}
      </div>

      <div className="mt-3 rounded-lg border border-[#d7e1e8] p-3">
        <p className="text-[12px] font-medium text-[#173b57]">
          Camera controls
        </p>
        {!device ? (
          <p className="mt-1 text-[10px] text-[#667987]">
            Disabled: no device participant.
          </p>
        ) : !open ? (
          <Can permission="call.control">
            <Button
              className="mt-3 w-full"
              size="sm"
              disabled={request.isPending}
              onClick={() => request.mutate()}
            >
              {request.isPending
                ? "Sending request…"
                : "Request wearer control"}
            </Button>
          </Can>
        ) : !holdsCustody ? (
          <p className="mt-1 text-[10px] leading-4 text-[#667987]">
            {open.status === "requested"
              ? "Disabled: waiting for the wearer to grant control by voice."
              : "Disabled: this grant is held by another observer."}
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#435d70]">
                Zoom {zoom.toFixed(1)}×
              </span>
              <div className="flex gap-1">
                <Button
                  size="icon"
                  variant="secondary"
                  aria-label="Zoom out"
                  disabled={
                    issue.isPending ||
                    remaining <= 0 ||
                    !open.grantedActions.includes("zoom")
                  }
                  onClick={() => {
                    const level = Math.max(1, zoom - 0.5);
                    setZoom(level);
                    issue.mutate({ action: "zoom", args: { level } });
                  }}
                >
                  <Minus size={14} />
                </Button>
                <Button
                  size="icon"
                  variant="secondary"
                  aria-label="Zoom in"
                  disabled={
                    issue.isPending ||
                    remaining <= 0 ||
                    !open.grantedActions.includes("zoom")
                  }
                  onClick={() => {
                    const level = Math.min(5, zoom + 0.5);
                    setZoom(level);
                    issue.mutate({ action: "zoom", args: { level } });
                  }}
                >
                  <Plus size={14} />
                </Button>
              </div>
            </div>
            <Button
              size="sm"
              variant="secondary"
              className="w-full"
              disabled={
                issue.isPending ||
                remaining <= 0 ||
                !open.grantedActions.includes("torch")
              }
              onClick={() => {
                const enabled = !torch;
                setTorch(enabled);
                issue.mutate({ action: "torch", args: { enabled } });
              }}
            >
              <Flashlight size={14} /> Torch {torch ? "off" : "on"}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="w-full"
              disabled={
                issue.isPending ||
                remaining <= 0 ||
                !open.grantedActions.includes("capture")
              }
              onClick={() => issue.mutate({ action: "capture", args: {} })}
            >
              <Camera size={14} /> Trigger capture
            </Button>
            <Can permission="call.control">
              <Button
                size="sm"
                variant="quiet"
                className="w-full"
                disabled={revoke.isPending}
                onClick={() => revoke.mutate()}
              >
                Release control
              </Button>
            </Can>
          </div>
        )}
        {(request.isError || issue.isError || revoke.isError) && (
          <p role="alert" className="mt-2 text-[10px] text-[#874343]">
            {apiErrorMessage(request.error ?? issue.error ?? revoke.error)}
          </p>
        )}
      </div>
    </section>
  );
}

function custodyCopy(status: ControlGrant["status"], holderName: string) {
  switch (status) {
    case "requested":
      return `${holderName} requested control; the wearer has not granted it.`;
    case "granted":
      return `The wearer granted ${holderName} custody. No action has executed yet.`;
    case "active":
      return `${holderName} holds active camera custody.`;
    case "revoked":
      return "Custody was revoked.";
    case "lapsed":
      return "Custody lapsed at its time limit.";
  }
}

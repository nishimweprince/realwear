import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock3,
  FileLock2,
  Image as ImageIcon,
  LoaderCircle,
  Radio,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api, apiErrorMessage } from "../../api/client";
import type {
  Call,
  CallAsset,
  CallConnectionResponse,
  CallParticipant,
  ConsultationQueueEntry,
  ScreenshotRequest,
} from "../../api/types";
import { ErrorState, LoadingState } from "../../components/state/state-panel";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { describeEndReason, formatDuration } from "../../lib/utils";
import { AssetGallery } from "./asset-gallery";
import { DevicePreflight, type DeviceSelection } from "./device-preflight";
import { FakeCallStage } from "./fake-call-stage";
import { LiveKitCallStage } from "./livekit-call-stage";
import { ControlCustodyPanel } from "./control-custody-panel";
import {
  ConsultationQueue,
  ConsultationQueueDrawer,
} from "./consultation-queue";
import { switchConsultation } from "./consultation-switch";

type ConsultationRouteState = {
  consultationSwitch?: {
    callId: string;
    connection: CallConnectionResponse["connection"];
    devices: DeviceSelection;
  };
};

export function ConsultationRoomPage() {
  const { id } = useParams();
  return <ConsultationRoom key={id} id={id} />;
}

function ConsultationRoom({ id }: { id: string | undefined }) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const switchedSession = (location.state as ConsultationRouteState | null)
    ?.consultationSwitch;
  const initialSwitchedSession =
    switchedSession?.callId === id ? switchedSession : null;
  const [connection, setConnection] = useState<
    CallConnectionResponse["connection"] | null
  >(initialSwitchedSession?.connection ?? null);
  const [devices, setDevices] = useState<DeviceSelection | null>(
    initialSwitchedSession?.devices ?? null,
  );
  const [captureMessage, setCaptureMessage] = useState<string | null>(null);
  const [remoteEndDetected, setRemoteEndDetected] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const call = useQuery({
    queryKey: ["call", id],
    queryFn: async () => (await api.get<Call>(`/calls/${id}`)).data,
    refetchInterval: (query) =>
      ["ringing", "active"].includes(query.state.data?.status ?? "")
        ? 5_000
        : false,
  });
  const participants = useQuery({
    queryKey: ["call-participants", id],
    queryFn: async () =>
      (await api.get<CallParticipant[]>(`/calls/${id}/participants`)).data,
    enabled: Boolean(connection),
    refetchInterval: connection ? 3_000 : false,
  });
  const assets = useQuery({
    queryKey: ["call-assets", id],
    queryFn: async () =>
      (await api.get<CallAsset[]>(`/calls/${id}/assets`)).data,
    enabled: Boolean(connection) || call.data?.status === "ended",
    refetchInterval:
      connection && call.data?.status === "active" ? 4_000 : false,
  });
  const join = useMutation({
    mutationFn: async (selection: DeviceSelection) => {
      const response = (
        await api.post<CallConnectionResponse>(`/calls/${id}/join`)
      ).data;
      return { response, selection };
    },
    onSuccess: ({ response, selection }) => {
      setConnection(response.connection);
      setDevices(selection);
      queryClient.setQueryData(["call", id], response.call);
      void queryClient.invalidateQueries({
        queryKey: ["call-participants", id],
      });
      void queryClient.invalidateQueries({ queryKey: ["call-invitations"] });
    },
  });
  const end = useMutation({
    mutationFn: async () => (await api.post<Call>(`/calls/${id}/end`)).data,
    onSuccess: (endedCall) => {
      queryClient.setQueryData(["call", id], endedCall);
      setConnection(null);
      void queryClient.invalidateQueries({ queryKey: ["calls"] });
      void queryClient.invalidateQueries({
        queryKey: ["call-participants", id],
      });
      void queryClient.invalidateQueries({ queryKey: ["call-assets", id] });
    },
  });
  const switchCall = useMutation({
    mutationFn: async (entry: ConsultationQueueEntry) => {
      if (!id || !devices) throw new Error("The current room is not connected");
      const currentDevices = devices;
      setSwitchError(null);
      const target = await switchConsultation(id, entry.callId);
      return { entry, target, currentDevices };
    },
    onSuccess: ({ entry, target, currentDevices }) => {
      void queryClient.invalidateQueries({ queryKey: ["consultation-queue"] });
      void queryClient.invalidateQueries({ queryKey: ["calls"] });
      void queryClient.invalidateQueries({ queryKey: ["call-invitations"] });
      void queryClient.invalidateQueries({ queryKey: ["call", id] });
      void queryClient.invalidateQueries({
        queryKey: ["call", entry.callId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["call-participants", id],
      });
      void queryClient.invalidateQueries({
        queryKey: ["call-participants", entry.callId],
      });
      navigate(`/calls/${entry.callId}/live`, {
        state: {
          consultationSwitch: {
            callId: entry.callId,
            connection: target.connection,
            devices: currentDevices,
          },
        } satisfies ConsultationRouteState,
      });
    },
    onError: (error) => setSwitchError(apiErrorMessage(error)),
  });
  const capture = useMutation({
    mutationFn: async () => {
      if (!id || !connection)
        throw new Error("The media room is not connected");
      setCaptureMessage(null);
      const pending = (
        await api.post<ScreenshotRequest>(`/calls/${id}/screenshots`)
      ).data;
      if (pending.upload.cloudName === "test-cloud") {
        await api.post(
          `/calls/${id}/screenshots/${pending.asset.id}/complete`,
          {
            providerAssetId: `asset-${pending.asset.id}`,
            publicId: pending.upload.publicId,
            version: 1,
            signature: "verified-test-signature",
            resourceType: "image",
            deliveryType: "authenticated",
            format: "jpg",
            contentType: "image/jpeg",
            bytes: 1024,
          },
        );
        return;
      }

      const video = document.querySelector<HTMLVideoElement>(
        "video[data-consultation-video='true']",
      );
      if (!video || !video.videoWidth || !video.videoHeight) {
        throw new Error("No active video tile is available to capture");
      }
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Screenshot capture is unavailable");
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (result) =>
            result ? resolve(result) : reject(new Error("Capture failed")),
          "image/jpeg",
          0.9,
        ),
      );
      const body = new FormData();
      body.append("file", blob, `consultation-${pending.asset.id}.jpg`);
      body.append("api_key", pending.upload.apiKey);
      body.append("timestamp", String(pending.upload.timestamp));
      body.append("signature", pending.upload.signature);
      body.append("public_id", pending.upload.publicId);
      body.append("type", pending.upload.deliveryType);
      const uploadResponse = await fetch(
        `https://api.cloudinary.com/v1_1/${pending.upload.cloudName}/image/upload`,
        { method: "POST", body },
      );
      if (!uploadResponse.ok) throw new Error("Cloudinary upload failed");
      const uploaded = (await uploadResponse.json()) as {
        asset_id: string;
        public_id: string;
        version: number;
        signature: string;
        resource_type: "image";
        type: string;
        format: string;
        bytes: number;
      };
      await api.post(`/calls/${id}/screenshots/${pending.asset.id}/complete`, {
        providerAssetId: uploaded.asset_id,
        publicId: uploaded.public_id,
        version: uploaded.version,
        signature: uploaded.signature,
        resourceType: uploaded.resource_type,
        deliveryType: uploaded.type,
        format: uploaded.format,
        contentType: blob.type,
        bytes: uploaded.bytes,
      });
    },
    onSuccess: () => {
      setCaptureMessage("Screenshot secured in the evidence rail.");
      void queryClient.invalidateQueries({ queryKey: ["call-assets", id] });
    },
    onError: (error) => setCaptureMessage(apiErrorMessage(error)),
  });

  if (call.isPending)
    return (
      <div className="panel">
        <LoadingState label="Preparing consultation" />
      </div>
    );
  if (call.isError)
    return (
      <div className="panel">
        <ErrorState onRetry={() => void call.refetch()} />
      </div>
    );

  if (["ended", "failed"].includes(call.data.status)) {
    return (
      <div className="mx-auto max-w-2xl panel overflow-hidden">
        <div className="border-b border-[#d7e1e8] bg-[#f6f9fb] p-5">
          <Badge>{call.data.status}</Badge>
          <h1 className="mt-3 text-2xl font-medium text-[#173b57]">
            Consultation {call.data.status}
          </h1>
          <p className="mt-2 text-[15px] font-medium text-[#28475e]">
            {call.data.agenda?.trim() || "Agenda not recorded"}
          </p>
          <p className="mt-2 text-[12px] text-[#667987]">
            Duration {formatDuration(call.data.startedAt, call.data.endedAt)} ·{" "}
            {describeEndReason(call.data.endReason)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-[12px] leading-5 text-[#667987]">
            Participant history and protected evidence remain available in the
            consultation record.
          </p>
          <div className="mt-4 flex gap-2">
            <Button asChild>
              <Link to={`/calls/${id}`}>Open consultation record</Link>
            </Button>
            <Button variant="secondary" onClick={() => navigate("/calls")}>
              All consultations
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (remoteEndDetected) {
    return (
      <div
        role="status"
        className="mx-auto grid min-h-56 max-w-2xl place-items-center panel p-6 text-center"
      >
        <div>
          <LoaderCircle
            className="mx-auto animate-spin text-[#3f7ca6]"
            size={26}
          />
          <h1 className="mt-3 text-xl font-medium text-[#173b57]">
            Consultation ended
          </h1>
          <p className="mt-2 text-[12px] text-[#667987]">
            Loading the final session details…
          </p>
        </div>
      </div>
    );
  }

  if (!connection || !devices) {
    return (
      <div className="space-y-5">
        <Button asChild variant="quiet" size="sm" className="-ml-2">
          <Link to="/calls">
            <ArrowLeft size={15} /> Consultations
          </Link>
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[11px] text-[#667987]">
            <Badge>{call.data.status}</Badge>
            <span>{call.data.mode} session</span>
            <span>·</span>
            <span>Capture: {call.data.recordingMode}</span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[10px] text-[#667987]">
            <FileLock2 size={13} /> Short-lived room access
          </span>
        </div>
        <div className="mx-auto w-full max-w-xl border-l-2 border-[#3f7ca6] bg-white px-4 py-3">
          <p className="equipment-label text-[#667987]">Consultation agenda</p>
          <h1 className="mt-1 text-lg font-medium leading-7 text-[#173b57]">
            {call.data.agenda?.trim() || "Agenda not recorded"}
          </h1>
        </div>
        <DevicePreflight
          mode={call.data.mode}
          simulated={import.meta.env.VITE_MEDIA_PROVIDER === "fake"}
          onReady={(selection) => join.mutate(selection)}
        />
        {join.isPending && (
          <p className="flex items-center justify-center gap-2 text-[12px] text-[#667987]">
            <LoaderCircle className="animate-spin" size={15} /> Issuing secure
            room access…
          </p>
        )}
        {join.isError && (
          <p
            role="alert"
            className="mx-auto max-w-xl rounded-md bg-[#fbf1f1] p-3 text-center text-[12px] text-[#874343]"
          >
            {apiErrorMessage(join.error)}
          </p>
        )}
      </div>
    );
  }

  const captureControl =
    call.data.recordingMode === "screenshots" ? (
      <Button
        variant="secondary"
        size="sm"
        disabled={capture.isPending || call.data.mode !== "video"}
        title={
          call.data.mode !== "video"
            ? "Screenshots require a video consultation"
            : undefined
        }
        onClick={() => capture.mutate()}
      >
        <Camera size={15} /> {capture.isPending ? "Securing…" : "Capture still"}
      </Button>
    ) : null;

  return (
    <div className="space-y-4">
      <header className="flex flex-col justify-between gap-3 border-b border-[#d7e1e8] pb-4 sm:flex-row sm:items-end">
        <div>
          <p className="equipment-label text-[#667987]">Live consultation</p>
          <h1 className="mt-2 max-w-4xl text-2xl font-medium leading-8 text-[#173b57]">
            {call.data.agenda?.trim() || "Agenda not recorded"}
          </h1>
          <p className="mt-1 text-[11px] capitalize text-[#667987]">
            {call.data.mode} field session
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[#667987]">
          <Badge>{call.data.status}</Badge>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck size={14} /> Same-organization room
          </span>
        </div>
      </header>

      <div className="xl:hidden">
        <ConsultationQueueDrawer
          currentCallId={id}
          switching={switchCall.isPending}
          switchError={switchError}
          onSwitch={async (entry) => {
            await switchCall.mutateAsync(entry);
          }}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <main className="min-w-0">
          {connection.provider === "livekit" ? (
            <LiveKitCallStage
              key={id}
              call={call.data}
              connection={connection}
              devices={devices}
              ending={end.isPending}
              onRoomEnded={() => {
                setRemoteEndDetected(true);
                setConnection(null);
                void call.refetch();
              }}
              onEnd={() => end.mutate()}
            >
              {captureControl}
            </LiveKitCallStage>
          ) : (
            <FakeCallStage
              key={id}
              call={call.data}
              participants={participants.data ?? []}
              ending={end.isPending}
              onEnd={() => end.mutate()}
            >
              {captureControl}
            </FakeCallStage>
          )}
          {(captureMessage || end.isError) && (
            <p
              role="status"
              className="mt-3 rounded-md border border-[#c7d5de] bg-white px-3 py-2 text-[11px] text-[#435d70]"
            >
              {end.isError ? apiErrorMessage(end.error) : captureMessage}
            </p>
          )}
        </main>

        <aside className="panel self-start overflow-hidden xl:sticky xl:top-16">
          <div className="hidden border-b border-[#d7e1e8] p-3 xl:block">
            <ConsultationQueue
              currentCallId={id}
              switching={switchCall.isPending}
              switchError={switchError}
              onSwitch={async (entry) => {
                await switchCall.mutateAsync(entry);
              }}
            />
          </div>
          <div className="panel-label flex items-center justify-between">
            Evidence rail
            <span className="normal-case tracking-normal text-[#667987]">
              {(assets.data ?? []).length} items
            </span>
          </div>
          <div className="space-y-5 p-4">
            <div className="grid grid-cols-3 gap-2">
              <EvidenceFact
                icon={Users}
                label="People"
                value={String(
                  participants.data?.filter((item) => !item.leftAt).length ?? 0,
                )}
              />
              <EvidenceFact
                icon={Clock3}
                label="State"
                value={call.data.status}
              />
              <EvidenceFact
                icon={call.data.recordingMode === "full" ? Radio : ImageIcon}
                label="Capture"
                value={call.data.recordingMode}
              />
            </div>
            <div className="border-t border-[#e1e8ed] pt-4">
              <ControlCustodyPanel
                callId={id!}
                participants={participants.data ?? []}
                onCapture={() => capture.mutate()}
              />
            </div>
            <div className="border-t border-[#e1e8ed] pt-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[13px] font-medium text-[#173b57]">
                  Captured evidence
                </h2>
                {capture.isSuccess && (
                  <CheckCircle2 size={15} className="text-[#4f8795]" />
                )}
              </div>
              {assets.isPending ? (
                <LoadingState />
              ) : assets.isError ? (
                <ErrorState onRetry={() => void assets.refetch()} />
              ) : (
                <AssetGallery assets={assets.data ?? []} />
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function EvidenceFact({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Users;
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0 rounded-md bg-[#f6f9fb] p-2 text-center">
      <Icon className="mx-auto text-[#3f7ca6]" size={14} />
      <p className="mt-1 truncate text-[9px] uppercase tracking-[.08em] text-[#667987]">
        {label}
      </p>
      <p className="mt-0.5 truncate text-[10px] font-medium capitalize text-[#28475e]">
        {value}
      </p>
    </div>
  );
}

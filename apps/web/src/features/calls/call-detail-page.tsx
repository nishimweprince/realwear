import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Cloud, PhoneIncoming, Users } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import type { Call, CallAsset, CallParticipant } from "../../api/types";
import { ErrorState, LoadingState } from "../../components/state/state-panel";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { formatDate, formatDuration } from "../../lib/utils";
import { AssetGallery } from "./asset-gallery";

export function CallDetailPage() {
  const { id } = useParams();
  const call = useQuery({
    queryKey: ["call", id],
    queryFn: async () => (await api.get<Call>("/calls/" + id)).data,
    refetchInterval: (query) =>
      ["ringing", "active"].includes(query.state.data?.status ?? "")
        ? 4_000
        : false,
    staleTime: 5_000,
    refetchOnWindowFocus: true,
  });
  const participants = useQuery({
    queryKey: ["call-participants", id],
    queryFn: async () =>
      (await api.get<CallParticipant[]>("/calls/" + id + "/participants")).data,
  });
  const assets = useQuery({
    queryKey: ["call-assets", id],
    queryFn: async () =>
      (await api.get<CallAsset[]>("/calls/" + id + "/assets")).data,
    refetchInterval:
      call.data?.status === "ringing" || call.data?.status === "active"
        ? 4_000
        : false,
  });

  if (call.isPending)
    return (
      <div className="panel">
        <LoadingState label="Loading call record" />
      </div>
    );
  if (call.isError)
    return (
      <div className="panel">
        <ErrorState onRetry={() => void call.refetch()} />
      </div>
    );

  return (
    <div className="space-y-6">
      <Button asChild variant="quiet" size="sm" className="-ml-2">
        <Link to="/calls">
          <ArrowLeft size={16} />
          Back to call history
        </Link>
      </Button>
      <header className="flex flex-col justify-between gap-5 border-b border-[#d7e1e8] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="equipment-label text-[#667987]">Call record</p>
          <h1 className="mt-2 max-w-4xl text-[1.9rem] font-medium leading-9 text-[#173b57]">
            {call.data.agenda?.trim() || "Agenda not recorded"}
          </h1>
          <p className="mt-2 text-xs capitalize text-[#667987]">
            {call.data.mode} consultation · {call.data.id}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Badge>{call.data.status}</Badge>
          {call.data.joinability?.canJoin && (
            <Button asChild size="sm">
              <Link to={`/calls/${call.data.id}/live`}>
                <PhoneIncoming size={15} />
                {call.data.joinability.action === "rejoin" ? "Rejoin" : "Join"}
              </Link>
            </Button>
          )}
        </div>
      </header>
      <section className="panel overflow-hidden">
        <div className="panel-label">Session facts</div>
        <dl className="grid gap-px bg-[#d7e1e8] sm:grid-cols-2 lg:grid-cols-5">
          {[
            ["Started", formatDate(call.data.startedAt)],
            ["Ended", formatDate(call.data.endedAt)],
            [
              "Duration",
              formatDuration(call.data.startedAt, call.data.endedAt),
            ],
            ["Capture mode", call.data.recordingMode],
            [
              "Consent",
              call.data.recordingMode === "off"
                ? "Not required"
                : call.data.consentAcknowledged
                  ? "Acknowledged"
                  : "Missing",
            ],
          ].map(([label, value]) => (
            <div key={label} className="bg-white p-5">
              <dt className="equipment-label text-[#667987]">{label}</dt>
              <dd className="mt-2 text-[13px] font-normal capitalize">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="panel overflow-hidden">
          <div className="panel-label">Participant log</div>
          <div className="p-5">
            <h2 className="flex items-center gap-2 text-xl font-medium">
              <Users size={20} className="text-[#667987]" />
              Participants
            </h2>
            {participants.isPending ? (
              <LoadingState />
            ) : participants.isError ? (
              <ErrorState onRetry={() => void participants.refetch()} />
            ) : (
              <div className="mt-4 divide-y divide-[#e1e8ed]">
                {participants.data.map((participant) => (
                  <div
                    key={participant.id}
                    className="grid grid-cols-[1fr_auto] gap-4 py-3"
                  >
                    <div>
                      <p className="text-[13px] font-normal capitalize">
                        {participant.displayName}
                      </p>
                      <p className="mt-1 text-[11px] text-[#667987]">
                        {participant.participantType} · {participant.role}
                        {participant.endpointLabel &&
                          ` · ${participant.endpointLabel}`}
                      </p>
                    </div>
                    <p className="text-right text-[11px] text-[#667987]">
                      {formatDate(participant.joinedAt)}
                      <br />
                      to {formatDate(participant.leftAt)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
        <section className="panel overflow-hidden">
          <div className="panel-label">Cloudinary assets</div>
          <div className="p-5">
            <h2 className="flex items-center gap-2 text-xl font-medium">
              <Cloud size={20} className="text-[#667987]" />
              Consultation files
            </h2>
            {assets.isPending ? (
              <LoadingState />
            ) : assets.isError ? (
              <ErrorState onRetry={() => void assets.refetch()} />
            ) : (
              <div className="mt-4">
                <AssetGallery assets={assets.data} />
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Braces,
  Crosshair,
  ExternalLink,
  Globe,
  History,
  UserRound,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import type { AuditLog, AuditLogDetail } from "../../api/types";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../components/state/state-panel";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { useSessionStore } from "../../stores/session-store";
import { formatDate } from "../../lib/utils";

export function AuditDetailPage() {
  const { id } = useParams();
  const canViewCalls = useSessionStore((state) =>
    (state.user?.permissions ?? []).includes("call.view"),
  );
  const entry = useQuery({
    queryKey: ["audit-entry", id],
    queryFn: async () => (await api.get<AuditLogDetail>("/audit/" + id)).data,
  });

  if (entry.isPending)
    return (
      <div className="panel">
        <LoadingState label="Loading audit record" />
      </div>
    );
  if (entry.isError)
    return (
      <div className="panel">
        <ErrorState
          title="This audit record did not load"
          description="The record may have been filtered out of your organization, or the connection dropped. Try again."
          onRetry={() => void entry.refetch()}
        />
      </div>
    );

  const record = entry.data;
  const actor = record.actor;
  const isCallTarget =
    canViewCalls &&
    Boolean(record.targetId) &&
    ["call", "calls"].includes(record.targetType);

  return (
    <div className="space-y-6">
      <Button asChild variant="quiet" size="sm" className="-ml-2">
        <Link to="/audit">
          <ArrowLeft size={16} />
          Back to audit log
        </Link>
      </Button>
      <header className="flex flex-col justify-between gap-5 border-b border-[#d7e1e8] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="equipment-label text-[#667987]">Audit record</p>
          <h1 className="mt-2 font-display text-[1.9rem] font-medium leading-none text-[#173b57]">
            {humanizeAction(record.action)}
          </h1>
          <p className="mono mt-2 text-xs text-[#667987]">{record.id}</p>
        </div>
        <div className="text-left sm:text-right">
          <Badge className="capitalize">{record.targetType}</Badge>
          <p className="mono mt-2 text-xs text-[#667987]">
            {formatDate(record.createdAt)}
          </p>
        </div>
      </header>

      <section className="panel overflow-hidden">
        <div className="panel-label">Event facts</div>
        <dl className="grid gap-px bg-[#d7e1e8] sm:grid-cols-2 lg:grid-cols-4">
          <Fact label="Recorded" value={formatDate(record.createdAt)} />
          <Fact label="Action" value={record.action} mono />
          <Fact label="Target type" value={record.targetType} />
          <Fact
            label="Target ID"
            value={record.targetId ?? "—"}
            mono
            action={
              isCallTarget ? (
                <Link
                  to={"/calls/" + record.targetId}
                  className="mt-2 inline-flex items-center gap-1 text-[12px] font-normal text-[#3f7ca6] hover:underline"
                >
                  Open call record
                  <ExternalLink size={13} />
                </Link>
              ) : null
            }
          />
        </dl>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="panel overflow-hidden">
          <div className="panel-label">Actor</div>
          <div className="p-5">
            <h2 className="flex items-center gap-2 font-display text-xl font-medium">
              <UserRound size={20} className="text-[#667987]" />
              Who performed this
            </h2>
            {actor ? (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-normal text-[#173b57]">
                      {actor.firstName} {actor.lastName}
                    </p>
                    <p className="text-[13px] font-normal text-[#667987]">
                      {actor.email}
                    </p>
                  </div>
                  <Badge>{actor.status}</Badge>
                </div>
                {actor.deletedAt && (
                  <p className="rounded-md border border-[#dac49f] bg-[#fbf6ed] px-3 py-2 text-[12px] leading-5 text-[#765a2b]">
                    This user was removed on {formatDate(actor.deletedAt)}. The
                    audit record keeps their details as they were at the time of
                    the event.
                  </p>
                )}
                <dl className="divide-y divide-[#e1e8ed] border-t border-[#e1e8ed]">
                  <Row label="User ID" value={actor.id} mono />
                  <Row
                    label="Roles"
                    value={
                      actor.roles.length > 0
                        ? actor.roles.map((role) => role.name).join(", ")
                        : "No roles assigned"
                    }
                  />
                  <Row
                    label="Last sign-in"
                    value={formatDate(actor.lastLoginAt)}
                  />
                </dl>
              </div>
            ) : record.actorUserId ? (
              <div className="mt-4">
                <p className="text-[13px] leading-5 text-[#667987]">
                  The actor account is no longer available in this organization.
                  The recorded identifier is kept below.
                </p>
                <p className="mono mt-2 text-xs text-[#435d70]">
                  {record.actorUserId}
                </p>
              </div>
            ) : (
              <EmptyState
                title="Recorded by the system"
                description="No signed-in user performed this event. Background jobs and platform routines are stored without an actor."
              />
            )}
          </div>
        </section>

        <section className="panel overflow-hidden">
          <div className="panel-label">Request origin</div>
          <div className="p-5">
            <h2 className="flex items-center gap-2 font-display text-xl font-medium">
              <Globe size={20} className="text-[#667987]" />
              Where it came from
            </h2>
            <dl className="mt-4 divide-y divide-[#e1e8ed] border-t border-[#e1e8ed]">
              <Row label="IP address" value={record.ip ?? "—"} mono />
              <Row label="User agent" value={record.userAgent ?? "—"} />
              <Row
                label="Route"
                value={
                  typeof record.context.route === "string"
                    ? record.context.route
                    : "—"
                }
                mono
              />
              <Row label="Organization" value={record.organizationId} mono />
            </dl>
          </div>
        </section>
      </div>

      <section className="panel overflow-hidden">
        <div className="panel-label">Context payload</div>
        <div className="p-5">
          <h2 className="flex items-center gap-2 font-display text-xl font-medium">
            <Braces size={20} className="text-[#667987]" />
            Stored context
          </h2>
          {Object.keys(record.context).length === 0 ? (
            <EmptyState
              title="No extra context stored"
              description="This action was recorded without additional payload data."
            />
          ) : (
            <pre className="mono mt-4 max-h-96 overflow-auto rounded-md border border-[#d7e1e8] bg-[#f9fbfc] p-4 text-[12px] leading-5 text-[#435d70]">
              {JSON.stringify(record.context, null, 2)}
            </pre>
          )}
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <EventList
          icon={<Crosshair size={20} className="text-[#667987]" />}
          panelLabel="Target history"
          heading="Other events on this target"
          events={record.relatedTargetEvents}
          emptyTitle="No other events on this target"
          emptyDescription="Nothing else has been recorded against this target yet."
        />
        <EventList
          icon={<History size={20} className="text-[#667987]" />}
          panelLabel="Actor history"
          heading="Recent events by this actor"
          events={record.actorRecentEvents}
          emptyTitle="No other events by this actor"
          emptyDescription="This is the only record stored for the actor of this event."
        />
      </div>
    </div>
  );
}

function EventList({
  icon,
  panelLabel,
  heading,
  events,
  emptyTitle,
  emptyDescription,
}: {
  icon: ReactNode;
  panelLabel: string;
  heading: string;
  events: AuditLog[];
  emptyTitle: string;
  emptyDescription: string;
}) {
  return (
    <section className="panel overflow-hidden">
      <div className="panel-label">{panelLabel}</div>
      <div className="p-5">
        <h2 className="flex items-center gap-2 font-display text-xl font-medium">
          {icon}
          {heading}
        </h2>
        {events.length === 0 ? (
          <EmptyState title={emptyTitle} description={emptyDescription} />
        ) : (
          <div className="mt-4 divide-y divide-[#e1e8ed]">
            {events.map((event) => (
              <Link
                key={event.id}
                to={"/audit/" + event.id}
                className="grid grid-cols-[1fr_auto] gap-4 py-3 hover:bg-[#f7fafb]"
              >
                <div>
                  <p className="text-[13px] font-normal">
                    {humanizeAction(event.action)}
                  </p>
                  <p className="mono mt-1 truncate text-[11px] text-[#667987]">
                    {event.targetType}
                    {event.targetId ? " · " + event.targetId : ""}
                  </p>
                </div>
                <p className="mono whitespace-nowrap text-right text-[11px] leading-5 text-[#667987]">
                  {formatDate(event.createdAt)}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function Fact({
  label,
  value,
  mono,
  action,
}: {
  label: string;
  value: string;
  mono?: boolean;
  action?: ReactNode;
}) {
  return (
    <div className="bg-white p-5">
      <dt className="equipment-label text-[#667987]">{label}</dt>
      <dd
        className={
          mono
            ? "mono mt-2 break-all text-xs text-[#435d70]"
            : "mt-2 text-[13px] font-normal capitalize"
        }
      >
        {value}
        {action}
      </dd>
    </div>
  );
}

function Row({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,9rem)_1fr] gap-4 py-3">
      <dt className="equipment-label text-[#667987]">{label}</dt>
      <dd
        className={
          mono
            ? "mono break-all text-xs text-[#435d70]"
            : "break-words text-[13px] font-normal text-[#435d70]"
        }
      >
        {value}
      </dd>
    </div>
  );
}

function humanizeAction(action: string) {
  return action.replaceAll(".", " ");
}

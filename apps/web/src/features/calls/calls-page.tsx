import type { ColumnDef } from "@tanstack/react-table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Eye,
  Headphones,
  Image,
  PhoneIncoming,
  Plus,
  Radio,
  ShieldCheck,
  ContactRound,
  Glasses,
  UsersRound,
  UserRound,
  Video,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, apiErrorMessage } from "../../api/client";
import { usePageQuery } from "../../api/queries";
import type {
  Call,
  CallConnectionResponse,
  Contact,
  ContactGroup,
  Device,
  PageResponse,
  User,
} from "../../api/types";
import { DataTable } from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import { PageHeader } from "../../components/layout/page-header";
import { Can } from "../../components/permissions/can";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { Select } from "../../components/ui/select";
import { useAuth } from "../auth/auth-context";
import { cn } from "../../lib/utils";
import { formatDate, formatDuration } from "../../lib/utils";

export function CallsPage() {
  const [state, setState] = useTableState("createdAt:desc");
  const [status, setStatus] = useState("");
  const [startOpen, setStartOpen] = useState(false);
  const calls = usePageQuery<Call>(
    "calls",
    "/calls",
    state,
    status ? { status } : undefined,
  );
  const columns = useMemo<ColumnDef<Call>[]>(
    () => [
      {
        accessorKey: "createdAt",
        header: "Consultation",
        cell: ({ row }) => (
          <div className="flex items-start gap-3">
            <div className="grid size-9 shrink-0 place-items-center rounded-md border border-[#c7d5de] bg-[#f6f9fb] text-[#435d70]">
              <Video size={16} />
            </div>
            <div>
              <div className="font-medium capitalize">
                {row.original.mode} consultation
              </div>
              <div className="mt-0.5 text-[11px] text-[#667987]">
                {row.original.id.slice(0, 8).toUpperCase()}
              </div>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ getValue }) => <Badge>{String(getValue())}</Badge>,
      },
      {
        accessorKey: "startedAt",
        header: "Started",
        cell: ({ getValue }) => (
          <span className="text-xs text-[#667987]">
            {formatDate(getValue<string | null>())}
          </span>
        ),
      },
      {
        id: "duration",
        header: "Duration",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-xs">
            {formatDuration(row.original.startedAt, row.original.endedAt)}
          </span>
        ),
      },
      {
        id: "participants",
        header: "People",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-xs">{row.original.participantCount ?? 0}</span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            {row.original.status === "ringing" && (
              <Can permission="call.join">
                <Button asChild size="sm">
                  <Link to={`/calls/${row.original.id}/live`}>
                    <PhoneIncoming size={14} /> Join
                  </Link>
                </Button>
              </Can>
            )}
            <Button
              asChild
              size="icon"
              variant="quiet"
              aria-label="View call detail"
            >
              <Link to={"/calls/" + row.original.id}>
                <Eye size={16} />
              </Link>
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Communication workspace"
        title="Consultations"
        description="Start secure same-organization sessions, monitor their lifecycle, and review permission-gated evidence."
        actions={
          <Can permission="call.create">
            <Button onClick={() => setStartOpen(true)}>
              <Plus size={16} />
              Start consultation
            </Button>
          </Can>
        }
      />
      <DataTable
        data={calls.data?.data ?? []}
        columns={columns}
        meta={calls.data?.meta}
        state={state}
        onStateChange={setState}
        loading={calls.isPending}
        error={calls.isError}
        onRetry={() => void calls.refetch()}
        searchPlaceholder="Search calls"
        emptyTitle="No call history"
        emptyDescription="Start a consultation with a teammate to create the first call record."
        toolbar={
          <div className="flex items-center gap-2 text-[13px] text-[#667987]">
            <span>Status</span>
            <Select
              value={status || "all"}
              onValueChange={(value) => setStatus(value === "all" ? "" : value)}
              ariaLabel="Filter calls by status"
              options={[
                { value: "all", label: "All" },
                { value: "ended", label: "Ended" },
                { value: "failed", label: "Failed" },
                { value: "active", label: "Active" },
              ]}
              className="h-8 w-32"
            />
          </div>
        }
      />
      <Dialog open={startOpen} onOpenChange={setStartOpen}>
        <StartConsultationDialog onStarted={() => setStartOpen(false)} />
      </Dialog>
    </div>
  );
}

type StartCallForm = {
  mode: "audio" | "video";
  recordingMode: "off" | "screenshots" | "full";
  invitedUserIds: string[];
  invitedDeviceIds: string[];
  invitedContactIds: string[];
  invitedGroupIds: string[];
  consentAcknowledged: boolean;
};

function StartConsultationDialog({ onStarted }: { onStarted: () => void }) {
  const { user: sessionUser } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<StartCallForm>({
    mode: "video",
    recordingMode: "off",
    invitedUserIds: [],
    invitedDeviceIds: [],
    invitedContactIds: [],
    invitedGroupIds: [],
    consentAcknowledged: false,
  });
  const users = useQuery({
    queryKey: ["eligible-call-users"],
    queryFn: async () =>
      (
        await api.get<PageResponse<User>>("/users", {
          params: { page: 1, pageSize: 100, sort: "lastName:asc" },
        })
      ).data,
  });
  const contacts = useQuery({
    queryKey: ["eligible-call-contacts"],
    queryFn: async () =>
      (
        await api.get<PageResponse<Contact>>("/contacts", {
          params: { page: 1, pageSize: 100, sort: "displayName:asc" },
        })
      ).data,
  });
  const groups = useQuery({
    queryKey: ["eligible-call-groups"],
    queryFn: async () =>
      (
        await api.get<PageResponse<ContactGroup>>("/contact-groups", {
          params: { page: 1, pageSize: 100, sort: "name:asc" },
        })
      ).data,
  });
  const devices = useQuery({
    queryKey: ["eligible-call-devices"],
    queryFn: async () =>
      (
        await api.get<PageResponse<Device>>("/devices", {
          params: { page: 1, pageSize: 100, sort: "label:asc" },
        })
      ).data,
  });
  const [targetCategory, setTargetCategory] = useState<
    "users" | "contacts" | "groups" | "devices"
  >("users");
  const [groupExpansions, setGroupExpansions] = useState<
    Record<string, ContactGroup>
  >({});
  const canRecord = (sessionUser?.permissions ?? []).includes("call.record");
  // Every other organization member is listed, not just active ones, so an
  // admin can see who exists. Only active users can actually be invited — the
  // backend rejects invited/disabled ones — so those rows are shown but
  // disabled with an explanation instead of being hidden outright.
  const eligibleUsers = (users.data?.data ?? []).filter(
    (user) => user.id !== sessionUser?.id,
  );
  // A contact with no paired device can never actually be reached — ringing
  // only ever targets devices/users, never a bare contact — so it's excluded
  // outright rather than shown as an unusable dead end.
  const contactsWithDevices = (contacts.data?.data ?? []).filter(
    (contact) => (contact.deviceCount ?? 0) > 0,
  );
  const create = useMutation({
    mutationFn: async () =>
      (await api.post<CallConnectionResponse>("/calls", form)).data,
    onSuccess: ({ call }) => {
      void queryClient.invalidateQueries({ queryKey: ["calls"] });
      onStarted();
      navigate(`/calls/${call.id}/live`);
    },
  });
  const canSubmit =
    form.invitedUserIds.length +
      form.invitedDeviceIds.length +
      form.invitedContactIds.length +
      form.invitedGroupIds.length >
      0 &&
    form.consentAcknowledged &&
    !create.isPending;

  function toggleInvite(id: string) {
    setForm((current) => ({
      ...current,
      invitedUserIds: current.invitedUserIds.includes(id)
        ? current.invitedUserIds.filter((value) => value !== id)
        : [...current.invitedUserIds, id],
    }));
  }

  function toggleTarget(
    key: "invitedDeviceIds" | "invitedContactIds" | "invitedGroupIds",
    id: string,
  ) {
    setForm((current) => ({
      ...current,
      [key]: current[key].includes(id)
        ? current[key].filter((value) => value !== id)
        : [...current[key], id],
    }));
    if (key === "invitedGroupIds" && !form.invitedGroupIds.includes(id)) {
      void queryClient
        .fetchQuery({
          queryKey: ["contact-group", id],
          queryFn: async () =>
            (await api.get<ContactGroup>(`/contact-groups/${id}`)).data,
        })
        .then((group) =>
          setGroupExpansions((current) => ({ ...current, [id]: group })),
        );
    }
  }

  return (
    <DialogContent
      title="Start a consultation"
      description="Choose organization people, contacts, groups, or paired devices. Offline devices remain callable but may not answer."
      className="max-w-2xl"
    >
      <form
        className="space-y-6 p-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) create.mutate();
        }}
      >
        <fieldset>
          <legend className="text-[13px] font-medium text-[#28475e]">
            Consultation channel
          </legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {(
              [
                ["video", Video, "Camera and microphone"],
                ["audio", Headphones, "Microphone only"],
              ] as const
            ).map(([value, Icon, description]) => (
              <button
                key={value}
                type="button"
                aria-pressed={form.mode === value}
                onClick={() =>
                  setForm((current) => ({ ...current, mode: value }))
                }
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-left transition-colors",
                  form.mode === value
                    ? "border-[#3f7ca6] bg-[#edf5f8] ring-1 ring-[#3f7ca6]"
                    : "border-[#c7d5de] bg-white hover:bg-[#f6f9fb]",
                )}
              >
                <span className="grid size-9 place-items-center rounded-md bg-white text-[#3f7ca6] ring-1 ring-[#d7e1e8]">
                  <Icon size={17} />
                </span>
                <span>
                  <span className="block text-[13px] font-medium capitalize text-[#173b57]">
                    {value}
                  </span>
                  <span className="text-[11px] text-[#667987]">
                    {description}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-[13px] font-medium text-[#28475e]">
            Evidence capture
          </legend>
          {!canRecord && (
            <p className="mt-1 text-[11px] text-[#667987]">
              Your role cannot enable capture, so this consultation saves no
              media.
            </p>
          )}
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {(
              [
                ["off", ShieldCheck, "No media saved"],
                ["screenshots", Image, "Manual stills"],
                ["full", Radio, "Full recording"],
              ] as const
            )
              .filter(([value]) => canRecord || value === "off")
              .map(([value, Icon, description]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={form.recordingMode === value}
                  onClick={() =>
                    setForm((current) => ({
                      ...current,
                      recordingMode: value,
                    }))
                  }
                  className={cn(
                    "cursor-pointer rounded-lg border p-3 text-left transition-colors",
                    form.recordingMode === value
                      ? "border-[#3f7ca6] bg-[#edf5f8] ring-1 ring-[#3f7ca6]"
                      : "border-[#c7d5de] hover:bg-[#f6f9fb]",
                  )}
                >
                  <Icon size={16} className="text-[#3f7ca6]" />
                  <span className="mt-2 block text-[12px] font-medium capitalize text-[#173b57]">
                    {value}
                  </span>
                  <span className="text-[10px] text-[#667987]">
                    {description}
                  </span>
                </button>
              ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="flex items-center gap-2 text-[13px] font-medium text-[#28475e]">
            <UserRound size={15} /> Consultation targets
          </legend>
          <div className="mt-2 grid grid-cols-4 gap-1 rounded-lg bg-[#edf2f5] p-1">
            {(
              [
                ["users", "People", UserRound],
                ["contacts", "Contacts", ContactRound],
                ["groups", "Groups", UsersRound],
                ["devices", "Devices", Glasses],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                type="button"
                key={value}
                onClick={() => setTargetCategory(value)}
                aria-pressed={targetCategory === value}
                className={cn(
                  "flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-2 text-[11px]",
                  targetCategory === value
                    ? "bg-white font-medium text-[#173b57] shadow-sm"
                    : "text-[#667987]",
                )}
              >
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>
          <div className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-[#c7d5de]">
            {targetCategory === "users" && users.isPending ? (
              <p className="p-4 text-[12px] text-[#667987]">
                Loading available teammates…
              </p>
            ) : targetCategory === "users" && users.isError ? (
              <p className="p-4 text-[12px] text-[#874343]">
                Teammates could not be loaded.
              </p>
            ) : targetCategory === "users" && eligibleUsers.length === 0 ? (
              <p className="p-4 text-[12px] text-[#667987]">
                No other users exist in this organization yet.
              </p>
            ) : targetCategory === "users" ? (
              eligibleUsers.map((user) => {
                const selected = form.invitedUserIds.includes(user.id);
                const selectable = user.status === "active";
                return (
                  <button
                    key={user.id}
                    type="button"
                    aria-pressed={selected}
                    disabled={!selectable}
                    title={
                      selectable
                        ? undefined
                        : user.status === "invited"
                          ? "Pending invitation acceptance — cannot be invited yet"
                          : "Disabled — cannot be invited"
                    }
                    onClick={() => toggleInvite(user.id)}
                    className={cn(
                      "flex w-full items-center gap-3 border-b border-[#e1e8ed] px-3 py-2.5 text-left last:border-0",
                      selectable
                        ? "cursor-pointer hover:bg-[#f6f9fb]"
                        : "cursor-not-allowed opacity-50",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-5 place-items-center rounded border",
                        selected
                          ? "border-[#3f7ca6] bg-[#3f7ca6] text-white"
                          : "border-[#b8c8d3] bg-white text-transparent",
                      )}
                    >
                      <Check size={13} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium text-[#173b57]">
                        {user.firstName} {user.lastName}
                      </span>
                      <span className="block truncate text-[11px] text-[#667987]">
                        {user.email}
                        {!selectable && ` · ${user.status}`}
                      </span>
                    </span>
                  </button>
                );
              })
            ) : targetCategory === "contacts" &&
              contactsWithDevices.length === 0 ? (
              <p className="p-4 text-[12px] text-[#667987]">
                No contacts with a registered device yet. A contact needs at
                least one device before it can be reached in a consultation.
              </p>
            ) : targetCategory === "contacts" ? (
              contactsWithDevices.map((contact) => (
                <TargetRow
                  key={contact.id}
                  selected={form.invitedContactIds.includes(contact.id)}
                  title={contact.displayName}
                  detail={
                    contact.email ?? contact.phone ?? "Organization contact"
                  }
                  onClick={() => toggleTarget("invitedContactIds", contact.id)}
                />
              ))
            ) : targetCategory === "groups" ? (
              (groups.data?.data ?? []).map((group) => (
                <TargetRow
                  key={group.id}
                  selected={form.invitedGroupIds.includes(group.id)}
                  title={group.name}
                  detail={`${group.memberCount ?? 0} contacts · expands before creation`}
                  onClick={() => toggleTarget("invitedGroupIds", group.id)}
                />
              ))
            ) : (
              (devices.data?.data ?? [])
                .filter((device) => device.status !== "unprovisioned")
                .map((device) => (
                  <TargetRow
                    key={device.id}
                    selected={form.invitedDeviceIds.includes(device.id)}
                    title={device.label}
                    detail={
                      device.status === "online"
                        ? `Online · ${device.contact?.displayName ?? "Unassigned"}`
                        : `${device.lastSeenAt ? `Last seen ${formatDate(device.lastSeenAt)}` : "Offline"} · may not answer`
                    }
                    onClick={() => toggleTarget("invitedDeviceIds", device.id)}
                  />
                ))
            )}
          </div>
          {form.invitedGroupIds.length > 0 && (
            <div className="mt-3 rounded-lg border border-[#b9cedb] bg-[#f6f9fb] p-3">
              <p className="text-[11px] font-medium text-[#28475e]">
                Concrete group expansion
              </p>
              {form.invitedGroupIds.map((id) => {
                const group = groupExpansions[id];
                const memberIds = new Set(
                  (group?.members ?? []).map((member) => member.id),
                );
                const pairedDevices = (devices.data?.data ?? []).filter(
                  (device) =>
                    device.status !== "unprovisioned" &&
                    memberIds.has(device.contactId),
                );
                return (
                  <p key={id} className="mt-1 text-[11px] text-[#667987]">
                    {group
                      ? `${group.name}: contacts — ${(group.members ?? []).map((member) => member.displayName).join(", ") || "none"}; paired devices — ${pairedDevices.map((device) => device.label).join(", ") || "none"}`
                      : "Loading contacts and their paired devices…"}
                  </p>
                );
              })}
              <p className="mt-2 text-[10px] text-[#667987]">
                Each named contact and paired device is copied into the
                invitation list; later group edits cannot change this call.
              </p>
            </div>
          )}
        </fieldset>

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[#d8c7a8] bg-[#fbf6ed] p-3">
          <input
            type="checkbox"
            checked={form.consentAcknowledged}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                consentAcknowledged: event.target.checked,
              }))
            }
            className="mt-0.5 size-4 accent-[#3f7ca6]"
          />
          <span className="text-[11px] leading-5 text-[#624f30]">
            I have confirmed that participants understand this consultation’s
            <strong className="font-medium"> {form.recordingMode}</strong>{" "}
            capture setting and consent to it.
          </span>
        </label>

        {create.isError && (
          <p role="alert" className="text-[12px] text-[#874343]">
            {apiErrorMessage(create.error)}
          </p>
        )}
        <div className="flex justify-end gap-2 border-t border-[#e1e8ed] pt-4">
          <Button type="submit" disabled={!canSubmit}>
            {create.isPending ? "Opening room…" : "Open consultation room"}
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}

function TargetRow({
  selected,
  title,
  detail,
  onClick,
}: {
  selected: boolean;
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className="flex w-full cursor-pointer items-center gap-3 border-b border-[#e1e8ed] px-3 py-2.5 text-left last:border-0 hover:bg-[#f6f9fb]"
    >
      <span
        className={cn(
          "grid size-5 place-items-center rounded border",
          selected
            ? "border-[#3f7ca6] bg-[#3f7ca6] text-white"
            : "border-[#b8c8d3] bg-white text-transparent",
        )}
      >
        <Check size={13} />
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] font-medium text-[#173b57]">
          {title}
        </span>
        <span className="block truncate text-[11px] text-[#667987]">
          {detail}
        </span>
      </span>
    </button>
  );
}

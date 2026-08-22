import type { ColumnDef } from "@tanstack/react-table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CircleAlert,
  Eye,
  Headphones,
  Image,
  PhoneIncoming,
  Plus,
  Radio,
  ShieldCheck,
  Glasses,
  Search,
  UsersRound,
  UserRound,
  Video,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, apiErrorMessage } from "../../api/client";
import { usePageQuery } from "../../api/queries";
import type {
  Call,
  CallConnectionResponse,
  ConsultationPreview,
  ConsultationTarget,
  ConsultationTargetSelection,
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
import { AgendaField } from "./agenda-field";

export function CallsPage() {
  const [state, setState] = useTableState("createdAt:desc");
  const [status, setStatus] = useState("");
  const [startOpen, setStartOpen] = useState(false);
  const calls = usePageQuery<Call>(
    "calls",
    "/calls",
    state,
    status ? { status } : undefined,
    (page) =>
      page.data.some(
        (call) => call.status === "ringing" || call.status === "active",
      ),
    { staleTime: 5_000, refetchOnWindowFocus: true },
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
              <div className="max-w-[30rem] font-medium text-[#173b57]">
                {row.original.agenda?.trim() || "Agenda not recorded"}
              </div>
              <div className="mt-0.5 text-[11px] text-[#667987]">
                <span className="capitalize">{row.original.mode}</span> ·{" "}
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
            {row.original.joinability?.canJoin && (
              <Button asChild size="sm">
                <Link to={`/calls/${row.original.id}/live`}>
                  <PhoneIncoming size={14} />
                  {row.original.joinability.action === "rejoin"
                    ? "Rejoin"
                    : "Join"}
                </Link>
              </Button>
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
  agenda: string;
  mode: "audio" | "video";
  recordingMode: "off" | "screenshots" | "full";
  targets: ConsultationTargetSelection[];
  consentAcknowledged: boolean;
};

function StartConsultationDialog({ onStarted }: { onStarted: () => void }) {
  const { user: sessionUser } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<StartCallForm>({
    agenda: "",
    mode: "video",
    recordingMode: "off",
    targets: [],
    consentAcknowledged: false,
  });
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [callableOnly, setCallableOnly] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [search]);
  const targets = useQuery({
    queryKey: ["consultation-targets", debouncedSearch],
    queryFn: async () =>
      (
        await api.get<ConsultationTarget[]>("/calls/targets", {
          params: {
            search: debouncedSearch || undefined,
            includeDevices: true,
          },
        })
      ).data,
  });
  const canRecord = (sessionUser?.permissions ?? []).includes("call.record");
  const preview = useQuery({
    queryKey: ["consultation-preview", form],
    enabled:
      form.targets.length > 0 &&
      form.agenda.trim().length > 0 &&
      form.agenda.trim().length <= 500,
    queryFn: async () =>
      (await api.post<ConsultationPreview>("/calls/preview", form)).data,
  });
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
    form.agenda.trim().length > 0 &&
    form.agenda.trim().length <= 500 &&
    form.targets.length > 0 &&
    (form.recordingMode === "off" || form.consentAcknowledged) &&
    preview.isSuccess &&
    !create.isPending;

  function toggleTarget(target: ConsultationTarget) {
    if (!target.selectable) return;
    setForm((current) => ({
      ...current,
      targets: current.targets.some((selection) => selection.key === target.key)
        ? current.targets.filter((selection) => selection.key !== target.key)
        : [...current.targets, { key: target.key }],
    }));
  }

  function toggleRoute(target: ConsultationTarget, routeId: string) {
    setForm((current) => ({
      ...current,
      targets: current.targets.flatMap((selection) => {
        if (selection.key !== target.key) return [selection];
        const selectedIds =
          selection.routeIds ?? target.routes.map((route) => route.id);
        const next = selectedIds.includes(routeId)
          ? selectedIds.filter((id) => id !== routeId)
          : [...selectedIds, routeId];
        return next.length ? [{ ...selection, routeIds: next }] : [];
      }),
    }));
  }

  const visibleTargets = (targets.data ?? []).filter(
    (target) => !callableOnly || target.selectable,
  );

  return (
    <DialogContent
      title="Start a consultation"
      description="Choose who you want to consult. FIELDLINE resolves the authenticated portal or device routes that can reach them."
      className="max-w-2xl"
    >
      <form
        className="space-y-6 p-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) create.mutate();
        }}
      >
        <AgendaField
          value={form.agenda}
          onChange={(agenda) => setForm((current) => ({ ...current, agenda }))}
        />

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
            <UserRound size={15} /> Who do you want to consult?
          </legend>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <label className="relative block flex-1">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#667987]"
              />
              <span className="sr-only">Search consultation participants</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search people, groups, devices or references"
                className="h-10 w-full rounded-md border border-[#c7d5de] bg-white pl-9 pr-3 text-[13px] outline-none focus:border-[#3f7ca6] focus:ring-1 focus:ring-[#3f7ca6]"
              />
            </label>
            <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-[#c7d5de] px-3 text-[11px] text-[#435d70]">
              <input
                type="checkbox"
                checked={callableOnly}
                onChange={(event) => setCallableOnly(event.target.checked)}
                className="size-4 accent-[#3f7ca6]"
              />
              Callable only
            </label>
          </div>
          <div className="mt-2 max-h-64 overflow-y-auto rounded-lg border border-[#c7d5de]">
            {targets.isPending ? (
              <p className="p-4 text-[12px] text-[#667987]">
                Resolving available participants…
              </p>
            ) : targets.isError ? (
              <div className="p-4 text-[12px] text-[#874343]">
                Participants could not be resolved.
                <Button
                  type="button"
                  size="sm"
                  variant="quiet"
                  onClick={() => void targets.refetch()}
                >
                  Try again
                </Button>
              </div>
            ) : visibleTargets.length === 0 ? (
              <p className="p-4 text-[12px] text-[#667987]">
                No matching participants. Uncheck “Callable only” to see setup
                problems.
              </p>
            ) : (
              visibleTargets.map((target) => {
                const selection = form.targets.find(
                  (candidate) => candidate.key === target.key,
                );
                return (
                  <ConsultationTargetRow
                    key={target.key}
                    target={target}
                    selection={selection}
                    onToggle={() => toggleTarget(target)}
                    onToggleRoute={(routeId) => toggleRoute(target, routeId)}
                  />
                );
              })
            )}
          </div>
          {form.targets.length > 0 && (
            <ConsultationPreviewPanel preview={preview} />
          )}
        </fieldset>

        {form.recordingMode !== "off" && (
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
              <strong className="font-medium">
                {" "}
                {form.recordingMode}
              </strong>{" "}
              capture setting and consent to it.
            </span>
          </label>
        )}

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

export function ConsultationTargetRow({
  target,
  selection,
  onToggle,
  onToggleRoute,
}: {
  target: ConsultationTarget;
  selection?: ConsultationTargetSelection;
  onToggle: () => void;
  onToggleRoute: (routeId: string) => void;
}) {
  const Icon =
    target.targetType === "group"
      ? UsersRound
      : target.targetType === "endpoint"
        ? Glasses
        : UserRound;
  const selectedRouteIds =
    selection?.routeIds ?? target.routes.map((route) => route.id);
  return (
    <div className="border-b border-[#e1e8ed] last:border-0">
      <button
        type="button"
        aria-pressed={Boolean(selection)}
        disabled={!target.selectable}
        title={target.unavailableReason ?? undefined}
        onClick={onToggle}
        className={cn(
          "flex w-full items-center gap-3 px-3 py-2.5 text-left",
          target.selectable
            ? "cursor-pointer hover:bg-[#f6f9fb]"
            : "cursor-not-allowed bg-[#fafbfc] opacity-65",
        )}
      >
        <span
          className={cn(
            "grid size-5 shrink-0 place-items-center rounded border",
            selection
              ? "border-[#3f7ca6] bg-[#3f7ca6] text-white"
              : "border-[#b8c8d3] bg-white text-transparent",
          )}
        >
          <Check size={13} />
        </span>
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-[#edf2f5] text-[#435d70]">
          <Icon size={15} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-[13px] font-medium text-[#173b57]">
              {target.displayName}
            </span>
            <Badge>{target.availability}</Badge>
          </span>
          <span className="mt-0.5 block truncate text-[11px] text-[#667987]">
            {target.unavailableReason ?? target.detail}
          </span>
        </span>
      </button>
      {selection && target.routes.length > 1 && (
        <div className="space-y-1 bg-[#f6f9fb] px-12 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wide text-[#667987]">
            Ring endpoints
          </p>
          {target.routes.map((route) => (
            <label
              key={`${route.type}:${route.id}`}
              className="flex cursor-pointer items-center gap-2 text-[11px] text-[#435d70]"
            >
              <input
                type="checkbox"
                checked={selectedRouteIds.includes(route.id)}
                onChange={() => onToggleRoute(route.id)}
                className="size-3.5 accent-[#3f7ca6]"
              />
              {route.label} · {route.availability}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export function ConsultationPreviewPanel({
  preview,
}: {
  preview: ReturnType<typeof useQuery<ConsultationPreview>>;
}) {
  if (preview.isFetching) {
    return (
      <p className="mt-3 rounded-lg border border-[#d7e1e8] bg-[#f6f9fb] p-3 text-[11px] text-[#667987]">
        Validating participants and endpoints…
      </p>
    );
  }
  if (preview.isError) {
    return (
      <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#dababa] bg-[#fbf1f1] p-3 text-[11px] text-[#874343]">
        <CircleAlert size={15} className="mt-0.5 shrink-0" />
        <span>{apiErrorMessage(preview.error)}</span>
      </div>
    );
  }
  if (!preview.data) {
    return (
      <p className="mt-3 rounded-lg border border-[#d7e1e8] bg-[#f6f9fb] p-3 text-[11px] text-[#667987]">
        Enter a valid agenda to validate participants and endpoints.
      </p>
    );
  }
  return (
    <div className="mt-3 rounded-lg border border-[#b9cedb] bg-[#f6f9fb] p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-medium text-[#28475e]">
          Resolved consultation
        </p>
        <p className="text-[10px] text-[#667987]">
          {preview.data.logicalInviteeCount} people ·{" "}
          {preview.data.deliveryCount} endpoints
        </p>
      </div>
      <p className="mt-2 rounded-md border border-[#d7e1e8] bg-white px-3 py-2 text-[12px] font-medium leading-5 text-[#173b57]">
        {preview.data.agenda}
      </p>
      <div className="mt-2 space-y-2">
        {preview.data.invitees.map((invitee) => (
          <div key={invitee.identityKey} className="text-[11px] text-[#435d70]">
            <span className="font-medium">{invitee.displayName}</span>
            <span className="text-[#667987]">
              {" "}
              — {invitee.routes.map((route) => route.label).join(", ")}
            </span>
          </div>
        ))}
      </div>
      {preview.data.warnings.map((warning) => (
        <p key={warning} className="mt-2 text-[10px] text-[#825513]">
          {warning}
        </p>
      ))}
      <p className="mt-2 text-[10px] text-[#667987]">
        The server revalidates these routes when the room opens. Group
        membership is copied into this consultation so later edits cannot change
        it.
      </p>
    </div>
  );
}

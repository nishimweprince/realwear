import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Check,
  Copy,
  Glasses,
  Globe2,
  KeyRound,
  Pencil,
  Plus,
  Trash2,
  Unplug,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { z } from "zod";
import { api, apiErrorMessage } from "../../api/client";
import { usePageQuery } from "../../api/queries";
import type {
  Contact,
  Device,
  EnrollmentInvitation,
  PageResponse,
} from "../../api/types";
import { DataTable } from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import {
  ComboboxField,
  FormError,
  SelectField,
  TextField,
} from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import { Can } from "../../components/permissions/can";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { Select } from "../../components/ui/select";
import { formatRemaining, useCountdown } from "../../lib/use-countdown";
import { cn, formatDate } from "../../lib/utils";

const deviceSchema = z.object({
  contactId: z.string().uuid("Select a contact"),
  label: z.string().min(2, "Enter a device label"),
  type: z.enum(["realwear", "web", "mobile", "other"]),
  identifier: z.string().min(2, "Enter the hardware or endpoint identifier"),
});
type DeviceForm = z.infer<typeof deviceSchema>;

export function DevicesPage() {
  const [state, setState] = useTableState("label:asc");
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<Device | null>(null);
  const [open, setOpen] = useState(false);
  const [provisioning, setProvisioning] = useState<{
    device: Device;
    invitation: EnrollmentInvitation;
  } | null>(null);
  const queryClient = useQueryClient();
  const devices = usePageQuery<Device>(
    "devices",
    "/devices",
    state,
    status ? { status } : undefined,
  );
  const contacts = useQuery({
    queryKey: ["contacts", "device-options"],
    queryFn: async () =>
      (
        await api.get<PageResponse<Contact>>("/contacts", {
          params: { page: 1, pageSize: 100, sort: "displayName:asc" },
        })
      ).data.data,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete("/devices/" + id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["devices"] });
      await queryClient.invalidateQueries({ queryKey: ["readiness"] });
    },
  });
  const issueInvitation = useMutation({
    mutationFn: async (device: Device) => ({
      device,
      invitation: (
        await api.post<EnrollmentInvitation>(
          `/devices/${device.id}/provisioning-codes`,
          {},
        )
      ).data,
    }),
    onSuccess: setProvisioning,
  });
  const unpair = useMutation({
    mutationFn: (id: string) => api.post(`/devices/${id}/unpair`),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["devices"] });
    },
  });
  const columns = useMemo<ColumnDef<Device>[]>(
    () => [
      {
        accessorKey: "label",
        header: "Endpoint",
        cell: ({ row }) => (
          <div className="flex items-start gap-3">
            <div className="grid size-9 shrink-0 place-items-center rounded-md border border-[#c7d5de] bg-[#f6f9fb] text-[#435d70]">
              {row.original.type === "realwear" ? (
                <Glasses size={17} />
              ) : (
                <Globe2 size={17} />
              )}
            </div>
            <div>
              <div className="font-medium">{row.original.label}</div>
              <div className="mt-0.5 text-[11px] text-[#667987]">
                {row.original.internalId
                  ? `${row.original.internalId} · ${row.original.identifier}`
                  : row.original.identifier}
              </div>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "type",
        header: "Type",
        cell: ({ getValue }) => (
          <span className="capitalize">{String(getValue())}</span>
        ),
      },
      {
        accessorKey: "status",
        header: "Presence",
        cell: ({ row }) => (
          <div>
            <Badge>{presenceLabel(row.original)}</Badge>
            {row.original.appVersion && (
              <div className="mt-1 text-[10px] text-[#667987]">
                App {row.original.appVersion}
              </div>
            )}
          </div>
        ),
      },
      {
        id: "contact",
        header: "Assigned contact",
        enableSorting: false,
        cell: ({ row }) => row.original.contact?.displayName ?? "—",
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            {row.original.status === "unprovisioned" ? (
              <Can permission="device.provision">
                <Button
                  size="icon"
                  variant="quiet"
                  aria-label={`Pair ${row.original.label}`}
                  onClick={() => issueInvitation.mutate(row.original)}
                >
                  <KeyRound size={16} />
                </Button>
              </Can>
            ) : (
              <Can permission="device.revoke">
                <ConfirmationDialog
                  trigger={
                    <Button
                      size="icon"
                      variant="quiet"
                      aria-label={`Unpair ${row.original.label}`}
                    >
                      <Unplug size={16} />
                    </Button>
                  }
                  title="Unpair this headset?"
                  description="Its credential stops working immediately, its live gateway session closes, and the headset returns to unprovisioned. Call history remains."
                  onConfirm={() => unpair.mutate(row.original.id)}
                />
              </Can>
            )}
            <Can permission="device.update">
              <Button
                size="icon"
                variant="quiet"
                aria-label={"Edit " + row.original.label}
                onClick={() => {
                  setEditing(row.original);
                  setOpen(true);
                }}
              >
                <Pencil size={16} />
              </Button>
            </Can>
            <Can permission="device.delete">
              <ConfirmationDialog
                trigger={
                  <Button
                    size="icon"
                    variant="quiet"
                    aria-label={"Delete " + row.original.label}
                  >
                    <Trash2 size={16} />
                  </Button>
                }
                title="Delete this device?"
                description="The endpoint will leave the registry. Historical call participant records remain."
                onConfirm={() => remove.mutate(row.original.id)}
              />
            </Can>
          </div>
        ),
      },
    ],
    [issueInvitation, remove, unpair],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Endpoint registry"
        title="Devices"
        description="Register hands-free field hardware and web endpoints against the contact responsible for each device."
        actions={
          <Can permission="device.create">
            <Button
              onClick={() => {
                setEditing(null);
                setOpen(true);
              }}
            >
              <Plus size={16} />
              Register device
            </Button>
          </Can>
        }
      />
      <DataTable
        data={devices.data?.data ?? []}
        columns={columns}
        meta={devices.data?.meta}
        state={state}
        onStateChange={setState}
        loading={devices.isPending}
        error={devices.isError}
        onRetry={() => void devices.refetch()}
        searchPlaceholder="Search devices"
        emptyTitle="No devices registered"
        emptyDescription="Register a RealWear or web endpoint after adding its contact."
        toolbar={
          <div className="flex items-center gap-2 text-[13px] text-[#667987]">
            <span>Status</span>
            <Select
              value={status || "all"}
              onValueChange={(value) => setStatus(value === "all" ? "" : value)}
              ariaLabel="Filter devices by status"
              options={[
                { value: "all", label: "All" },
                { value: "online", label: "Online" },
                { value: "offline", label: "Offline" },
                { value: "unprovisioned", label: "Unprovisioned" },
              ]}
              className="h-8 w-40"
            />
          </div>
        }
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DeviceDialog
          device={editing}
          contacts={contacts.data ?? []}
          onSaved={() => {
            setOpen(false);
            void queryClient.invalidateQueries({ queryKey: ["devices"] });
            void queryClient.invalidateQueries({ queryKey: ["readiness"] });
          }}
        />
      </Dialog>
      <Dialog
        open={Boolean(provisioning)}
        onOpenChange={(next) => !next && setProvisioning(null)}
      >
        {provisioning && (
          <EnrollmentDialog
            value={provisioning}
            onRevoked={() => setProvisioning(null)}
          />
        )}
      </Dialog>
    </div>
  );
}

function presenceLabel(device: Device) {
  if (device.status === "online") return "Online";
  if (device.status === "unprovisioned") return "Unprovisioned";
  return device.lastSeenAt
    ? `Last seen ${formatDate(device.lastSeenAt)}`
    : "Offline";
}

type SetupMethod = "qr" | "code" | "link";

const SETUP_METHODS: { value: SetupMethod; label: string }[] = [
  { value: "qr", label: "QR code" },
  { value: "code", label: "Pair code" },
  { value: "link", label: "Setup link" },
];

/**
 * One invitation, three presentations. The QR and link carry the same token and
 * open the public setup page; the pair code is the spoken path the headset app
 * uses. Revoking retires all three at once.
 */
function EnrollmentDialog({
  value,
  onRevoked,
}: {
  value: { device: Device; invitation: EnrollmentInvitation };
  onRevoked: () => void;
}) {
  const [method, setMethod] = useState<SetupMethod>(
    value.device.type === "realwear" ? "code" : "qr",
  );
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const revoke = useMutation({
    mutationFn: () =>
      api.delete(`/devices/${value.device.id}/provisioning-codes/current`),
    onSuccess: onRevoked,
  });
  const remaining = useCountdown(value.invitation.expiresAt);
  return (
    <DialogContent
      title={`Pair ${value.device.label}`}
      description="Shown once. Choose how this endpoint will receive its setup details."
    >
      <div className="space-y-5 p-5">
        <div
          role="tablist"
          aria-label="Setup method"
          className="flex gap-1 rounded-md border border-[#d7e1e8] bg-[#f6f9fb] p-1"
        >
          {SETUP_METHODS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={method === option.value}
              onClick={() => {
                setMethod(option.value);
                setCopied(false);
              }}
              className={cn(
                "flex-1 rounded px-3 py-1.5 text-[12px] text-[#667987]",
                method === option.value &&
                  "bg-white text-[#173b57] shadow-[0_1px_3px_rgba(23,59,87,.12)]",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="rounded-lg border border-[#b9cedb] bg-[#f6f9fb] p-5 text-center">
          {method === "qr" && (
            <>
              <p className="equipment-label text-[#667987]">Scan to set up</p>
              <div className="mt-3 grid place-items-center">
                <div className="rounded-md bg-white p-3">
                  <QRCodeSVG
                    value={value.invitation.setupUrl}
                    size={188}
                    aria-label={`Setup QR code for ${value.device.label}`}
                  />
                </div>
              </div>
              <p className="mt-3 text-[12px] text-[#667987]">
                Scan this from the device you are setting up.
              </p>
            </>
          )}
          {method === "code" && (
            <>
              <p className="equipment-label text-[#667987]">
                Provisioning code
              </p>
              <p className="mt-3 font-mono text-4xl tracking-[.25em] text-[#173b57]">
                {value.invitation.code.slice(0, 3)}{" "}
                {value.invitation.code.slice(3)}
              </p>
              <p className="mt-3 text-[12px] text-[#667987]">
                Read this into the headset before it expires.
              </p>
            </>
          )}
          {method === "link" && (
            <>
              <p className="equipment-label text-[#667987]">Setup link</p>
              <p className="mt-3 break-all rounded-md border border-[#d7e1e8] bg-white p-3 text-left font-mono text-[11px] text-[#173b57]">
                {value.invitation.setupUrl}
              </p>
              <p className="mt-3 text-[12px] text-[#667987]">
                Open this in the browser on the device you are setting up.
              </p>
            </>
          )}
          <p className="mt-3 text-[12px] text-[#667987]" role="timer">
            {remaining > 0
              ? `Expires in ${formatRemaining(remaining)}`
              : "Expired — revoke this invitation and issue another."}
          </p>
        </div>

        <div className="flex justify-between gap-2">
          <Button
            variant="secondary"
            onClick={() =>
              void navigator.clipboard
                .writeText(
                  method === "code"
                    ? value.invitation.code
                    : value.invitation.setupUrl,
                )
                .then(() => setCopied(true))
            }
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}{" "}
            {copied ? "Copied" : method === "code" ? "Copy code" : "Copy link"}
          </Button>
          <Button
            variant="danger"
            disabled={revoke.isPending}
            onClick={() => revoke.mutate()}
          >
            Revoke before use
          </Button>
        </div>
        {revoke.isError && (
          <p role="alert" className="text-[12px] text-[#874343]">
            {apiErrorMessage(revoke.error)}
          </p>
        )}
      </div>
    </DialogContent>
  );
}

function DeviceDialog({
  device,
  contacts,
  onSaved,
}: {
  device: Device | null;
  contacts: Contact[];
  onSaved: () => void;
}) {
  const methods = useForm<DeviceForm>({
    resolver: zodResolver(deviceSchema),
    values: {
      contactId: device?.contactId ?? contacts[0]?.id ?? "",
      label: device?.label ?? "",
      type: device?.type ?? "realwear",
      identifier: device?.identifier ?? "",
    },
  });
  const save = useMutation({
    mutationFn: (values: DeviceForm) =>
      device
        ? api.patch("/devices/" + device.id, values)
        : api.post("/devices", values),
    onSuccess: onSaved,
    onError: (error) =>
      methods.setError("root", { message: apiErrorMessage(error) }),
  });
  return (
    <DialogContent
      title={device ? "Edit device" : "Register device"}
      description="Identifiers must be unique within this organization."
    >
      <FormProvider {...methods}>
        <form
          className="space-y-5 p-5"
          onSubmit={methods.handleSubmit((values) => save.mutate(values))}
        >
          <TextField<DeviceForm> name="label" label="Device label" />
          <TextField<DeviceForm>
            name="identifier"
            label="Hardware or endpoint identifier"
          />
          <SelectField<DeviceForm>
            name="type"
            label="Device type"
            options={[
              { value: "realwear", label: "RealWear" },
              { value: "web", label: "Web" },
              { value: "mobile", label: "Mobile" },
              { value: "other", label: "Other" },
            ]}
          />
          <ComboboxField<DeviceForm>
            name="contactId"
            label="Assigned contact"
            placeholder="Search contacts"
            options={contacts.map((contact) => ({
              value: contact.id,
              label: contact.displayName,
            }))}
          />
          <p className="rounded-lg border border-[#d7e1e8] bg-[#f6f9fb] p-3 text-[11px] leading-5 text-[#667987]">
            Presence, last seen time, and app version are reported by the paired
            endpoint and cannot be edited here.
          </p>
          <FormError message={methods.formState.errors.root?.message} />
          <div className="flex justify-end border-t border-[#d7e1e8] pt-4">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save device"}
            </Button>
          </div>
        </form>
      </FormProvider>
    </DialogContent>
  );
}

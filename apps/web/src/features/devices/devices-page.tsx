import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Glasses,
  Globe2,
  KeyRound,
  Pencil,
  Plus,
  Trash2,
  Unplug,
} from "lucide-react";
import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { Link } from "react-router-dom";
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
import { formatDate } from "../../lib/utils";
import {
  DEVICE_ASSIGNMENT_DESCRIPTION,
  DEVICE_ASSIGNMENT_LABEL,
  DEVICE_ASSIGNMENT_PLACEHOLDER,
} from "./device-assignment";
import { EnrollmentPanel } from "./enrollment-panel";

const deviceSchema = z.object({
  contactId: z.string().uuid("Select an assigned person"),
  label: z.string().min(2, "Enter a device label"),
  type: z.enum(["realwear", "web", "mobile", "other"]),
  identifier: z.string().min(2, "Enter the hardware or endpoint identifier"),
});
type DeviceForm = z.infer<typeof deviceSchema>;

export function DevicesPage() {
  const [state, setState] = useTableState("label:asc");
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<Device | null>(null);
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
        header: DEVICE_ASSIGNMENT_LABEL,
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
                onClick={() => setEditing(row.original)}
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
        description="Register independently authenticated field endpoints and assign each one to the person responsible for it."
        actions={
          <Can permission="device.create">
            <Button asChild>
              <Link to="/devices/register">
                <Plus size={16} />
                Register device
              </Link>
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
        emptyDescription="Register a RealWear or web endpoint after adding its assigned person."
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
      <Dialog
        open={Boolean(editing)}
        onOpenChange={(next) => !next && setEditing(null)}
      >
        {editing && (
          <DeviceDialog
            device={editing}
            contacts={contacts.data ?? []}
            onSaved={() => {
              setEditing(null);
              void queryClient.invalidateQueries({ queryKey: ["devices"] });
              void queryClient.invalidateQueries({ queryKey: ["readiness"] });
            }}
          />
        )}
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

function EnrollmentDialog({
  value,
  onRevoked,
}: {
  value: { device: Device; invitation: EnrollmentInvitation };
  onRevoked: () => void;
}) {
  return (
    <DialogContent
      title={`Pair ${value.device.label}`}
      description="Shown once. Choose how this endpoint will receive its setup details."
    >
      <div className="p-5">
        <EnrollmentPanel
          device={value.device}
          invitation={value.invitation}
          onRevoked={onRevoked}
        />
      </div>
    </DialogContent>
  );
}

function DeviceDialog({
  device,
  contacts,
  onSaved,
}: {
  device: Device;
  contacts: Contact[];
  onSaved: () => void;
}) {
  const methods = useForm<DeviceForm>({
    resolver: zodResolver(deviceSchema),
    values: {
      contactId: device.contactId,
      label: device.label,
      type: device.type,
      identifier: device.identifier,
    },
  });
  const save = useMutation({
    mutationFn: (values: DeviceForm) =>
      api.patch("/devices/" + device.id, values),
    onSuccess: onSaved,
    onError: (error) =>
      methods.setError("root", { message: apiErrorMessage(error) }),
  });
  return (
    <DialogContent
      title="Edit device"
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
            label={DEVICE_ASSIGNMENT_LABEL}
            placeholder={DEVICE_ASSIGNMENT_PLACEHOLDER}
            description={DEVICE_ASSIGNMENT_DESCRIPTION}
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

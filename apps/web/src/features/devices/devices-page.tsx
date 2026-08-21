import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Glasses, Globe2, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { z } from "zod";
import { api, apiErrorMessage } from "../../api/client";
import { usePageQuery } from "../../api/queries";
import type { Contact, Device, PageResponse } from "../../api/types";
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

const deviceSchema = z.object({
  contactId: z.string().uuid("Select a contact"),
  label: z.string().min(2, "Enter a device label"),
  type: z.enum(["realwear", "web", "mobile", "other"]),
  identifier: z.string().min(2, "Enter the hardware or endpoint identifier"),
  status: z.enum(["unprovisioned", "online", "offline"]),
  appVersion: z.string(),
});
type DeviceForm = z.infer<typeof deviceSchema>;

export function DevicesPage() {
  const [state, setState] = useTableState("label:asc");
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<Device | null>(null);
  const [open, setOpen] = useState(false);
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
              <div className="mono mt-0.5 text-[11px] text-[#667987]">
                {row.original.identifier}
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
        header: "Status",
        cell: ({ getValue }) => <Badge>{String(getValue())}</Badge>,
      },
      {
        id: "contact",
        header: "Assigned contact",
        enableSorting: false,
        cell: ({ row }) => row.original.contact?.displayName ?? "—",
      },
      {
        accessorKey: "lastSeenAt",
        header: "Last seen",
        cell: ({ getValue }) => (
          <span className="mono text-xs text-[#667987]">
            {formatDate(getValue<string | null>())}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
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
    [remove],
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
    </div>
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
      status: device?.status ?? "unprovisioned",
      appVersion: device?.appVersion ?? "",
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
          <div className="grid gap-4 sm:grid-cols-2">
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
            <SelectField<DeviceForm>
              name="status"
              label="Registry status"
              options={[
                { value: "unprovisioned", label: "Unprovisioned" },
                { value: "online", label: "Online" },
                { value: "offline", label: "Offline" },
              ]}
            />
          </div>
          <ComboboxField<DeviceForm>
            name="contactId"
            label="Assigned contact"
            placeholder="Search contacts"
            options={contacts.map((contact) => ({
              value: contact.id,
              label: contact.displayName,
            }))}
          />
          <TextField<DeviceForm>
            name="appVersion"
            label="App version"
            description="Optional for unprovisioned devices."
          />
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

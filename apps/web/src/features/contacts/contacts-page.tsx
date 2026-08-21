import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { z } from "zod";
import { api, apiErrorMessage } from "../../api/client";
import { usePageQuery } from "../../api/queries";
import type { Contact, PageResponse, User } from "../../api/types";
import { DataTable } from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import {
  ComboboxField,
  FormError,
  TextField,
} from "../../components/form/fields";
import { PhoneField } from "../../components/form/phone-field";
import { PageHeader } from "../../components/layout/page-header";
import { Can } from "../../components/permissions/can";
import { Button } from "../../components/ui/button";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { formatPhone, isPhoneValid } from "../../lib/phone";
import { useAuth } from "../auth/auth-context";

const contactSchema = z.object({
  displayName: z.string().min(2, "Enter the person or endpoint name"),
  email: z.email("Enter a valid email").or(z.literal("")),
  phone: z
    .string()
    .refine(isPhoneValid, "Enter a number that can be dialed in that country"),
  externalRef: z.string(),
  linkedUserId: z.string().uuid().or(z.literal("")),
});
type ContactForm = z.infer<typeof contactSchema>;

export function ContactsPage() {
  const [state, setState] = useTableState("displayName:asc");
  const [editing, setEditing] = useState<Contact | null>(null);
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const { user: sessionUser } = useAuth();
  const contacts = usePageQuery<Contact>("contacts", "/contacts", state);
  const canReadUsers = sessionUser?.permissions.includes("user.read") ?? false;
  const users = useQuery({
    queryKey: ["users", "contact-link-options"],
    enabled: canReadUsers,
    queryFn: async () =>
      (
        await api.get<PageResponse<User>>("/users", {
          params: { page: 1, pageSize: 100, sort: "lastName:asc" },
        })
      ).data.data,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete("/contacts/" + id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["contacts"] });
      await queryClient.invalidateQueries({ queryKey: ["readiness"] });
    },
  });
  const columns = useMemo<ColumnDef<Contact>[]>(
    () => [
      {
        accessorKey: "displayName",
        header: "Contact",
        cell: ({ row }) => (
          <div>
            <div className="font-medium">{row.original.displayName}</div>
            <div className="mt-0.5 text-xs text-[#667987]">
              {row.original.email || "No email recorded"}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "phone",
        header: "Phone",
        cell: ({ getValue }) => (
          <span className="text-sm">
            {formatPhone(getValue<string | null>()) || "—"}
          </span>
        ),
      },
      {
        accessorKey: "externalRef",
        header: "External ref",
        cell: ({ getValue }) => (
          <span className="text-xs text-[#435d70]">
            {getValue<string | null>() || "—"}
          </span>
        ),
      },
      {
        id: "deviceCount",
        header: "Devices",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-xs">{row.original.deviceCount ?? 0}</span>
        ),
      },
      {
        id: "linkedUser",
        header: "Workspace account",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-xs text-[#435d70]">
            {row.original.linkedUser
              ? `${row.original.linkedUser.firstName} ${row.original.linkedUser.lastName}`
              : "—"}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            <Can permission="contact.update">
              <Button
                size="icon"
                variant="quiet"
                aria-label={"Edit " + row.original.displayName}
                onClick={() => {
                  setEditing(row.original);
                  setOpen(true);
                }}
              >
                <Pencil size={16} />
              </Button>
            </Can>
            <Can permission="contact.delete">
              <ConfirmationDialog
                trigger={
                  <Button
                    size="icon"
                    variant="quiet"
                    aria-label={"Delete " + row.original.displayName}
                  >
                    <Trash2 size={16} />
                  </Button>
                }
                title="Delete this contact?"
                description="The contact will leave groups and cannot be selected for new devices. Historical call records remain."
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
        eyebrow="Consultation directory"
        title="Contacts"
        description="Keep the people and remote endpoints that operators consult linked to clear field references."
        actions={
          <Can permission="contact.create">
            <Button
              onClick={() => {
                setEditing(null);
                setOpen(true);
              }}
            >
              <Plus size={16} />
              Add contact
            </Button>
          </Can>
        }
      />
      <DataTable
        data={contacts.data?.data ?? []}
        columns={columns}
        meta={contacts.data?.meta}
        state={state}
        onStateChange={setState}
        loading={contacts.isPending}
        error={contacts.isError}
        onRetry={() => void contacts.refetch()}
        searchPlaceholder="Search contacts"
        emptyTitle="No consultation contacts"
        emptyDescription="Add the first field contact before registering a device."
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <ContactDialog
          contact={editing}
          users={users.data ?? []}
          canLinkUser={canReadUsers}
          onSaved={() => {
            setOpen(false);
            void queryClient.invalidateQueries({ queryKey: ["contacts"] });
            void queryClient.invalidateQueries({ queryKey: ["readiness"] });
          }}
        />
      </Dialog>
    </div>
  );
}

function ContactDialog({
  contact,
  users,
  canLinkUser,
  onSaved,
}: {
  contact: Contact | null;
  users: User[];
  canLinkUser: boolean;
  onSaved: () => void;
}) {
  const methods = useForm<ContactForm>({
    resolver: zodResolver(contactSchema),
    values: {
      displayName: contact?.displayName ?? "",
      email: contact?.email ?? "",
      phone: contact?.phone ?? "",
      externalRef: contact?.externalRef ?? "",
      linkedUserId: contact?.linkedUserId ?? "",
    },
  });
  const save = useMutation({
    mutationFn: (values: ContactForm) => {
      const payload = {
        displayName: values.displayName.trim(),
        email: values.email.trim() || undefined,
        phone: values.phone.trim() || undefined,
        externalRef: values.externalRef.trim() || undefined,
        linkedUserId: contact
          ? values.linkedUserId || null
          : values.linkedUserId || undefined,
      };
      return contact
        ? api.patch("/contacts/" + contact.id, payload)
        : api.post("/contacts", payload);
    },
    onSuccess: onSaved,
    onError: (error) =>
      methods.setError("root", { message: apiErrorMessage(error) }),
  });
  return (
    <DialogContent
      title={contact ? "Edit contact" : "Add contact"}
      description="Use recognizable information that an operator can verify before a consultation."
    >
      <FormProvider {...methods}>
        <form
          className="space-y-5 p-5"
          onSubmit={methods.handleSubmit((values) => save.mutate(values))}
        >
          <TextField<ContactForm> name="displayName" label="Display name" />
          <TextField<ContactForm> name="email" label="Email" type="email" />
          <PhoneField<ContactForm>
            name="phone"
            label="Phone"
            description="Stored in international format so any operator can dial it."
          />
          <TextField<ContactForm>
            name="externalRef"
            label="External reference"
            description="Optional identifier used by your field operation."
          />
          {canLinkUser && (
            <ComboboxField<ContactForm>
              name="linkedUserId"
              label="Linked workspace account"
              placeholder="No linked account"
              description="Identity link only; it does not grant credentials, roles, or permissions."
              options={[
                { value: "", label: "No linked account" },
                ...users.map((user) => ({
                  value: user.id,
                  label: `${user.firstName} ${user.lastName} · ${user.email}`,
                })),
              ]}
            />
          )}
          <FormError message={methods.formState.errors.root?.message} />
          <div className="flex justify-end border-t border-[#d7e1e8] pt-4">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save contact"}
            </Button>
          </div>
        </form>
      </FormProvider>
    </DialogContent>
  );
}

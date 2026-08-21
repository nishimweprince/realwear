import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, Trash2, UsersRound } from "lucide-react";
import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { z } from "zod";
import { api, apiErrorMessage } from "../../api/client";
import { usePageQuery } from "../../api/queries";
import type { Contact, ContactGroup, PageResponse } from "../../api/types";
import { DataTable } from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import {
  FormError,
  MultiSelectField,
  TextareaField,
  TextField,
} from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import { Can } from "../../components/permissions/can";
import { Button } from "../../components/ui/button";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { useSessionStore } from "../../stores/session-store";

const groupSchema = z.object({
  name: z.string().min(2, "Enter a group name"),
  description: z.string(),
  contactIds: z.array(z.string()),
});
type GroupForm = z.infer<typeof groupSchema>;

export function ContactGroupsPage() {
  const [state, setState] = useTableState("name:asc");
  const [editing, setEditing] = useState<ContactGroup | null>(null);
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const groups = usePageQuery<ContactGroup>(
    "contact-groups",
    "/contact-groups",
    state,
  );
  const contacts = useQuery({
    queryKey: ["contacts", "group-options"],
    queryFn: async () =>
      (
        await api.get<PageResponse<Contact>>("/contacts", {
          params: { page: 1, pageSize: 100, sort: "displayName:asc" },
        })
      ).data.data,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete("/contact-groups/" + id),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["contact-groups"] }),
  });
  const columns = useMemo<ColumnDef<ContactGroup>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Group",
        cell: ({ row }) => (
          <div className="flex items-start gap-3">
            <div className="grid size-9 shrink-0 place-items-center rounded-md border border-[#c7d5de] bg-[#f6f9fb] text-[#435d70]">
              <UsersRound size={17} />
            </div>
            <div>
              <div className="font-medium">{row.original.name}</div>
              <div className="mt-0.5 max-w-md text-xs text-[#667987]">
                {row.original.description || "No description"}
              </div>
            </div>
          </div>
        ),
      },
      {
        id: "memberCount",
        header: "Members",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-xs">{row.original.memberCount ?? 0}</span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            <Can permission="contactGroup.update">
              <Button
                size="icon"
                variant="quiet"
                aria-label={"Edit " + row.original.name}
                onClick={() => {
                  setEditing(row.original);
                  setOpen(true);
                }}
              >
                <Pencil size={16} />
              </Button>
            </Can>
            <Can permission="contactGroup.delete">
              <ConfirmationDialog
                trigger={
                  <Button
                    size="icon"
                    variant="quiet"
                    aria-label={"Delete " + row.original.name}
                  >
                    <Trash2 size={16} />
                  </Button>
                }
                title="Delete this contact group?"
                description="Contacts remain available, but this grouping will no longer be available to operators."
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
        eyebrow="Routing sets"
        title="Contact groups"
        description="Organize contacts into sets that match real response teams and specialist routes."
        actions={
          <Can permission="contactGroup.create">
            <Button
              onClick={() => {
                setEditing(null);
                setOpen(true);
              }}
            >
              <Plus size={16} />
              Add group
            </Button>
          </Can>
        }
      />
      <DataTable
        data={groups.data?.data ?? []}
        columns={columns}
        meta={groups.data?.meta}
        state={state}
        onStateChange={setState}
        loading={groups.isPending}
        error={groups.isError}
        onRetry={() => void groups.refetch()}
        searchPlaceholder="Search contact groups"
        emptyTitle="No contact groups"
        emptyDescription="Create a response team or specialist route, then select its contacts."
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <GroupDialog
          group={editing}
          contacts={contacts.data ?? []}
          onSaved={() => {
            setOpen(false);
            void queryClient.invalidateQueries({
              queryKey: ["contact-groups"],
            });
          }}
        />
      </Dialog>
    </div>
  );
}

function GroupDialog({
  group,
  contacts,
  onSaved,
}: {
  group: ContactGroup | null;
  contacts: Contact[];
  onSaved: () => void;
}) {
  const canAssignMembers = useSessionStore((state) =>
    (state.user?.permissions ?? []).includes("contactGroup.assign"),
  );
  const detail = useQuery({
    queryKey: ["contact-group", group?.id],
    enabled: Boolean(group),
    queryFn: async () =>
      (await api.get<ContactGroup>("/contact-groups/" + group!.id)).data,
  });
  const methods = useForm<GroupForm>({
    resolver: zodResolver(groupSchema),
    values: {
      name: detail.data?.name ?? group?.name ?? "",
      description: detail.data?.description ?? group?.description ?? "",
      contactIds: detail.data?.members?.map((contact) => contact.id) ?? [],
    },
  });
  const save = useMutation({
    mutationFn: async (values: GroupForm) => {
      const payload = { name: values.name, description: values.description };
      const saved = group
        ? await api.patch<ContactGroup>("/contact-groups/" + group.id, payload)
        : await api.post<ContactGroup>("/contact-groups", payload);
      if (canAssignMembers) {
        await api.put("/contact-groups/" + saved.data.id + "/members", {
          contactIds: values.contactIds,
        });
      }
    },
    onSuccess: onSaved,
    onError: (error) =>
      methods.setError("root", { message: apiErrorMessage(error) }),
  });
  return (
    <DialogContent
      title={group ? "Edit contact group" : "Add contact group"}
      description="Membership changes replace the group’s current contact list."
    >
      <FormProvider {...methods}>
        <form
          className="space-y-5 p-5"
          onSubmit={methods.handleSubmit((values) => save.mutate(values))}
        >
          <TextField<GroupForm> name="name" label="Group name" />
          <TextareaField<GroupForm> name="description" label="Description" />
          {canAssignMembers && (
            <MultiSelectField<GroupForm>
              name="contactIds"
              label="Members"
              description="Select the contacts operators should see in this route."
              options={contacts.map((contact) => ({
                value: contact.id,
                label: contact.displayName,
                description: contact.externalRef ?? contact.email ?? undefined,
              }))}
            />
          )}
          <FormError message={methods.formState.errors.root?.message} />
          <div className="flex justify-end border-t border-[#d7e1e8] pt-4">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save group"}
            </Button>
          </div>
        </form>
      </FormProvider>
    </DialogContent>
  );
}

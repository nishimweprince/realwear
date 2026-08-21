import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { api, apiErrorMessage } from "../../api/client";
import type { Role, User } from "../../api/types";
import { DataTable } from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import {
  FormError,
  MultiSelectField,
  SelectField,
  TextField,
} from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import { Can } from "../../components/permissions/can";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { usePageQuery } from "../../api/queries";
import { formatDate } from "../../lib/utils";
import { createUserSchema, userSchema, type UserForm } from "./user-schema";

export function UsersPage() {
  const [tableState, setTableState] = useTableState("lastName:asc");
  const [editing, setEditing] = useState<User | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const queryClient = useQueryClient();
  const users = usePageQuery<User>("users", "/users", tableState);
  const roles = useQuery({
    queryKey: ["roles"],
    queryFn: async () => (await api.get<Role[]>("/roles")).data,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete("/users/" + id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });
  const columns = useMemo<ColumnDef<User>[]>(
    () => [
      {
        accessorKey: "lastName",
        header: "Person",
        cell: ({ row }) => (
          <div>
            <div className="font-semibold">
              {row.original.firstName} {row.original.lastName}
            </div>
            <div className="mt-0.5 text-xs text-[#66748c]">
              {row.original.email}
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
        id: "roles",
        header: "Roles",
        enableSorting: false,
        cell: ({ row }) =>
          row.original.roles.length ? (
            <span className="text-sm">
              {row.original.roles.map((role) => role.name).join(", ")}
            </span>
          ) : (
            <span className="text-sm text-[#825513]">Role needed</span>
          ),
      },
      {
        accessorKey: "lastLoginAt",
        header: "Last sign-in",
        cell: ({ getValue }) => (
          <span className="mono text-xs text-[#66748c]">
            {formatDate(getValue<string | null>())}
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
            <Can permission="user.update">
              <Button
                size="icon"
                variant="quiet"
                aria-label={"Edit " + row.original.firstName}
                onClick={() => {
                  setEditing(row.original);
                  setDialogOpen(true);
                }}
              >
                <Pencil size={16} />
              </Button>
            </Can>
            <Can permission="user.delete">
              <ConfirmationDialog
                trigger={
                  <Button
                    size="icon"
                    variant="quiet"
                    aria-label={"Delete " + row.original.firstName}
                  >
                    <Trash2 size={16} />
                  </Button>
                }
                title="Delete this user?"
                description="The user will lose access immediately. Historical audit records remain."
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
        eyebrow="Access roster"
        title="People"
        description="Invite operators and viewers, then assign the roles that define what each person can control."
        actions={
          <Can permission="user.create">
            <Button
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              <Plus size={16} />
              Add user
            </Button>
          </Can>
        }
      />
      <DataTable
        data={users.data?.data ?? []}
        columns={columns}
        meta={users.data?.meta}
        state={tableState}
        onStateChange={setTableState}
        loading={users.isPending}
        error={users.isError}
        onRetry={() => void users.refetch()}
        searchPlaceholder="Search people"
        emptyTitle="No people are registered"
        emptyDescription="Add an administrator or operator to begin assigning control-plane access."
      />
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <UserDialog
          user={editing}
          roles={roles.data ?? []}
          onSaved={() => {
            setDialogOpen(false);
            void queryClient.invalidateQueries({ queryKey: ["users"] });
            void queryClient.invalidateQueries({ queryKey: ["readiness"] });
          }}
        />
      </Dialog>
    </div>
  );
}

function UserDialog({
  user,
  roles,
  onSaved,
}: {
  user: User | null;
  roles: Role[];
  onSaved: () => void;
}) {
  const methods = useForm<UserForm>({
    resolver: zodResolver(user ? userSchema : createUserSchema),
    values: {
      firstName: user?.firstName ?? "",
      lastName: user?.lastName ?? "",
      email: user?.email ?? "",
      status: user?.status ?? "invited",
      temporaryPassword: "",
      roleIds: user?.roles.map((role) => role.id) ?? [],
    },
  });
  const save = useMutation({
    mutationFn: async (values: UserForm) => {
      const base = {
        firstName: values.firstName,
        lastName: values.lastName,
        status: values.status,
      };
      if (user) {
        await api.patch("/users/" + user.id, base);
        await api.put("/users/" + user.id + "/roles", {
          roleIds: values.roleIds,
        });
      } else {
        const created = await api.post<User>("/users", {
          ...base,
          email: values.email,
          temporaryPassword: values.temporaryPassword || undefined,
        });
        if (values.roleIds.length) {
          await api.put("/users/" + created.data.id + "/roles", {
            roleIds: values.roleIds,
          });
        }
      }
    },
    onSuccess: onSaved,
    onError: (error) =>
      methods.setError("root", { message: apiErrorMessage(error) }),
  });
  return (
    <DialogContent
      title={user ? "Edit user" : "Add user"}
      description={
        user
          ? "Update access status and role assignments."
          : "Create an invitation or an active development account."
      }
    >
      <FormProvider {...methods}>
        <form
          className="space-y-5 p-5"
          onSubmit={methods.handleSubmit((values) => save.mutate(values))}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField<UserForm> name="firstName" label="First name" />
            <TextField<UserForm> name="lastName" label="Last name" />
          </div>
          <TextField<UserForm>
            name="email"
            label="Email address"
            type="email"
            disabled={Boolean(user)}
            className={user ? "opacity-70" : undefined}
          />
          <SelectField<UserForm>
            name="status"
            label="Access status"
            options={[
              { value: "invited", label: "Invited" },
              { value: "active", label: "Active" },
              { value: "disabled", label: "Disabled" },
            ]}
          />
          {!user && (
            <TextField<UserForm>
              name="temporaryPassword"
              label="Temporary password"
              type="password"
              description="Optional for invitations. Use 12 or more characters for an active demo account."
            />
          )}
          <MultiSelectField<UserForm>
            name="roleIds"
            label="Assigned roles"
            description="A user receives the union of permissions in these roles."
            options={roles.map((role) => ({
              value: role.id,
              label: role.name,
              description: role.description,
            }))}
          />
          <FormError message={methods.formState.errors.root?.message} />
          <div className="flex justify-end gap-2 border-t border-[#d9e0e8] pt-4">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save user"}
            </Button>
          </div>
        </form>
      </FormProvider>
    </DialogContent>
  );
}

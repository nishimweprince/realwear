import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, Send, Trash2, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { api, apiErrorMessage } from "../../api/client";
import type { RoleSummary, User } from "../../api/types";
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
import { useAuth } from "../auth/auth-context";
import { createUserSchema, userSchema, type UserForm } from "./user-schema";

export function UsersPage() {
  const [tableState, setTableState] = useTableState("lastName:asc");
  const [editing, setEditing] = useState<User | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const users = usePageQuery<User>("users", "/users", tableState);
  const roles = useQuery({
    queryKey: ["roles"],
    queryFn: async () => (await api.get<RoleSummary[]>("/roles")).data,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete("/users/" + id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });
  const invitationAction = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "resend" | "revoke" }) =>
      api.post(`/users/${id}/invitation/${action}`),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (error) => setActionError(apiErrorMessage(error)),
  });
  const activeAdminCount =
    users.data?.data.filter(
      (user) =>
        user.status === "active" &&
        user.roles.some((role) => role.name === "OrgAdmin"),
    ).length ?? 0;
  const columns = useMemo<ColumnDef<User>[]>(
    () => [
      {
        accessorKey: "lastName",
        header: "Person",
        cell: ({ row }) => (
          <div>
            <div className="font-medium">
              {row.original.firstName} {row.original.lastName}
            </div>
            <div className="mt-0.5 text-xs text-[#667987]">
              {row.original.email}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <div className="space-y-1">
            <Badge>{row.original.status}</Badge>
            {row.original.status === "invited" && row.original.invitation && (
              <div
                className={
                  row.original.invitation.state === "delivery_failed"
                    ? "text-[11px] text-[#a54b4b]"
                    : "text-[11px] text-[#667987]"
                }
              >
                Invitation {row.original.invitation.state.replace("_", " ")}
              </div>
            )}
          </div>
        ),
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
          <span className="text-xs text-[#667987]">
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
            {row.original.status === "invited" &&
              row.original.invitation?.state !== "accepted" && (
                <>
                  <Can permission="user.create">
                    <Button
                      size="icon"
                      variant="quiet"
                      aria-label={`Resend invitation to ${row.original.firstName}`}
                      onClick={() =>
                        invitationAction.mutate({
                          id: row.original.id,
                          action: "resend",
                        })
                      }
                    >
                      <Send size={15} />
                    </Button>
                  </Can>
                  {row.original.invitation?.state === "pending" && (
                    <Can permission="user.update">
                      <Button
                        size="icon"
                        variant="quiet"
                        aria-label={`Revoke invitation for ${row.original.firstName}`}
                        onClick={() =>
                          invitationAction.mutate({
                            id: row.original.id,
                            action: "revoke",
                          })
                        }
                      >
                        <XCircle size={15} />
                      </Button>
                    </Can>
                  )}
                </>
              )}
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
            {row.original.id !== currentUser?.id &&
              !(
                row.original.status === "active" &&
                row.original.roles.some((role) => role.name === "OrgAdmin") &&
                activeAdminCount <= 1
              ) && (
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
              )}
          </div>
        ),
      },
    ],
    [activeAdminCount, currentUser?.id, invitationAction, remove],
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
              Invite person
            </Button>
          </Can>
        }
      />
      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-[#dababa] bg-[#fbf1f1] p-3 text-[13px] text-[#874343]"
        >
          {actionError}
        </div>
      )}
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
          currentUserId={currentUser?.id}
          protectLastAdmin={Boolean(
            editing?.status === "active" &&
            editing.roles.some((role) => role.name === "OrgAdmin") &&
            activeAdminCount <= 1,
          )}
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
  currentUserId,
  protectLastAdmin,
  onSaved,
}: {
  user: User | null;
  roles: RoleSummary[];
  currentUserId?: string;
  protectLastAdmin: boolean;
  onSaved: () => void;
}) {
  const methods = useForm<UserForm>({
    resolver: zodResolver(user ? userSchema : createUserSchema),
    values: {
      firstName: user?.firstName ?? "",
      lastName: user?.lastName ?? "",
      email: user?.email ?? "",
      status: user?.status === "disabled" ? "disabled" : "active",
      roleIds: user?.roles.map((role) => role.id) ?? [],
    },
  });
  const save = useMutation({
    mutationFn: async (values: UserForm) => {
      const base: {
        firstName: string;
        lastName: string;
        status?: "active" | "disabled";
      } = {
        firstName: values.firstName,
        lastName: values.lastName,
      };
      if (user) {
        if (
          user.status !== "invited" &&
          user.id !== currentUserId &&
          !protectLastAdmin
        )
          base.status = values.status;
        await api.patch("/users/" + user.id, base);
        if (!protectLastAdmin) {
          await api.put("/users/" + user.id + "/roles", {
            roleIds: values.roleIds,
          });
        }
      } else {
        await api.post<User>("/users", {
          ...base,
          email: values.email,
          roleIds: values.roleIds,
        });
      }
    },
    onSuccess: onSaved,
    onError: (error) =>
      methods.setError("root", { message: apiErrorMessage(error) }),
  });
  return (
    <DialogContent
      title={user ? "Edit person" : "Invite person"}
      description={
        user
          ? "Update access status and role assignments."
          : "Assign at least one role, then send a one-time activation link."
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
          {protectLastAdmin && (
            <div className="rounded-md border border-[#e2cfad] bg-[#fff9ed] p-3 text-[12px] text-[#825513]">
              This is the last active OrgAdmin visible in the roster. Its status
              and roles are protected; assign another active OrgAdmin first.
            </div>
          )}
          {user &&
            user.status !== "invited" &&
            user.id !== currentUserId &&
            !protectLastAdmin && (
              <SelectField<UserForm>
                name="status"
                label="Access status"
                options={[
                  { value: "active", label: "Active" },
                  { value: "disabled", label: "Disabled" },
                ]}
              />
            )}
          {!protectLastAdmin && (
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
          )}
          <FormError message={methods.formState.errors.root?.message} />
          <div className="flex justify-end gap-2 border-t border-[#d7e1e8] pt-4">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending
                ? "Saving…"
                : user
                  ? "Save person"
                  : "Send invitation"}
            </Button>
          </div>
        </form>
      </FormProvider>
    </DialogContent>
  );
}

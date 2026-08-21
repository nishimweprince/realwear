import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Plus, Shield, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { z } from "zod";
import { api, apiErrorMessage } from "../../api/client";
import type { Permission, Role } from "../../api/types";
import {
  FormError,
  TextareaField,
  TextField,
} from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import { Can } from "../../components/permissions/can";
import { ErrorState, LoadingState } from "../../components/state/state-panel";
import { Button } from "../../components/ui/button";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { cn } from "../../lib/utils";

const roleSchema = z.object({
  name: z.string().min(2, "Enter a role name"),
  description: z.string(),
});
type RoleForm = z.infer<typeof roleSchema>;

export function RolesPage() {
  const queryClient = useQueryClient();
  const roles = useQuery({
    queryKey: ["roles"],
    queryFn: async () => (await api.get<Role[]>("/roles")).data,
  });
  const permissions = useQuery({
    queryKey: ["permissions"],
    queryFn: async () => (await api.get<Permission[]>("/permissions")).data,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [permissionDraft, setPermissionDraft] = useState<{
    roleId: string;
    ids: string[];
  } | null>(null);
  const [editing, setEditing] = useState<Role | null>(null);
  const [open, setOpen] = useState(false);
  const selectedRole =
    roles.data?.find((role) => role.id === selectedId) ?? roles.data?.[0];
  const selectedPermissions = selectedRole
    ? permissionDraft?.roleId === selectedRole.id
      ? permissionDraft.ids
      : selectedRole.permissions.map((permission) => permission.id)
    : [];

  const savePermissions = useMutation({
    mutationFn: () =>
      api.put("/roles/" + selectedRole!.id + "/permissions", {
        permissionIds: selectedPermissions,
      }),
    onSuccess: async () => {
      setPermissionDraft(null);
      await queryClient.invalidateQueries({ queryKey: ["roles"] });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete("/roles/" + id),
    onSuccess: async () => {
      setSelectedId(null);
      await queryClient.invalidateQueries({ queryKey: ["roles"] });
    },
  });
  const grouped = useMemo(() => {
    return (permissions.data ?? []).reduce<Record<string, Permission[]>>(
      (result, permission) => {
        (result[permission.resource] ??= []).push(permission);
        return result;
      },
      {},
    );
  }, [permissions.data]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Authorization map"
        title="Roles and permissions"
        description="Bundle concrete control-plane actions into roles, then assign those roles to people."
        actions={
          <Can permission="role.create">
            <Button
              onClick={() => {
                setEditing(null);
                setOpen(true);
              }}
            >
              <Plus size={16} />
              Add role
            </Button>
          </Can>
        }
      />
      {roles.isPending || permissions.isPending ? (
        <div className="panel">
          <LoadingState />
        </div>
      ) : roles.isError || permissions.isError ? (
        <div className="panel">
          <ErrorState
            onRetry={() => {
              void roles.refetch();
              void permissions.refetch();
            }}
          />
        </div>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[240px_minmax(0,1fr)]">
          <section className="panel h-fit overflow-hidden">
            <div className="panel-label">Role catalog</div>
            <div className="space-y-1.5 p-2">
              {roles.data.map((role) => (
                <button
                  key={role.id}
                  type="button"
                  aria-pressed={selectedRole?.id === role.id}
                  onClick={() => {
                    setSelectedId(role.id);
                    setPermissionDraft(null);
                  }}
                  className={cn(
                    "flex w-full cursor-pointer items-start gap-2.5 rounded-md border px-3 py-3 text-left transition-colors",
                    selectedRole?.id === role.id
                      ? "border-[#9ebdd0] bg-[#edf4f8]"
                      : "border-transparent bg-white hover:border-[#d7e1e8] hover:bg-[#f6f9fb]",
                  )}
                >
                  <Shield
                    size={16}
                    className="mt-0.5 shrink-0 text-[#667987]"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 text-[13px] font-normal text-[#173b57]">
                      {role.name}
                      {role.isSystem && (
                        <span className="equipment-label text-[9px] text-[#667987]">
                          Starter
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-4 text-[#667987]">
                      {role.permissions.length} permissions
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>

          {selectedRole && (
            <section className="panel overflow-hidden">
              <div className="flex flex-col justify-between gap-4 border-b border-[#d7e1e8] p-4 sm:flex-row sm:items-start">
                <div>
                  <div className="equipment-label text-[#667987]">
                    Permission matrix
                  </div>
                  <h2 className="mt-2 font-display text-xl font-medium text-[#173b57]">
                    {selectedRole.name}
                  </h2>
                  <p className="mt-1 max-w-xl text-[13px] text-[#667987]">
                    {selectedRole.description || "No role description"}
                  </p>
                </div>
                <div className="flex gap-1">
                  <Can permission="role.update">
                    <Button
                      size="icon"
                      variant="quiet"
                      aria-label="Edit role details"
                      onClick={() => {
                        setEditing(selectedRole);
                        setOpen(true);
                      }}
                    >
                      <Pencil size={16} />
                    </Button>
                  </Can>
                  {!selectedRole.isSystem && (
                    <Can permission="role.delete">
                      <ConfirmationDialog
                        trigger={
                          <Button
                            size="icon"
                            variant="quiet"
                            aria-label="Delete role"
                          >
                            <Trash2 size={16} />
                          </Button>
                        }
                        title="Delete this role?"
                        description="Users assigned only to this role will lose its permissions."
                        onConfirm={() => remove.mutate(selectedRole.id)}
                      />
                    </Can>
                  )}
                </div>
              </div>
              <div className="grid items-start gap-3 bg-[#f6f9fb] p-3 sm:grid-cols-2 2xl:grid-cols-3">
                {Object.entries(grouped).map(([resource, entries]) => (
                  <section
                    key={resource}
                    className="rounded-md border border-[#d7e1e8] bg-white p-3"
                  >
                    <h3 className="font-display text-base font-medium capitalize text-[#173b57]">
                      {resource.replace(/([A-Z])/g, " $1")}
                    </h3>
                    <div className="mt-2 space-y-1.5">
                      {entries.map((permission) => {
                        const checked = selectedPermissions.includes(
                          permission.id,
                        );
                        return (
                          <label
                            key={permission.id}
                            className={cn(
                              "grid cursor-pointer grid-cols-[16px_minmax(0,1fr)] items-start gap-2.5 rounded-md border p-2.5",
                              checked
                                ? "border-[#a9c5d6] bg-[#edf4f8]"
                                : "border-[#d7e1e8] hover:bg-[#f7fafb]",
                            )}
                          >
                            <span
                              className={cn(
                                "mt-0.5 grid size-4 shrink-0 place-items-center rounded-sm border",
                                checked
                                  ? "border-[#3f7ca6] bg-[#3f7ca6] text-white"
                                  : "border-[#91a5b2] bg-white",
                              )}
                            >
                              {checked && <Check size={12} />}
                            </span>
                            <input
                              type="checkbox"
                              className="sr-only"
                              checked={checked}
                              onChange={(event) =>
                                setPermissionDraft({
                                  roleId: selectedRole.id,
                                  ids: event.target.checked
                                    ? [...selectedPermissions, permission.id]
                                    : selectedPermissions.filter(
                                        (id) => id !== permission.id,
                                      ),
                                })
                              }
                            />
                            <span>
                              <span className="block text-[13px] font-normal capitalize text-[#173b57]">
                                {permission.action}
                              </span>
                              <span className="mono mt-0.5 block truncate text-[10px] text-[#667987]">
                                {permission.key}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
              <Can permission="role.update">
                <div className="flex items-center justify-between gap-4 border-t border-[#d7e1e8] bg-[#f9fbfc] p-4">
                  <span className="text-[13px] text-[#667987]">
                    {selectedPermissions.length} permissions selected
                  </span>
                  <Button
                    onClick={() => savePermissions.mutate()}
                    disabled={savePermissions.isPending}
                  >
                    {savePermissions.isPending ? "Saving…" : "Save permissions"}
                  </Button>
                </div>
              </Can>
            </section>
          )}
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <RoleDialog
          role={editing}
          onSaved={() => {
            setOpen(false);
            void queryClient.invalidateQueries({ queryKey: ["roles"] });
          }}
        />
      </Dialog>
    </div>
  );
}

function RoleDialog({
  role,
  onSaved,
}: {
  role: Role | null;
  onSaved: () => void;
}) {
  const methods = useForm<RoleForm>({
    resolver: zodResolver(roleSchema),
    values: { name: role?.name ?? "", description: role?.description ?? "" },
  });
  const save = useMutation({
    mutationFn: (values: RoleForm) =>
      role
        ? api.patch("/roles/" + role.id, values)
        : api.post("/roles", values),
    onSuccess: onSaved,
    onError: (error) =>
      methods.setError("root", { message: apiErrorMessage(error) }),
  });
  return (
    <DialogContent
      title={role ? "Edit role" : "Add role"}
      description="Name the role by the responsibility people recognize."
    >
      <FormProvider {...methods}>
        <form
          className="space-y-5 p-5"
          onSubmit={methods.handleSubmit((values) => save.mutate(values))}
        >
          <TextField<RoleForm> name="name" label="Role name" />
          <TextareaField<RoleForm> name="description" label="Description" />
          <FormError message={methods.formState.errors.root?.message} />
          <div className="flex justify-end border-t border-[#d7e1e8] pt-4">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save role"}
            </Button>
          </div>
        </form>
      </FormProvider>
    </DialogContent>
  );
}

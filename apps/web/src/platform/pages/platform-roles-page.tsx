import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Save, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { z } from "zod";
import {
  FormError,
  TextField,
  TextareaField,
} from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../components/state/state-panel";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { cn } from "../../lib/utils";
import { platformApi, platformApiErrorMessage } from "../client";
import type { PlatformPermission, PlatformRole } from "../types";

const roleSchema = z.object({
  name: z.string().min(2),
  description: z.string().max(240),
});
type RoleForm = z.infer<typeof roleSchema>;

export function PlatformRolesPage() {
  const client = useQueryClient();
  const [selectedId, setSelectedId] = useState<string>();
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const roles = useQuery({
    queryKey: ["platform", "roles"],
    queryFn: () =>
      platformApi
        .get<PlatformRole[]>("/platform/roles")
        .then((response) => response.data),
  });
  const permissions = useQuery({
    queryKey: ["platform", "permissions"],
    queryFn: () =>
      platformApi
        .get<PlatformPermission[]>("/platform/permissions")
        .then((response) => response.data),
  });
  const current =
    roles.data?.find((role) => role.id === selectedId) ??
    (selectedId ? undefined : roles.data?.[0]);
  const currentPermissionIds =
    current?.permissions?.map((permission) => permission.id) ?? [];
  const effectivePermissions = selectedPermissions ?? currentPermissionIds;
  const save = useMutation({
    mutationFn: () =>
      platformApi.put(`/platform/roles/${current?.id}/permissions`, {
        permissionIds: effectivePermissions,
      }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["platform", "roles"] }),
  });
  const methods = useForm<RoleForm>({
    resolver: zodResolver(roleSchema),
    defaultValues: { name: "", description: "" },
  });
  const create = useMutation({
    mutationFn: (values: RoleForm) =>
      platformApi
        .post<PlatformRole>("/platform/roles", values)
        .then((response) => response.data),
    onSuccess: async (role) => {
      await client.invalidateQueries({ queryKey: ["platform", "roles"] });
      setSelectedId(role.id);
      setSelectedPermissions(undefined);
      setOpen(false);
      methods.reset();
    },
  });
  const submit = methods.handleSubmit(async (values) => {
    try {
      await create.mutateAsync(values);
    } catch (caught) {
      methods.setError("root", { message: platformApiErrorMessage(caught) });
    }
  });
  const savePermissions = async () => {
    setError(undefined);
    try {
      await save.mutateAsync();
      setSelectedPermissions(undefined);
    } catch (caught) {
      setError(platformApiErrorMessage(caught));
    }
  };
  if (roles.isLoading || permissions.isLoading)
    return (
      <section className="panel">
        <LoadingState />
      </section>
    );
  if (roles.isError || permissions.isError)
    return (
      <section className="panel">
        <ErrorState
          onRetry={() => {
            void roles.refetch();
            void permissions.refetch();
          }}
        />
      </section>
    );
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Independent permission catalog"
        title="Platform roles"
        description="Platform permissions govern organization metadata and platform operations only. Role changes revoke affected operator sessions."
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus size={16} />
            Create role
          </Button>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
        <section className="panel overflow-hidden">
          <div className="panel-label">Role registry</div>
          {roles.data?.length ? (
            <div className="divide-y divide-[#e7e0da]">
              {roles.data.map((role) => (
                <button
                  key={role.id}
                  onClick={() => {
                    setSelectedId(role.id);
                    setSelectedPermissions(
                      role.permissions?.map((permission) => permission.id) ??
                        [],
                    );
                  }}
                  className={cn(
                    "w-full px-4 py-4 text-left",
                    current?.id === role.id
                      ? "border-l-2 border-[#9a6738] bg-[#fff8f2]"
                      : "border-l-2 border-transparent hover:bg-[#faf9f7]",
                  )}
                >
                  <span className="flex items-center gap-2 text-[13px] font-medium text-[#2f2924]">
                    <ShieldCheck size={15} />
                    {role.name}
                    {role.isSystem && (
                      <span className="ml-auto text-[10px] uppercase text-[#8b7766]">
                        Starter
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-[11px] leading-4 text-[#73675d]">
                    {role.description}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No roles"
              description="Create a platform role to begin."
            />
          )}
        </section>
        <section className="panel overflow-hidden">
          <div className="panel-label">Permission matrix · {current?.name}</div>
          <div className="divide-y divide-[#e7e0da]">
            {permissions.data?.map((permission) => (
              <label
                key={permission.id}
                className="grid cursor-pointer gap-2 p-4 hover:bg-[#faf9f7] sm:grid-cols-[1fr_180px]"
              >
                <span>
                  <span className="block text-[13px] font-medium text-[#2f2924]">
                    {permission.key}
                  </span>
                  <span className="mt-1 block text-[11px] text-[#73675d]">
                    {permission.description}
                  </span>
                </span>
                <span className="flex items-center gap-2 text-[12px] text-[#5f544b]">
                  <input
                    type="checkbox"
                    className="size-4 accent-[#9a6738]"
                    checked={effectivePermissions.includes(permission.id)}
                    onChange={(event) =>
                      setSelectedPermissions((values) => {
                        const next = values ?? currentPermissionIds;
                        return event.target.checked
                          ? [...next, permission.id]
                          : next.filter((id) => id !== permission.id);
                      })
                    }
                  />
                  Grant to {current?.name}
                </span>
              </label>
            ))}
          </div>
          <div className="flex items-center justify-between gap-4 border-t border-[#dfd7d0] bg-[#faf9f7] p-4">
            {error ? (
              <p role="alert" className="text-[12px] text-[#8e433b]">
                {error}
              </p>
            ) : (
              <p className="text-[11px] text-[#73675d]">
                Saving invalidates sessions for assigned people.
              </p>
            )}
            <Button
              onClick={() => void savePermissions()}
              disabled={!current || save.isPending}
            >
              <Save size={16} />
              {save.isPending ? "Saving…" : "Save matrix"}
            </Button>
          </div>
        </section>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title="Create platform role"
          description="Start empty, then grant only the organization or platform operations permissions this role needs."
        >
          <FormProvider {...methods}>
            <form className="space-y-4 p-5" onSubmit={submit}>
              <TextField<RoleForm> name="name" label="Role name" />
              <TextareaField<RoleForm> name="description" label="Description" />
              <FormError message={methods.formState.errors.root?.message} />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={create.isPending}>
                  {create.isPending ? "Creating…" : "Create role"}
                </Button>
              </div>
            </form>
          </FormProvider>
        </DialogContent>
      </Dialog>
    </div>
  );
}

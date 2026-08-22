import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowRight,
  CircleCheck,
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { api, apiErrorMessage } from "../../api/client";
import type { PageMeta, Role, RoleSummary } from "../../api/types";
import { DataTable } from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import {
  FormError,
  TextareaField,
  TextField,
} from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import { Can } from "../../components/permissions/can";
import { Button } from "../../components/ui/button";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { Dialog, DialogContent } from "../../components/ui/dialog";

const roleSchema = z.object({
  name: z.string().min(2, "Enter a role name"),
  description: z.string(),
});
type RoleForm = z.infer<typeof roleSchema>;

export function RolesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [state, setState] = useTableState("name:asc");
  const [editing, setEditing] = useState<RoleSummary | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [createdRole, setCreatedRole] = useState<RoleSummary | null>(null);
  const roles = useQuery({
    queryKey: ["roles"],
    queryFn: async () => (await api.get<RoleSummary[]>("/roles")).data,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete("/roles/" + id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["roles"] });
    },
  });
  const page = useMemo(
    () => getRolePage(roles.data ?? [], state),
    [roles.data, state],
  );
  const columns = useMemo<ColumnDef<RoleSummary>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Role",
        cell: ({ row }) => (
          <div className="min-w-44">
            <div className="flex items-center gap-2 font-medium text-[#173b57]">
              <ShieldCheck size={16} className="shrink-0 text-[#667987]" />
              {row.original.name}
              {row.original.isSystem && (
                <span className="equipment-label rounded border border-[#c7d5de] bg-[#f6f9fb] px-1.5 py-0.5 text-[#667987]">
                  Starter
                </span>
              )}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "description",
        header: "Responsibility",
        cell: ({ getValue }) => (
          <span className="block max-w-xl text-[13px] text-[#435d70]">
            {getValue<string>() || "No description recorded"}
          </span>
        ),
      },
      {
        id: "permissionCount",
        header: "Permissions",
        enableSorting: true,
        cell: ({ row }) => (
          <div className="flex items-center gap-2 whitespace-nowrap">
            <KeyRound size={15} className="text-[#667987]" />
            <span>{row.original.permissionCount}</span>
          </div>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => navigate(`/roles/${row.original.id}/permissions`)}
            >
              <KeyRound size={15} />
              Permissions
            </Button>
            <Can permission="role.update">
              <Button
                size="icon"
                variant="quiet"
                aria-label={`Edit ${row.original.name}`}
                onClick={() => {
                  setEditing(row.original);
                  setFormOpen(true);
                }}
              >
                <Pencil size={16} />
              </Button>
            </Can>
            {!row.original.isSystem && (
              <Can permission="role.delete">
                <ConfirmationDialog
                  trigger={
                    <Button
                      size="icon"
                      variant="quiet"
                      aria-label={`Delete ${row.original.name}`}
                    >
                      <Trash2 size={16} />
                    </Button>
                  }
                  title={`Delete ${row.original.name}?`}
                  description="People assigned only to this role will lose its permissions. Historical audit records remain."
                  onConfirm={() => remove.mutate(row.original.id)}
                />
              </Can>
            )}
          </div>
        ),
      },
    ],
    [navigate, remove],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Authorization registry"
        title="Roles"
        description="Find and maintain responsibility bundles here. Permission assignment lives in each role’s dedicated ledger."
        actions={
          <Can permission="role.create">
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus size={16} />
              Add role
            </Button>
          </Can>
        }
      />
      <DataTable
        data={page.data}
        columns={columns}
        meta={page.meta}
        state={state}
        onStateChange={setState}
        loading={roles.isPending}
        error={roles.isError}
        onRetry={() => void roles.refetch()}
        searchPlaceholder="Search roles"
        emptyTitle={state.search ? "No matching roles" : "No roles yet"}
        emptyDescription={
          state.search
            ? "Try a different role name or responsibility."
            : "Add the first role, then choose the permissions it grants."
        }
      />

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <RoleDialog
          role={editing}
          onSaved={(savedRole) => {
            setFormOpen(false);
            void queryClient.invalidateQueries({ queryKey: ["roles"] });
            if (!editing) setCreatedRole(savedRole);
          }}
        />
      </Dialog>

      <Dialog
        open={Boolean(createdRole)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setCreatedRole(null);
        }}
      >
        {createdRole && (
          <DialogContent
            title="Role created"
            description={`${createdRole.name} is ready. It does not grant access until you choose its permissions.`}
          >
            <div className="p-5">
              <div className="flex items-start gap-3 rounded-md border border-[#b9d6d0] bg-[#eef7f5] p-4">
                <CircleCheck
                  size={21}
                  className="mt-0.5 shrink-0 text-[#356e66]"
                />
                <div>
                  <p className="font-medium text-[#173b57]">
                    Continue with access design
                  </p>
                  <p className="mt-1 text-[13px] leading-5 text-[#536c7d]">
                    Open the permission ledger to search, filter, and grant the
                    actions this role needs.
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  variant="secondary"
                  onClick={() => setCreatedRole(null)}
                >
                  Back to roles
                </Button>
                <Button
                  onClick={() => {
                    const destination = `/roles/${createdRole.id}/permissions`;
                    setCreatedRole(null);
                    navigate(destination);
                  }}
                >
                  Manage permissions
                  <ArrowRight size={16} />
                </Button>
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

function RoleDialog({
  role,
  onSaved,
}: {
  role: RoleSummary | null;
  onSaved: (role: RoleSummary) => void;
}) {
  const methods = useForm<RoleForm>({
    resolver: zodResolver(roleSchema),
    values: { name: role?.name ?? "", description: role?.description ?? "" },
  });
  const save = useMutation({
    mutationFn: async (values: RoleForm) => {
      const saved = (
        await (role
          ? api.patch<Role>("/roles/" + role.id, values)
          : api.post<Role>("/roles", values))
      ).data;
      return {
        id: saved.id,
        name: saved.name,
        description: saved.description,
        isSystem: saved.isSystem,
        permissionCount: saved.permissions.length,
      };
    },
    onSuccess: onSaved,
    onError: (error) =>
      methods.setError("root", { message: apiErrorMessage(error) }),
  });
  return (
    <DialogContent
      title={role ? "Edit role" : "Add role"}
      description="Name the role by the responsibility people recognize. Permissions are managed after the role exists."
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
              {save.isPending
                ? "Saving…"
                : role
                  ? "Save changes"
                  : "Create role"}
            </Button>
          </div>
        </form>
      </FormProvider>
    </DialogContent>
  );
}

function getRolePage(
  roles: RoleSummary[],
  state: { page: number; pageSize: number; search: string; sort: string },
) {
  const search = state.search.trim().toLocaleLowerCase();
  const filtered = search
    ? roles.filter((role) =>
        `${role.name} ${role.description}`.toLocaleLowerCase().includes(search),
      )
    : [...roles];
  const [sortKey, direction] = state.sort.split(":");
  const multiplier = direction === "desc" ? -1 : 1;
  filtered.sort((left, right) => {
    const leftValue =
      sortKey === "permissionCount"
        ? left.permissionCount
        : sortKey === "description"
          ? left.description
          : left.name;
    const rightValue =
      sortKey === "permissionCount"
        ? right.permissionCount
        : sortKey === "description"
          ? right.description
          : right.name;
    return (
      String(leftValue).localeCompare(String(rightValue), undefined, {
        numeric: true,
        sensitivity: "base",
      }) * multiplier
    );
  });
  const pageCount = Math.max(Math.ceil(filtered.length / state.pageSize), 1);
  const page = Math.min(state.page, pageCount);
  const start = (page - 1) * state.pageSize;
  const meta: PageMeta = {
    page,
    pageSize: state.pageSize,
    total: filtered.length,
    pageCount,
  };
  return { data: filtered.slice(start, start + state.pageSize), meta };
}

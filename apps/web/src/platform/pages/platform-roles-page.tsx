import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { KeyRound, Plus, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import type { PageMeta } from "../../api/types";
import { DataTable } from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import {
  FormError,
  TextareaField,
  TextField,
} from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { usePlatformSessionStore } from "../../stores/platform-session-store";
import { platformApi, platformApiErrorMessage } from "../client";
import type { PlatformRole } from "../types";

const roleSchema = z.object({
  name: z.string().min(2, "Enter a role name"),
  description: z.string().max(240),
});
type RoleForm = z.infer<typeof roleSchema>;

export function PlatformRolesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canManage = usePlatformSessionStore((state) =>
    (state.user?.permissions ?? []).includes("platform.role.manage"),
  );
  const [state, setState] = useTableState("name:asc");
  const [editing, setEditing] = useState<PlatformRole | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const roles = useQuery({
    queryKey: ["platform", "roles"],
    queryFn: () =>
      platformApi
        .get<PlatformRole[]>("/platform/roles")
        .then((response) => response.data),
  });
  const page = useMemo(
    () => getRolePage(roles.data ?? [], state),
    [roles.data, state],
  );
  const columns = useMemo<ColumnDef<PlatformRole>[]>(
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
            <span>{row.original.permissions.length}</span>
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
              onClick={() =>
                navigate(`/platform/roles/${row.original.id}/permissions`)
              }
            >
              <KeyRound size={15} />
              Permissions
            </Button>
            {canManage && (
              <Button
                size="sm"
                variant="quiet"
                onClick={() => {
                  setEditing(row.original);
                  setFormOpen(true);
                }}
              >
                Edit
              </Button>
            )}
          </div>
        ),
      },
    ],
    [canManage, navigate],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Independent permission catalog"
        title="Platform roles"
        description="Platform permissions govern organization metadata and platform operations only. Permission assignment lives in each role's dedicated ledger."
        actions={
          canManage && (
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus size={16} />
              Add role
            </Button>
          )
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
        <PlatformRoleDialog
          role={editing}
          onSaved={() => {
            setFormOpen(false);
            void queryClient.invalidateQueries({
              queryKey: ["platform", "roles"],
            });
          }}
        />
      </Dialog>
    </div>
  );
}

function PlatformRoleDialog({
  role,
  onSaved,
}: {
  role: PlatformRole | null;
  onSaved: () => void;
}) {
  const methods = useForm<RoleForm>({
    resolver: zodResolver(roleSchema),
    values: { name: role?.name ?? "", description: role?.description ?? "" },
  });
  const save = useMutation({
    mutationFn: (values: RoleForm) =>
      role
        ? platformApi.patch(`/platform/roles/${role.id}`, values)
        : platformApi.post("/platform/roles", values),
    onSuccess: onSaved,
    onError: (error) =>
      methods.setError("root", { message: platformApiErrorMessage(error) }),
  });
  return (
    <DialogContent
      title={role ? "Edit platform role" : "Create platform role"}
      description="Start empty, then grant only the organization or platform operations permissions this role needs."
    >
      <FormProvider {...methods}>
        <form
          className="space-y-4 p-5"
          onSubmit={methods.handleSubmit((values) => save.mutate(values))}
        >
          <TextField<RoleForm> name="name" label="Role name" />
          <TextareaField<RoleForm> name="description" label="Description" />
          <FormError message={methods.formState.errors.root?.message} />
          <div className="flex justify-end gap-2 border-t border-[#d7e1e8] pt-4">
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
  roles: PlatformRole[],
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
        ? left.permissions.length
        : sortKey === "description"
          ? left.description
          : left.name;
    const rightValue =
      sortKey === "permissionCount"
        ? right.permissions.length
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

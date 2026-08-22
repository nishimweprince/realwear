import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowLeft, Check, KeyRound, Save } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { PageMeta } from "../../api/types";
import { DataTable } from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import { PageHeader } from "../../components/layout/page-header";
import { ErrorState, LoadingState } from "../../components/state/state-panel";
import { Button } from "../../components/ui/button";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { Select } from "../../components/ui/select";
import { usePlatformSessionStore } from "../../stores/platform-session-store";
import { platformApi, platformApiErrorMessage } from "../client";
import type { PlatformPermission, PlatformRole } from "../types";

type AssignmentFilter = "all" | "granted" | "not-granted";

export function PlatformRolePermissionsPage() {
  const { id: roleId = "" } = useParams();
  const queryClient = useQueryClient();
  const canManage = usePlatformSessionStore((state) =>
    (state.user?.permissions ?? []).includes("platform.role.manage"),
  );
  const [state, setState] = useTableState("key:asc");
  const [assignmentFilter, setAssignmentFilter] =
    useState<AssignmentFilter>("all");
  const [resourceFilter, setResourceFilter] = useState("all");
  const [draft, setDraft] = useState<{ roleId: string; ids: string[] } | null>(
    null,
  );
  const roles = useQuery({
    queryKey: ["platform", "roles"],
    queryFn: () =>
      platformApi
        .get<PlatformRole[]>("/platform/roles")
        .then((response) => response.data),
  });
  const role = roles.data?.find((item) => item.id === roleId);
  const permissions = useQuery({
    queryKey: ["platform", "permissions"],
    enabled: canManage,
    queryFn: () =>
      platformApi
        .get<PlatformPermission[]>("/platform/permissions")
        .then((response) => response.data),
  });
  const baselineIds = useMemo(
    () => role?.permissions.map((permission) => permission.id) ?? [],
    [role],
  );
  const selectedIds = draft?.roleId === roleId ? draft.ids : baselineIds;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const baselineSet = useMemo(() => new Set(baselineIds), [baselineIds]);
  const changedCount = useMemo(() => {
    const ids = new Set([...baselineIds, ...selectedIds]);
    return [...ids].filter((id) => baselineSet.has(id) !== selectedSet.has(id))
      .length;
  }, [baselineIds, baselineSet, selectedIds, selectedSet]);
  const resources = useMemo(
    () =>
      [
        ...new Set(
          (permissions.data ?? []).map((permission) => permission.resource),
        ),
      ]
        .sort((left, right) => left.localeCompare(right))
        .map((resource) => ({
          value: resource,
          label: displayResource(resource),
        })),
    [permissions.data],
  );
  const page = useMemo(
    () =>
      getPermissionPage(
        permissions.data ?? [],
        state,
        selectedSet,
        assignmentFilter,
        resourceFilter,
      ),
    [assignmentFilter, permissions.data, resourceFilter, selectedSet, state],
  );
  const updateSelection = useCallback(
    (permissionId: string, granted: boolean) => {
      const next = new Set(selectedIds);
      if (granted) next.add(permissionId);
      else next.delete(permissionId);
      setDraft({ roleId, ids: [...next] });
    },
    [roleId, selectedIds],
  );
  const updatePageSelection = (granted: boolean) => {
    const next = new Set(selectedIds);
    for (const permission of page.data) {
      if (granted) next.add(permission.id);
      else next.delete(permission.id);
    }
    setDraft({ roleId, ids: [...next] });
  };
  const save = useMutation({
    mutationFn: () =>
      platformApi.put(`/platform/roles/${roleId}/permissions`, {
        permissionIds: selectedIds,
      }),
    onSuccess: async () => {
      setDraft(null);
      await queryClient.invalidateQueries({ queryKey: ["platform", "roles"] });
    },
  });
  const columns = useMemo<ColumnDef<PlatformPermission>[]>(
    () => [
      {
        id: "granted",
        header: "Granted",
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => {
          const granted = selectedSet.has(row.original.id);
          return (
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-[#3f7ca6]"
                checked={granted}
                disabled={!canManage}
                aria-label={`Grant ${row.original.key}`}
                onChange={(event) =>
                  updateSelection(row.original.id, event.target.checked)
                }
              />
              <span className="sr-only">
                {granted ? "Granted" : "Not granted"}
              </span>
            </label>
          );
        },
      },
      {
        accessorKey: "key",
        header: "Permission",
        cell: ({ row }) => (
          <div className="min-w-52">
            <div className="flex items-center gap-2 font-mono text-[12px] font-medium text-[#173b57]">
              <KeyRound size={14} className="shrink-0 text-[#667987]" />
              {row.original.key}
            </div>
            <p className="mt-1 max-w-xl text-[12px] leading-5 text-[#667987]">
              {row.original.description}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "resource",
        header: "Resource",
        cell: ({ getValue }) => (
          <span className="whitespace-nowrap text-[12px] text-[#435d70]">
            {displayResource(getValue<string>())}
          </span>
        ),
      },
      {
        accessorKey: "action",
        header: "Action",
        cell: ({ getValue }) => (
          <span className="whitespace-nowrap text-[12px] capitalize text-[#435d70]">
            {String(getValue()).replaceAll("_", " ")}
          </span>
        ),
      },
    ],
    [canManage, selectedSet, updateSelection],
  );

  if (roles.isPending || (canManage && permissions.isPending)) {
    return (
      <section className="panel">
        <LoadingState label="Loading role permissions" />
      </section>
    );
  }
  if (roles.isError || !role || (canManage && permissions.isError)) {
    return (
      <section className="panel">
        <ErrorState
          title="Role permissions did not load"
          description="The role may no longer exist, or the permission catalog is unavailable."
          onRetry={() => {
            void roles.refetch();
            void permissions.refetch();
          }}
        />
      </section>
    );
  }

  const totalPermissions = permissions.data?.length ?? 0;
  const coverage = totalPermissions
    ? Math.round((selectedIds.length / totalPermissions) * 100)
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Permission ledger"
        title={role.name}
        description={
          role.description ||
          "Choose the platform operations actions granted by this role."
        }
        actions={
          <Button asChild variant="secondary">
            <Link to="/platform/roles">
              <ArrowLeft size={16} />
              Back to roles
            </Link>
          </Button>
        }
      />

      {canManage ? (
        <>
          <section className="panel overflow-hidden">
            <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="equipment-label text-[#667987]">
                  Permission coverage
                </p>
                <p className="mt-2 text-[13px] text-[#435d70]">
                  <span className="font-medium text-[#173b57]">
                    {selectedIds.length}
                  </span>{" "}
                  of {totalPermissions} permissions granted
                  {changedCount > 0 && (
                    <span className="ml-2 text-[#a8742a]">
                      · {changedCount} unsaved{" "}
                      {changedCount === 1 ? "change" : "changes"}
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {changedCount > 0 && (
                  <Button variant="secondary" onClick={() => setDraft(null)}>
                    Discard changes
                  </Button>
                )}
                <ConfirmationDialog
                  trigger={
                    <Button disabled={changedCount === 0 || save.isPending}>
                      <Save size={16} />
                      {save.isPending ? "Saving…" : "Save permissions"}
                    </Button>
                  }
                  title={`Save permissions for ${role.name}?`}
                  description="Everyone currently assigned this role is signed out immediately and must sign back in under the new permission set."
                  actionLabel="Save and sign them out"
                  onConfirm={() => save.mutate()}
                />
              </div>
            </div>
            <div
              className="h-1 bg-[#e1e8ed]"
              role="progressbar"
              aria-label="Permission coverage"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={coverage}
            >
              <div
                className="h-full bg-[#3f7ca6] transition-[width] motion-reduce:transition-none"
                style={{ width: `${coverage}%` }}
              />
            </div>
            {save.isError && (
              <p
                role="alert"
                className="border-t border-[#dababa] bg-[#fbf1f1] px-4 py-3 text-[13px] text-[#874343]"
              >
                {platformApiErrorMessage(save.error)}
              </p>
            )}
          </section>

          <DataTable
            data={page.data}
            columns={columns}
            meta={page.meta}
            state={state}
            onStateChange={setState}
            searchPlaceholder="Search permission keys or descriptions"
            emptyTitle="No matching permissions"
            emptyDescription="Change the search, resource, or assignment filter."
            toolbar={
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={assignmentFilter}
                  ariaLabel="Filter permissions by assignment"
                  className="w-36"
                  onValueChange={(value) => {
                    setAssignmentFilter(value as AssignmentFilter);
                    setState((current) => ({ ...current, page: 1 }));
                  }}
                  options={[
                    { value: "all", label: "All assignments" },
                    { value: "granted", label: "Granted" },
                    { value: "not-granted", label: "Not granted" },
                  ]}
                />
                <Select
                  value={resourceFilter}
                  ariaLabel="Filter permissions by resource"
                  className="w-40"
                  onValueChange={(value) => {
                    setResourceFilter(value);
                    setState((current) => ({ ...current, page: 1 }));
                  }}
                  options={[
                    { value: "all", label: "All resources" },
                    ...resources,
                  ]}
                />
                {page.data.length > 0 && (
                  <>
                    <Button
                      size="sm"
                      variant="quiet"
                      onClick={() => updatePageSelection(true)}
                    >
                      <Check size={15} />
                      Grant page
                    </Button>
                    <Button
                      size="sm"
                      variant="quiet"
                      onClick={() => updatePageSelection(false)}
                    >
                      Clear page
                    </Button>
                  </>
                )}
              </div>
            }
          />
        </>
      ) : (
        <section className="panel overflow-hidden">
          <div className="panel-label">Granted permissions</div>
          {role.permissions.length === 0 ? (
            <p className="p-5 text-[13px] text-[#667987]">
              This role grants no permissions yet.
            </p>
          ) : (
            <ul className="divide-y divide-[#e7edf1]">
              {role.permissions.map((permission) => (
                <li
                  key={permission.id}
                  className="flex items-center gap-2 p-4 font-mono text-[12px] text-[#173b57]"
                >
                  <KeyRound size={14} className="shrink-0 text-[#667987]" />
                  {permission.key}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function getPermissionPage(
  permissions: PlatformPermission[],
  state: { page: number; pageSize: number; search: string; sort: string },
  selected: Set<string>,
  assignmentFilter: AssignmentFilter,
  resourceFilter: string,
) {
  const search = state.search.trim().toLocaleLowerCase();
  const filtered = permissions.filter((permission) => {
    const matchesSearch =
      !search ||
      `${permission.key} ${permission.description} ${permission.resource} ${permission.action}`
        .toLocaleLowerCase()
        .includes(search);
    const matchesResource =
      resourceFilter === "all" || permission.resource === resourceFilter;
    const isGranted = selected.has(permission.id);
    const matchesAssignment =
      assignmentFilter === "all" ||
      (assignmentFilter === "granted" ? isGranted : !isGranted);
    return matchesSearch && matchesResource && matchesAssignment;
  });
  const [sortKey, direction] = state.sort.split(":");
  const multiplier = direction === "desc" ? -1 : 1;
  filtered.sort((left, right) => {
    const key = ["description", "resource", "action"].includes(sortKey)
      ? (sortKey as "description" | "resource" | "action")
      : "key";
    return (
      left[key].localeCompare(right[key], undefined, {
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

function displayResource(resource: string) {
  return resource
    .replace(/([A-Z])/g, " $1")
    .replaceAll("_", " ")
    .replace(/^./, (first) => first.toUpperCase());
}

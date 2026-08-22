import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowLeft, Check, KeyRound, Save } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, apiErrorMessage } from "../../api/client";
import type { PageMeta, Permission, Role } from "../../api/types";
import { DataTable } from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import { PageHeader } from "../../components/layout/page-header";
import { ErrorState, LoadingState } from "../../components/state/state-panel";
import { Button } from "../../components/ui/button";
import { Select } from "../../components/ui/select";
import { useSessionStore } from "../../stores/session-store";

type AssignmentFilter = "all" | "granted" | "not-granted";

export function RolePermissionsPage() {
  const { roleId = "" } = useParams();
  const queryClient = useQueryClient();
  const canUpdate = useSessionStore(
    (store) => store.user?.permissions.includes("role.update") ?? false,
  );
  const [state, setState] = useTableState("key:asc");
  const [assignmentFilter, setAssignmentFilter] =
    useState<AssignmentFilter>("all");
  const [resourceFilter, setResourceFilter] = useState("all");
  const [draft, setDraft] = useState<{ roleId: string; ids: string[] } | null>(
    null,
  );
  const role = useQuery({
    queryKey: ["role", roleId],
    enabled: Boolean(roleId),
    queryFn: async () => (await api.get<Role>(`/roles/${roleId}`)).data,
  });
  const permissions = useQuery({
    queryKey: ["permissions"],
    queryFn: async () => (await api.get<Permission[]>("/permissions")).data,
  });
  const baselineIds = useMemo(
    () => role.data?.permissions.map((permission) => permission.id) ?? [],
    [role.data],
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
      api.put(`/roles/${roleId}/permissions`, {
        permissionIds: selectedIds,
      }),
    onSuccess: async () => {
      setDraft(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["role", roleId] }),
        queryClient.invalidateQueries({ queryKey: ["roles"] }),
      ]);
    },
  });
  const columns = useMemo<ColumnDef<Permission>[]>(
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
                disabled={!canUpdate}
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
    [canUpdate, selectedSet, updateSelection],
  );

  if (role.isPending || permissions.isPending) {
    return (
      <section className="panel">
        <LoadingState label="Loading role permissions" />
      </section>
    );
  }
  if (role.isError || permissions.isError || !role.data) {
    return (
      <section className="panel">
        <ErrorState
          title="Role permissions did not load"
          description="The role may no longer exist, or the permission catalog is unavailable."
          onRetry={() => {
            void role.refetch();
            void permissions.refetch();
          }}
        />
      </section>
    );
  }

  const totalPermissions = permissions.data.length;
  const coverage = totalPermissions
    ? Math.round((selectedIds.length / totalPermissions) * 100)
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Permission ledger"
        title={role.data.name}
        description={
          role.data.description ||
          "Choose the workspace actions granted by this role."
        }
        actions={
          <Button asChild variant="secondary">
            <Link to="/roles">
              <ArrowLeft size={16} />
              Back to roles
            </Link>
          </Button>
        }
      />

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
                <span className="ml-2 text-[#9a6738]">
                  · {changedCount} unsaved{" "}
                  {changedCount === 1 ? "change" : "changes"}
                </span>
              )}
            </p>
          </div>
          {canUpdate && (
            <div className="flex items-center gap-2">
              {changedCount > 0 && (
                <Button variant="secondary" onClick={() => setDraft(null)}>
                  Discard changes
                </Button>
              )}
              <Button
                disabled={changedCount === 0 || save.isPending}
                onClick={() => save.mutate()}
              >
                <Save size={16} />
                {save.isPending ? "Saving…" : "Save permissions"}
              </Button>
            </div>
          )}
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
            className="border-t border-[#e5c5bf] bg-[#fbf0ee] px-4 py-3 text-[13px] text-[#8e433b]"
          >
            {apiErrorMessage(save.error)}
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
              options={[{ value: "all", label: "All resources" }, ...resources]}
            />
            {canUpdate && page.data.length > 0 && (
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
    </div>
  );
}

function getPermissionPage(
  permissions: Permission[],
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

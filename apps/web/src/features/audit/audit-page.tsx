import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { api } from "../../api/client";
import type { AuditLog, PageResponse } from "../../api/types";
import {
  DataTable,
  type DataTableState,
} from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import { PageHeader } from "../../components/layout/page-header";
import { formatDate } from "../../lib/utils";

export function AuditPage() {
  const [state, setState] = useTableState("createdAt:desc");
  const [filters, setFilters] = useState({
    action: "",
    targetType: "",
    actorUserId: "",
    from: "",
    to: "",
  });
  const audit = useQuery({
    queryKey: ["audit", state, filters],
    queryFn: async () =>
      (
        await api.get<PageResponse<AuditLog>>("/audit", {
          params: {
            page: state.page,
            pageSize: state.pageSize,
            sort: state.sort,
            search: state.search || undefined,
            ...Object.fromEntries(
              Object.entries(filters).filter(([, value]) => Boolean(value)),
            ),
          },
        })
      ).data,
    placeholderData: (previous) => previous,
  });
  const columns = useMemo<ColumnDef<AuditLog>[]>(
    () => [
      {
        accessorKey: "createdAt",
        header: "Timestamp",
        cell: ({ getValue }) => (
          <span className="mono whitespace-nowrap text-xs text-[#44526b]">
            {formatDate(getValue<string>())}
          </span>
        ),
      },
      {
        accessorKey: "action",
        header: "Action",
        cell: ({ getValue }) => (
          <span className="font-semibold">
            {String(getValue()).replaceAll(".", " ")}
          </span>
        ),
      },
      {
        accessorKey: "targetType",
        header: "Target",
        cell: ({ row }) => (
          <div>
            <div className="capitalize">{row.original.targetType}</div>
            <div className="mono mt-0.5 max-w-40 truncate text-[10px] text-[#66748c]">
              {row.original.targetId ?? "—"}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "actorUserId",
        header: "Actor",
        cell: ({ getValue }) => (
          <span className="mono text-xs text-[#66748c]">
            {getValue<string | null>()?.slice(0, 12) ?? "System"}
          </span>
        ),
      },
      {
        accessorKey: "ip",
        header: "IP",
        cell: ({ getValue }) => (
          <span className="mono text-xs text-[#66748c]">
            {getValue<string | null>() ?? "—"}
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Append-only record"
        title="Audit log"
        description="Trace authentication, changes, sensitive reads, and Cloudinary asset access without editing historical records."
      />
      <section className="panel p-4">
        <div className="equipment-label text-[#66748c]">Audit filters</div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <FilterInput
            label="Action"
            value={filters.action}
            placeholder="auth.login"
            onChange={(action) =>
              setFilters((current) => ({ ...current, action }))
            }
          />
          <FilterInput
            label="Target type"
            value={filters.targetType}
            placeholder="contact"
            onChange={(targetType) =>
              setFilters((current) => ({ ...current, targetType }))
            }
          />
          <FilterInput
            label="Actor ID"
            value={filters.actorUserId}
            placeholder="UUID"
            onChange={(actorUserId) =>
              setFilters((current) => ({ ...current, actorUserId }))
            }
          />
          <FilterInput
            label="From"
            type="date"
            value={filters.from}
            onChange={(from) => setFilters((current) => ({ ...current, from }))}
          />
          <FilterInput
            label="To"
            type="date"
            value={filters.to}
            onChange={(to) => setFilters((current) => ({ ...current, to }))}
          />
        </div>
      </section>
      <DataTable
        data={audit.data?.data ?? []}
        columns={columns}
        meta={audit.data?.meta}
        state={state}
        onStateChange={(next: DataTableState) => setState(next)}
        loading={audit.isPending}
        error={audit.isError}
        onRetry={() => void audit.refetch()}
        searchPlaceholder="Search actions and targets"
        emptyTitle="No audit records match"
        emptyDescription="Change the filters or perform an administrative action."
      />
    </div>
  );
}

function FilterInput({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <label className="text-xs font-semibold text-[#44526b]">
      {label}
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="mt-1.5 h-9 w-full rounded-md border border-[#b9c5d1] bg-white px-3 text-sm font-normal text-[#14213d]"
      />
    </label>
  );
}

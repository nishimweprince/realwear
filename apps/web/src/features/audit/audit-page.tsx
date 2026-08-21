import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Eye } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import type { AuditLog, PageResponse } from "../../api/types";
import {
  DataTable,
  type DataTableState,
} from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import { PageHeader } from "../../components/layout/page-header";
import { Button } from "../../components/ui/button";
import { DatePicker } from "../../components/ui/date-picker";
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
          <span className="whitespace-nowrap text-xs text-[#435d70]">
            {formatDate(getValue<string>())}
          </span>
        ),
      },
      {
        accessorKey: "action",
        header: "Action",
        cell: ({ getValue }) => (
          <span className="font-medium">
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
            <div className="mt-0.5 max-w-40 truncate text-[11px] text-[#667987]">
              {row.original.targetId ?? "—"}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "actorUserId",
        header: "Actor",
        cell: ({ getValue }) => (
          <span className="text-xs text-[#667987]">
            {getValue<string | null>()?.slice(0, 12) ?? "System"}
          </span>
        ),
      },
      {
        accessorKey: "ip",
        header: "IP",
        cell: ({ getValue }) => (
          <span className="text-xs text-[#667987]">
            {getValue<string | null>() ?? "—"}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => (
          <Button
            asChild
            size="icon"
            variant="quiet"
            aria-label="View audit record detail"
          >
            <Link to={"/audit/" + row.original.id}>
              <Eye size={16} />
            </Link>
          </Button>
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
        <div className="equipment-label text-[#667987]">Audit filters</div>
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
          <DateFilter
            label="From"
            value={filters.from}
            max={filters.to}
            onChange={(from) => setFilters((current) => ({ ...current, from }))}
          />
          <DateFilter
            label="To"
            value={filters.to}
            min={filters.from}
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
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="text-[13px] font-normal text-[#435d70]">
      {label}
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="mt-1.5 h-9 w-full rounded-md border border-[#b8c8d3] bg-white px-3 text-[13px] font-normal text-[#173b57] placeholder:text-[#7d8e9a] focus:border-[#3f7ca6] focus:outline-none"
      />
    </label>
  );
}

function DateFilter({
  label,
  value,
  onChange,
  min,
  max,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
}) {
  return (
    <div>
      <div className="mb-1.5 text-[13px] font-normal text-[#435d70]">
        {label}
      </div>
      <DatePicker
        value={value}
        onValueChange={onChange}
        min={min}
        max={max}
        ariaLabel={label + " date filter"}
      />
    </div>
  );
}

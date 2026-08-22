import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { DataTable } from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import { PageHeader } from "../../components/layout/page-header";
import { Button } from "../../components/ui/button";
import { platformApi } from "../client";
import type { Page, PlatformAuditRecord } from "../types";
import { formatPlatformDate } from "../platform-formatters";

export function PlatformAuditPage() {
  const [table, setTable] = useTableState();
  const query = useQuery({
    queryKey: ["platform", "audit", table],
    queryFn: () =>
      platformApi
        .get<Page<PlatformAuditRecord>>("/platform/audit", { params: table })
        .then((response) => response.data),
  });
  const columns = useMemo<ColumnDef<PlatformAuditRecord>[]>(
    () => [
      {
        accessorKey: "createdAt",
        header: "Recorded",
        cell: ({ getValue }) => formatPlatformDate(getValue<string>()),
      },
      {
        accessorKey: "action",
        header: "Event",
        cell: ({ getValue }) => (
          <code className="text-[12px] text-[#5f4430]">
            {getValue<string>()}
          </code>
        ),
      },
      {
        accessorKey: "targetType",
        header: "Target",
        cell: ({ row }) => (
          <div>
            <p>{row.original.targetType}</p>
            <p className="mt-0.5 max-w-52 truncate text-[10px] text-[#73675d]">
              {row.original.targetId ?? "system"}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "platformUserId",
        header: "Actor",
        cell: ({ getValue }) => (
          <span className="block max-w-48 truncate text-[11px] text-[#73675d]">
            {getValue<string | null>() ?? "system"}
          </span>
        ),
      },
      {
        id: "open",
        header: "",
        enableHiding: false,
        cell: ({ row }) => (
          <Button asChild variant="quiet" size="icon">
            <Link
              to={`/platform/audit/${row.original.id}`}
              aria-label="Open audit event"
            >
              <ChevronRight size={17} />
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
        eyebrow="Append-only PostgreSQL stream"
        title="Platform audit"
        description="Authentication, session security, platform role and user changes, organization lifecycle, purge work, and permission denials. No update or delete actions are available."
      />
      <DataTable
        data={query.data?.data ?? []}
        meta={query.data?.meta}
        columns={columns}
        state={table}
        onStateChange={setTable}
        loading={query.isLoading}
        error={query.isError}
        onRetry={() => void query.refetch()}
        searchPlaceholder="Search event or target"
        emptyTitle="No platform audit events"
        emptyDescription="Security and lifecycle events will appear here as platform operations occur."
      />
    </div>
  );
}

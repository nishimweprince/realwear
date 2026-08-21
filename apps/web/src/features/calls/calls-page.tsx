import type { ColumnDef } from "@tanstack/react-table";
import { Eye, Video } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { usePageQuery } from "../../api/queries";
import type { Call } from "../../api/types";
import { DataTable } from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import { PageHeader } from "../../components/layout/page-header";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Select } from "../../components/ui/select";
import { formatDate, formatDuration } from "../../lib/utils";

export function CallsPage() {
  const [state, setState] = useTableState("createdAt:desc");
  const [status, setStatus] = useState("");
  const calls = usePageQuery<Call>(
    "calls",
    "/calls",
    state,
    status ? { status } : undefined,
  );
  const columns = useMemo<ColumnDef<Call>[]>(
    () => [
      {
        accessorKey: "createdAt",
        header: "Consultation",
        cell: ({ row }) => (
          <div className="flex items-start gap-3">
            <div className="grid size-9 shrink-0 place-items-center rounded-md border border-[#c7d5de] bg-[#f6f9fb] text-[#435d70]">
              <Video size={16} />
            </div>
            <div>
              <div className="font-medium capitalize">
                {row.original.mode} consultation
              </div>
              <div className="mono mt-0.5 text-[11px] text-[#667987]">
                {row.original.id.slice(0, 8).toUpperCase()}
              </div>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ getValue }) => <Badge>{String(getValue())}</Badge>,
      },
      {
        accessorKey: "startedAt",
        header: "Started",
        cell: ({ getValue }) => (
          <span className="mono text-xs text-[#667987]">
            {formatDate(getValue<string | null>())}
          </span>
        ),
      },
      {
        id: "duration",
        header: "Duration",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="mono text-xs">
            {formatDuration(row.original.startedAt, row.original.endedAt)}
          </span>
        ),
      },
      {
        id: "participants",
        header: "People",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="mono text-xs">
            {row.original.participantCount ?? 0}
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
            aria-label="View call detail"
          >
            <Link to={"/calls/" + row.original.id}>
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
        eyebrow="Business record"
        title="Call history"
        description="Review consultation status, participants, and future Cloudinary-backed asset records. Calls remain read-only in Phase 1."
      />
      <DataTable
        data={calls.data?.data ?? []}
        columns={columns}
        meta={calls.data?.meta}
        state={state}
        onStateChange={setState}
        loading={calls.isPending}
        error={calls.isError}
        onRetry={() => void calls.refetch()}
        searchPlaceholder="Search calls"
        emptyTitle="No call history"
        emptyDescription="Call records will appear here after communication workflows are enabled."
        toolbar={
          <div className="flex items-center gap-2 text-[13px] text-[#667987]">
            <span>Status</span>
            <Select
              value={status || "all"}
              onValueChange={(value) => setStatus(value === "all" ? "" : value)}
              ariaLabel="Filter calls by status"
              options={[
                { value: "all", label: "All" },
                { value: "ended", label: "Ended" },
                { value: "failed", label: "Failed" },
                { value: "active", label: "Active" },
              ]}
              className="h-8 w-32"
            />
          </div>
        }
      />
    </div>
  );
}

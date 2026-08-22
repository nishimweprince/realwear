import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Building2, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useMemo } from "react";
import { DataTable } from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import { PageHeader } from "../../components/layout/page-header";
import { Button } from "../../components/ui/button";
import { platformApi } from "../client";
import type { Page, PlatformTenant } from "../types";
import { formatPlatformDate } from "../platform-formatters";
import { TenantStatus } from "../platform-ui";

export function PlatformTenantsPage() {
  const [table, setTable] = useTableState();
  const query = useQuery({
    queryKey: ["platform", "tenants", table],
    queryFn: () =>
      platformApi
        .get<Page<PlatformTenant>>("/platform/tenants", { params: table })
        .then((response) => response.data),
  });
  const columns = useMemo<ColumnDef<PlatformTenant>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Organization",
        cell: ({ row }) => (
          <div>
            <Link
              className="font-medium text-[#3f7ca6] hover:underline"
              to={`/platform/organizations/${row.original.id}`}
            >
              {row.original.name}
            </Link>
            <div className="mt-0.5 text-[11px] text-[#667987]">
              {row.original.slug}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Lifecycle",
        cell: ({ row }) => <TenantStatus tenant={row.original} />,
      },
      {
        id: "people",
        header: "People",
        cell: ({ row }) => (
          <span>
            {row.original.userCount}
            <span className="ml-1 text-[11px] text-[#667987]">
              ({row.original.invitedUserCount} invited)
            </span>
          </span>
        ),
      },
      {
        accessorKey: "createdAt",
        header: "Provisioned",
        cell: ({ getValue }) => formatPlatformDate(getValue<string>()),
      },
      {
        id: "open",
        header: "",
        enableHiding: false,
        cell: ({ row }) => (
          <Button asChild variant="quiet" size="icon">
            <Link
              to={`/platform/organizations/${row.original.id}`}
              aria-label={`Open ${row.original.name}`}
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
        eyebrow="Organization registry"
        title="Organizations"
        description="Provision and govern organization metadata and lifecycle without entering tenant workspaces."
        actions={
          <Button asChild>
            <Link to="/platform/organizations/new">
              <Building2 size={16} />
              Provision organization
            </Link>
          </Button>
        }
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
        searchPlaceholder="Search name or slug"
        emptyTitle="No organizations provisioned"
        emptyDescription="Create the first organization and invite its initial administrator."
      />
    </div>
  );
}

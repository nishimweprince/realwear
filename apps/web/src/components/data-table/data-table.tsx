import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Search,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import type { PageMeta } from "../../api/types";
import { EmptyState, ErrorState, LoadingState } from "../state/state-panel";
import { Button } from "../ui/button";

export interface DataTableState {
  page: number;
  pageSize: number;
  search: string;
  sort: string;
}

export function DataTable<T>({
  data,
  columns,
  meta,
  state,
  onStateChange,
  loading,
  error,
  onRetry,
  searchPlaceholder = "Search records",
  emptyTitle = "No records yet",
  emptyDescription = "Add the first record to get this area ready.",
  toolbar,
}: {
  data: T[];
  columns: ColumnDef<T>[];
  meta?: PageMeta;
  state: DataTableState;
  onStateChange: (state: DataTableState) => void;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  searchPlaceholder?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  toolbar?: ReactNode;
}) {
  const [visibility, setVisibility] = useState<VisibilityState>({});
  const sorting = useMemo<SortingState>(() => {
    const [id, direction] = state.sort.split(":");
    return id ? [{ id, desc: direction === "desc" }] : [];
  }, [state.sort]);
  // TanStack Table intentionally exposes callable stateful APIs; this project
  // does not enable the React compiler, so its compatibility warning is moot.
  // oxlint-disable-next-line react/incompatible-library
  const table = useReactTable({
    data,
    columns,
    state: { sorting, columnVisibility: visibility },
    manualSorting: true,
    manualPagination: true,
    onColumnVisibilityChange: setVisibility,
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(sorting) : updater;
      const first = next[0];
      onStateChange({
        ...state,
        page: 1,
        sort: first ? first.id + ":" + (first.desc ? "desc" : "asc") : "",
      });
    },
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-[#d9e0e8] p-3 sm:flex-row sm:items-center">
        <label className="relative min-w-0 flex-1 sm:max-w-sm">
          <span className="sr-only">{searchPlaceholder}</span>
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#66748c]"
          />
          <input
            type="search"
            value={state.search}
            onChange={(event) =>
              onStateChange({ ...state, search: event.target.value, page: 1 })
            }
            placeholder={searchPlaceholder}
            className="h-9 w-full rounded-md border border-[#b9c5d1] bg-white pl-9 pr-3 text-sm placeholder:text-[#8490a3]"
          />
        </label>
        <div className="flex items-center gap-2 sm:ml-auto">
          {toolbar}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <Button variant="secondary" size="sm">
                <Columns3 size={15} />
                Columns
                <ChevronDown size={14} />
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                className="z-50 min-w-48 rounded-md border border-[#c9d4df] bg-white p-1 shadow-lg"
              >
                {table
                  .getAllLeafColumns()
                  .filter((column) => column.getCanHide())
                  .map((column) => (
                    <DropdownMenu.CheckboxItem
                      key={column.id}
                      checked={column.getIsVisible()}
                      onCheckedChange={(value) =>
                        column.toggleVisibility(Boolean(value))
                      }
                      className="cursor-pointer rounded px-3 py-2 text-sm capitalize outline-none hover:bg-[#eaf0f5]"
                    >
                      {column.id.replace(/([A-Z])/g, " $1")}
                    </DropdownMenu.CheckboxItem>
                  ))}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState onRetry={onRetry} />
      ) : data.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-[#f4f7fa] text-[#44526b]">
              {table.getHeaderGroups().map((group) => (
                <tr key={group.id}>
                  {group.headers.map((header) => (
                    <th
                      key={header.id}
                      scope="col"
                      className="equipment-label whitespace-nowrap border-b border-[#d9e0e8] px-4 py-3"
                    >
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <button
                          className="flex items-center gap-1 text-left hover:text-[#14213d]"
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                          <span aria-hidden>
                            {header.column.getIsSorted() === "asc"
                              ? "↑"
                              : header.column.getIsSorted() === "desc"
                                ? "↓"
                                : "↕"}
                          </span>
                        </button>
                      ) : (
                        flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )
                      )}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-[#e2e8ee]">
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="bg-white hover:bg-[#f8fafc]">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3 align-middle">
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <footer className="flex flex-col gap-3 border-t border-[#d9e0e8] bg-[#f8fafc] px-4 py-3 text-sm text-[#66748c] sm:flex-row sm:items-center sm:justify-between">
        <span>
          {meta?.total ?? 0} {(meta?.total ?? 0) === 1 ? "record" : "records"}
        </span>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2">
            <span>Rows</span>
            <select
              value={state.pageSize}
              onChange={(event) =>
                onStateChange({
                  ...state,
                  page: 1,
                  pageSize: Number(event.target.value),
                })
              }
              className="h-8 rounded border border-[#b9c5d1] bg-white px-2"
            >
              {[10, 20, 50].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <span className="mono text-xs">
            {meta?.page ?? 1} / {Math.max(meta?.pageCount ?? 1, 1)}
          </span>
          <Button
            size="icon"
            variant="secondary"
            aria-label="Previous page"
            disabled={(meta?.page ?? 1) <= 1}
            onClick={() => onStateChange({ ...state, page: state.page - 1 })}
          >
            <ChevronLeft size={16} />
          </Button>
          <Button
            size="icon"
            variant="secondary"
            aria-label="Next page"
            disabled={(meta?.page ?? 1) >= (meta?.pageCount ?? 1)}
            onClick={() => onStateChange({ ...state, page: state.page + 1 })}
          >
            <ChevronRight size={16} />
          </Button>
        </div>
      </footer>
    </section>
  );
}

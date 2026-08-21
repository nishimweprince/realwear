import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ColumnDef } from "@tanstack/react-table";
import { describe, expect, it, vi } from "vitest";
import { DataTable, type DataTableState } from "./data-table";

interface Row {
  name: string;
}

const columns: ColumnDef<Row>[] = [{ accessorKey: "name", header: "Name" }];
const state: DataTableState = {
  page: 1,
  pageSize: 20,
  search: "",
  sort: "name:asc",
};

describe("DataTable", () => {
  it("renders its purpose-built empty state", () => {
    render(
      <DataTable
        data={[]}
        columns={columns}
        state={state}
        onStateChange={vi.fn()}
        emptyTitle="No contacts"
        emptyDescription="Add the first field contact."
      />,
    );
    expect(screen.getByText("No contacts")).toBeInTheDocument();
    expect(screen.getByText("0 records")).toBeInTheDocument();
  });

  it("renders rows and emits server-side search state", async () => {
    const onStateChange = vi.fn();
    const user = userEvent.setup();
    render(
      <DataTable
        data={[{ name: "Taylor Field" }]}
        columns={columns}
        meta={{ page: 1, pageSize: 20, total: 1, pageCount: 1 }}
        state={state}
        onStateChange={onStateChange}
        searchPlaceholder="Search contacts"
      />,
    );
    expect(screen.getByText("Taylor Field")).toBeInTheDocument();
    expect(screen.getByText("1 record")).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("Search contacts"), "T");
    expect(onStateChange).toHaveBeenLastCalledWith({
      ...state,
      page: 1,
      search: "T",
    });
  });
});

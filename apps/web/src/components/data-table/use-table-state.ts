import { useState } from "react";
import type { DataTableState } from "./data-table";

export function useTableState(defaultSort = "createdAt:desc") {
  return useState<DataTableState>({
    page: 1,
    pageSize: 20,
    search: "",
    sort: defaultSort,
  });
}

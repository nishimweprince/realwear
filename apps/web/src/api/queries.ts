import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { api } from "./client";
import type { PageResponse } from "./types";
import type { DataTableState } from "../components/data-table/data-table";

export function usePageQuery<T>(
  key: string,
  path: string,
  state: DataTableState,
  filters?: Record<string, string>,
  pollWhen?: (data: PageResponse<T>) => boolean,
  options?: { staleTime?: number; refetchOnWindowFocus?: boolean },
) {
  return useQuery({
    queryKey: [key, state, filters],
    queryFn: async () => {
      const { data } = await api.get<PageResponse<T>>(path, {
        params: {
          page: state.page,
          pageSize: state.pageSize,
          search: state.search || undefined,
          sort: state.sort || undefined,
          filter:
            filters && Object.keys(filters).length
              ? JSON.stringify(filters)
              : undefined,
        },
      });
      return data;
    },
    placeholderData: (previous) => previous,
    refetchInterval: (query) =>
      query.state.data && pollWhen?.(query.state.data) ? 3_000 : false,
    staleTime: options?.staleTime,
    refetchOnWindowFocus: options?.refetchOnWindowFocus,
  });
}

export function useApiMutation<TInput, TOutput = unknown>(
  method: "post" | "patch" | "put" | "delete",
  path: string | ((input: TInput) => string),
  invalidates: QueryKey[],
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: TInput) => {
      const target = typeof path === "function" ? path(input) : path;
      const { data } = await api.request<TOutput>({
        method,
        url: target,
        data: method === "delete" ? undefined : input,
      });
      return data;
    },
    onSuccess: async () => {
      await Promise.all(
        invalidates.map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      );
    },
  });
}

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RegisterDevicePage } from "./register-device-page";

const { get, post } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}));

vi.mock("../../api/client", () => ({
  api: { get, post },
  apiErrorMessage: () => "Request failed",
}));

vi.mock("../auth/auth-context", () => ({
  useAuth: () => ({ user: { permissions: ["device.provision"] } }),
}));

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  get.mockResolvedValue({
    data: {
      data: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          displayName: "Jordan Lee",
        },
      ],
      meta: { page: 1, pageSize: 100, total: 1, pageCount: 1 },
    },
  });
});

describe("RegisterDevicePage identity wording", () => {
  it("presents a person assignment without collapsing device identity", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <RegisterDevicePage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("combobox", { name: /assigned person/i }),
    ).toBeVisible();
    expect(
      screen.getByText(
        "Assignment groups routing and history. The device keeps its own credentials, presence, and consultation identity.",
      ),
    ).toBeVisible();
    expect(screen.queryByText("Assigned contact")).toBeNull();
  });
});

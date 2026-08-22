import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import type {
  Permission,
  Role,
  RoleSummary,
  SessionUser,
} from "../../api/types";
import { useSessionStore } from "../../stores/session-store";
import { RolePermissionsPage } from "./role-permissions-page";
import { RolesPage } from "./roles-page";

const role: Role = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Field operator",
  description: "Runs consultations and manages devices",
  isSystem: false,
  permissions: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      key: "device.read",
      resource: "device",
      action: "read",
      description: "View devices",
    },
  ],
};

const roleSummary: RoleSummary = {
  id: role.id,
  name: role.name,
  description: role.description,
  isSystem: role.isSystem,
  permissionCount: role.permissions.length,
};

const permissions: Permission[] = [
  role.permissions[0],
  {
    id: "33333333-3333-4333-8333-333333333333",
    key: "call.create",
    resource: "call",
    action: "create",
    description: "Start consultations",
  },
];

const sessionUser: SessionUser = {
  id: "44444444-4444-4444-8444-444444444444",
  organizationId: "55555555-5555-4555-8555-555555555555",
  email: "admin@example.test",
  firstName: "Admin",
  lastName: "User",
  organizationName: "Test workspace",
  organizationSlug: "test-workspace",
  roles: ["OrgAdmin"],
  permissions: ["role.read", "role.create", "role.update", "role.delete"],
};

describe("tenant role management", () => {
  beforeEach(() => {
    useSessionStore.getState().setSession("access", sessionUser);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    act(() => useSessionStore.getState().clearSession());
  });

  it("renders roles in the standard table and offers permission management", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: [roleSummary] });

    renderRoute(<RolesPage />, "/roles", "/roles");

    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByText("Field operator")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Permissions" }),
    ).toBeInTheDocument();
    expect(screen.getByText("1 record")).toBeInTheDocument();
  });

  it("suggests the new role's permission ledger after creation", async () => {
    const created: Role = {
      ...role,
      id: "66666666-6666-4666-8666-666666666666",
      name: "Clinical reviewer",
      description: "Reviews completed consultations",
      permissions: [],
    };
    vi.spyOn(api, "get").mockResolvedValue({ data: [roleSummary] });
    vi.spyOn(api, "post").mockResolvedValue({ data: created });
    const user = userEvent.setup();

    render(
      <TestProviders initialEntry="/roles">
        <Routes>
          <Route path="/roles" element={<RolesPage />} />
          <Route
            path="/roles/:roleId/permissions"
            element={<p>Permission destination</p>}
          />
        </Routes>
      </TestProviders>,
    );

    await user.click(await screen.findByRole("button", { name: "Add role" }));
    await user.type(screen.getByLabelText("Role name"), "Clinical reviewer");
    await user.type(
      screen.getByLabelText("Description"),
      "Reviews completed consultations",
    );
    await user.click(screen.getByRole("button", { name: "Create role" }));

    expect(
      await screen.findByRole("heading", { name: "Role created" }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Manage permissions" }),
    );
    expect(
      await screen.findByText("Permission destination"),
    ).toBeInTheDocument();
  });

  it("edits a role's permissions on the dedicated searchable ledger", async () => {
    const get = vi.spyOn(api, "get").mockImplementation(async (url) => {
      if (url === `/roles/${role.id}`) return { data: role };
      if (url === "/permissions") return { data: permissions };
      throw new Error(`Unexpected GET ${url}`);
    });
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: undefined });
    const user = userEvent.setup();

    renderRoute(
      <RolePermissionsPage />,
      `/roles/${role.id}/permissions`,
      "/roles/:roleId/permissions",
    );

    expect(
      await screen.findByRole("heading", { name: "Field operator" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/of 2 permissions granted/)).toBeInTheDocument();
    await user.click(screen.getByLabelText("Grant call.create"));
    expect(screen.getByText(/1 unsaved change/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save permissions" }));

    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(`/roles/${role.id}/permissions`, {
        permissionIds: [permissions[0].id, permissions[1].id],
      }),
    );
    await waitFor(() => expect(get).toHaveBeenCalledTimes(3));
  });
});

function renderRoute(
  element: React.ReactElement,
  initialEntry: string,
  path: string,
) {
  return render(
    <TestProviders initialEntry={initialEntry}>
      <Routes>
        <Route path={path} element={element} />
      </Routes>
    </TestProviders>,
  );
}

function TestProviders({
  children,
  initialEntry,
}: {
  children: React.ReactNode;
  initialEntry: string;
}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

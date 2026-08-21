import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { SessionUser } from "../../api/types";
import { useSessionStore } from "../../stores/session-store";
import { Can } from "./can";

const user: SessionUser = {
  id: "user-1",
  organizationId: "org-1",
  organizationName: "Northstar",
  organizationSlug: "northstar",
  email: "admin@example.test",
  firstName: "Avery",
  lastName: "Morgan",
  roles: ["OrgAdmin"],
  permissions: ["contact.read"],
};

describe("Can", () => {
  beforeEach(() => useSessionStore.getState().clearSession());

  it("renders protected content for an effective permission", () => {
    useSessionStore.getState().setSession("token", user);
    render(<Can permission="contact.read">Contact roster</Can>);
    expect(screen.getByText("Contact roster")).toBeInTheDocument();
  });

  it("renders the fallback when permission is absent", () => {
    useSessionStore.getState().setSession("token", user);
    render(
      <Can permission="contact.delete" fallback={<span>Unavailable</span>}>
        Delete
      </Can>,
    );
    expect(screen.queryByText("Delete")).not.toBeInTheDocument();
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
  });
});

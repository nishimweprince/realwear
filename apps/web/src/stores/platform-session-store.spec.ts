import { beforeEach, describe, expect, it } from "vitest";
import { useSessionStore } from "./session-store";
import { usePlatformSessionStore } from "./platform-session-store";

describe("platform session isolation", () => {
  beforeEach(() => {
    useSessionStore.getState().clearSession();
    usePlatformSessionStore.getState().clearSession();
  });

  it("does not overwrite or satisfy the tenant session store", () => {
    usePlatformSessionStore.getState().setSession("platform-token", {
      id: "platform-user",
      email: "owner@fieldline.test",
      firstName: "Casey",
      lastName: "Owner",
      roles: ["PlatformOwner"],
      permissions: ["tenant.read"],
      principalType: "platform",
    });

    expect(usePlatformSessionStore.getState().accessToken).toBe(
      "platform-token",
    );
    expect(useSessionStore.getState()).toMatchObject({
      accessToken: null,
      user: null,
    });
  });
});

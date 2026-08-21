import { describe, expect, it, vi } from "vitest";
import { clearFragmentTokenMemory, consumeFragmentToken } from "./auth-flow";

describe("consumeFragmentToken", () => {
  it("reads a one-time token from the fragment and removes the fragment", () => {
    window.history.replaceState(
      null,
      "",
      "/accept-invitation?source=email#token=opaque-secret-token",
    );
    const replace = vi.spyOn(window.history, "replaceState");

    expect(consumeFragmentToken()).toBe("opaque-secret-token");
    expect(replace).toHaveBeenLastCalledWith(
      window.history.state,
      "",
      "/accept-invitation?source=email",
    );
    clearFragmentTokenMemory();
  });

  it("returns null when a link has no credential", () => {
    window.history.replaceState(null, "", "/reset-password");
    expect(consumeFragmentToken()).toBeNull();
  });
});

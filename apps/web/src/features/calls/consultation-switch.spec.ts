import { beforeEach, describe, expect, it, vi } from "vitest";
import { switchConsultation } from "./consultation-switch";

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("../../api/client", () => ({ api: { post } }));

beforeEach(() => post.mockReset());

describe("switchConsultation", () => {
  it("keeps the current room untouched when target authorization fails", async () => {
    post.mockRejectedValueOnce(new Error("Target expired"));
    await expect(switchConsultation("current", "target")).rejects.toThrow(
      "Target expired",
    );
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/calls/target/join");
  });

  it("rolls back the speculative target when leaving the current room fails", async () => {
    post
      .mockResolvedValueOnce({ data: { connection: { token: "target" } } })
      .mockRejectedValueOnce(new Error("Leave failed"))
      .mockResolvedValueOnce({ data: {} });
    await expect(switchConsultation("current", "target")).rejects.toThrow(
      "Leave failed",
    );
    expect(post.mock.calls).toEqual([
      ["/calls/target/join"],
      ["/calls/current/leave", { switchToCallId: "target" }],
      ["/calls/target/leave", {}],
    ]);
  });

  it("returns the target grant only after the explicit source leave", async () => {
    const target = { call: { id: "target" }, connection: { token: "grant" } };
    post
      .mockResolvedValueOnce({ data: target })
      .mockResolvedValueOnce({ data: {} });
    await expect(switchConsultation("current", "target")).resolves.toBe(target);
    expect(post.mock.calls).toEqual([
      ["/calls/target/join"],
      ["/calls/current/leave", { switchToCallId: "target" }],
    ]);
  });
});

import { describe, expect, it } from "vitest";
import { describeEndReason } from "./utils";

describe("describeEndReason", () => {
  it("returns a neutral label when there is no reason yet", () => {
    expect(describeEndReason(null)).toBe("Session closed");
    expect(describeEndReason(undefined)).toBe("Session closed");
  });

  it("translates a known backend reason code into readable copy", () => {
    expect(describeEndReason("reconciled_stale")).toMatch(/going quiet/i);
    expect(describeEndReason("host_ended")).toBe("Ended by the host");
  });

  it("falls back to the raw code for an unrecognized reason", () => {
    expect(describeEndReason("some_future_reason")).toBe("some_future_reason");
  });
});

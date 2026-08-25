import { describe, expect, it } from "vitest";
import { fullJitterDelay } from "./full-jitter";

describe("fullJitterDelay", () => {
  it("uses the exponential ceiling and caps it", () => {
    expect(fullJitterDelay(0, 1_000, 30_000, () => 0.5)).toBe(500);
    expect(fullJitterDelay(4, 1_000, 30_000, () => 0.5)).toBe(8_000);
    expect(fullJitterDelay(10, 1_000, 30_000, () => 0.5)).toBe(15_000);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { collectHardwareProfile, describeHardware } from "./hardware-profile";

function stubNavigator(overrides: Record<string, unknown>) {
  for (const [key, value] of Object.entries(overrides)) {
    vi.stubGlobal("navigator", { ...navigator, [key]: value });
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("collectHardwareProfile", () => {
  it("degrades to nulls when the browser exposes no client hints or media list", async () => {
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (Macintosh) Safari/605",
      languages: ["en-GB"],
    });

    const profile = await collectHardwareProfile();

    expect(profile.platform).toBeNull();
    expect(profile.model).toBeNull();
    expect(profile.media).toBeNull();
    expect(profile.browserBrands).toEqual([]);
    expect(profile.languages).toEqual(["en-GB"]);
    expect(profile).not.toHaveProperty("capturedFrom");
  });

  it("reads high-entropy client hints and counts media devices without requesting labels", async () => {
    const enumerateDevices = vi.fn().mockResolvedValue([
      { kind: "videoinput", label: "" },
      { kind: "audioinput", label: "" },
      { kind: "audioinput", label: "" },
      { kind: "audiooutput", label: "" },
    ]);
    const getUserMedia = vi.fn();
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (Linux; Android 11) Chrome/120",
      languages: ["en-US"],
      hardwareConcurrency: 8,
      deviceMemory: 4,
      mediaDevices: { enumerateDevices, getUserMedia },
      userAgentData: {
        mobile: true,
        platform: "Android",
        getHighEntropyValues: vi.fn().mockResolvedValue({
          platform: "Android",
          platformVersion: "11",
          model: "RealWear Navigator 520",
          brands: [{ brand: "Chromium", version: "120" }],
        }),
      },
    });

    const profile = await collectHardwareProfile();

    expect(profile.model).toBe("RealWear Navigator 520");
    expect(profile.platformVersion).toBe("11");
    expect(profile.mobile).toBe(true);
    expect(profile.hardwareConcurrency).toBe(8);
    expect(profile.deviceMemoryGb).toBe(4);
    expect(profile.media).toEqual({
      videoInputs: 1,
      audioInputs: 2,
      audioOutputs: 1,
    });
    // Enrollment must never raise a camera or microphone permission prompt.
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("survives an enumerateDevices rejection", async () => {
    stubNavigator({
      mediaDevices: {
        enumerateDevices: vi.fn().mockRejectedValue(new Error("blocked")),
      },
    });

    await expect(collectHardwareProfile()).resolves.toMatchObject({
      media: null,
    });
  });
});

describe("describeHardware", () => {
  it("falls back when nothing was detected", () => {
    expect(
      describeHardware({
        userAgent: null,
        manufacturer: null,
        platform: null,
        platformVersion: null,
        model: null,
        browserBrands: [],
        mobile: null,
        screen: null,
        hardwareConcurrency: null,
        deviceMemoryGb: null,
        languages: [],
        timeZone: null,
        media: null,
      }),
    ).toBe("Unrecognized endpoint");
  });
});

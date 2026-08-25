import type { CollectedHardwareProfile } from "../../api/types";

interface UserAgentData {
  mobile?: boolean;
  platform?: string;
  brands?: { brand: string; version: string }[];
  getHighEntropyValues?: (hints: string[]) => Promise<{
    platform?: string;
    platformVersion?: string;
    model?: string;
    uaFullVersion?: string;
    brands?: { brand: string; version: string }[];
  }>;
}

function userAgentData(): UserAgentData | undefined {
  return (navigator as Navigator & { userAgentData?: UserAgentData })
    .userAgentData;
}

/**
 * Reads what this browser is willing to say about its hardware. Every source is
 * optional — Firefox and Safari expose no User-Agent Client Hints at all — so
 * each lookup degrades to null rather than failing the enrollment.
 *
 * enumerateDevices is read for counts only. Labels stay empty without a
 * getUserMedia grant, and we deliberately do not ask for one: enrolling a
 * device should never raise a camera or microphone prompt.
 */
export async function collectHardwareProfile(): Promise<CollectedHardwareProfile> {
  const uaData = userAgentData();
  let highEntropy: Awaited<
    ReturnType<NonNullable<UserAgentData["getHighEntropyValues"]>>
  > = {};
  try {
    highEntropy =
      (await uaData?.getHighEntropyValues?.([
        "platform",
        "platformVersion",
        "model",
        "uaFullVersion",
      ])) ?? {};
  } catch {
    highEntropy = {};
  }

  let media: CollectedHardwareProfile["media"] = null;
  try {
    const devices = await navigator.mediaDevices?.enumerateDevices();
    if (devices) {
      media = {
        videoInputs: devices.filter((d) => d.kind === "videoinput").length,
        audioInputs: devices.filter((d) => d.kind === "audioinput").length,
        audioOutputs: devices.filter((d) => d.kind === "audiooutput").length,
      };
    }
  } catch {
    media = null;
  }

  let timeZone: string | null = null;
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    timeZone = null;
  }

  return {
    userAgent: navigator.userAgent?.slice(0, 512) ?? null,
    manufacturer: null,
    platform: highEntropy.platform ?? uaData?.platform ?? null,
    platformVersion: highEntropy.platformVersion ?? null,
    model: highEntropy.model || null,
    browserBrands: (highEntropy.brands ?? uaData?.brands ?? []).map(
      (brand) => ({
        brand: String(brand.brand).slice(0, 80),
        version: String(brand.version).slice(0, 40),
      }),
    ),
    mobile: uaData?.mobile ?? null,
    screen: window.screen
      ? {
          width: window.screen.width,
          height: window.screen.height,
          pixelRatio: window.devicePixelRatio ?? 1,
        }
      : null,
    hardwareConcurrency: navigator.hardwareConcurrency ?? null,
    deviceMemoryGb:
      (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
    languages: [...(navigator.languages ?? [])].slice(0, 10),
    timeZone,
    media,
  };
}

/** Human-readable one-liner for the detected endpoint, for display only. */
export function describeHardware(profile: CollectedHardwareProfile) {
  const parts = [
    profile.model,
    [profile.platform, profile.platformVersion].filter(Boolean).join(" ") ||
      null,
    profile.browserBrands.at(-1)?.brand ?? null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Unrecognized endpoint";
}

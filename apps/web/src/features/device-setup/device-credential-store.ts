const STORAGE_KEY = "fieldline.device";

export interface StoredDeviceCredential {
  deviceId: string;
  credential: string;
  internalId: string | null;
  label: string;
}

/**
 * Persists the endpoint's long-lived credential so a kiosk browser stays
 * enrolled across reloads, mirroring the headset app's EncryptedSharedPreferences.
 * Every access is guarded: Safari private mode throws on localStorage writes.
 */
export function readDeviceCredential(): StoredDeviceCredential | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDeviceCredential>;
    if (!parsed.deviceId || !parsed.credential) return null;
    return {
      deviceId: parsed.deviceId,
      credential: parsed.credential,
      internalId: parsed.internalId ?? null,
      label: parsed.label ?? "",
    };
  } catch {
    return null;
  }
}

export function writeDeviceCredential(value: StoredDeviceCredential) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function clearDeviceCredential() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to do: the credential was never persisted.
  }
}

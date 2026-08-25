import { DeviceStatus } from '../database/entities';

/**
 * Device presence is derived state, not an independently mutable lifecycle.
 * A credential is the provisioning fact and a live session is the reachability
 * fact. Keeping the truth table here prevents the recovery jobs and gateway
 * lifecycle from drifting apart.
 */
export function resolveDeviceStatus(
  hasCredential: boolean,
  hasLiveSession: boolean,
): DeviceStatus {
  if (!hasCredential) return DeviceStatus.Unprovisioned;
  return hasLiveSession ? DeviceStatus.Online : DeviceStatus.Offline;
}

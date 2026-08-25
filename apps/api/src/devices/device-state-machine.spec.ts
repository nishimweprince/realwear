import { DeviceStatus } from '../database/entities';
import { resolveDeviceStatus } from './device-state-machine';

describe('resolveDeviceStatus', () => {
  it.each([
    [false, false, DeviceStatus.Unprovisioned],
    [false, true, DeviceStatus.Unprovisioned],
    [true, false, DeviceStatus.Offline],
    [true, true, DeviceStatus.Online],
  ] as const)(
    'resolves credential=%s liveSession=%s to %s',
    (hasCredential, hasLiveSession, expected) => {
      expect(resolveDeviceStatus(hasCredential, hasLiveSession)).toBe(expected);
    },
  );
});

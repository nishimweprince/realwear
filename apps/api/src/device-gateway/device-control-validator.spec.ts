import { ControlAction } from '../database/entities';
import { DeviceControlValidator } from './device-control-validator';

describe('headset control protocol conformance', () => {
  const hardware = { minZoom: 1, maxZoom: 5, torch: true, capture: true };

  it('requires the current grant, a monotonic sequence, and a granted action', () => {
    const validator = new DeviceControlValidator();
    validator.openGrant('grant-current', [ControlAction.Zoom]);
    expect(
      validator.validate(
        {
          v: 1,
          grantId: 'grant-old',
          seq: 1,
          action: ControlAction.Zoom,
          args: { level: 2 },
        },
        hardware,
      ),
    ).toEqual({ accepted: false, reason: 'stale_grant' });
    expect(
      validator.validate(
        {
          v: 1,
          grantId: 'grant-current',
          seq: 1,
          action: ControlAction.Torch,
          args: { enabled: true },
        },
        hardware,
      ),
    ).toEqual({ accepted: false, reason: 'action_not_granted' });
    expect(
      validator.validate(
        {
          v: 1,
          grantId: 'grant-current',
          seq: 1,
          action: ControlAction.Zoom,
          args: { level: 8 },
        },
        hardware,
      ),
    ).toEqual({ accepted: true, action: 'zoom', args: { level: 5 } });
    expect(
      validator.validate(
        {
          v: 1,
          grantId: 'grant-current',
          seq: 1,
          action: ControlAction.Zoom,
          args: { level: 2 },
        },
        hardware,
      ),
    ).toEqual({ accepted: false, reason: 'replayed_or_out_of_order' });
  });

  it('rejects stale frames immediately after wearer revocation', () => {
    const validator = new DeviceControlValidator();
    validator.openGrant('grant-current', [ControlAction.Capture]);
    validator.revoke('grant-current');
    expect(
      validator.validate(
        {
          v: 1,
          grantId: 'grant-current',
          seq: 1,
          action: ControlAction.Capture,
          args: {},
        },
        hardware,
      ),
    ).toEqual({ accepted: false, reason: 'stale_grant' });
  });

  it('reports unsupported hardware as a stated device fact', () => {
    const validator = new DeviceControlValidator();
    validator.openGrant('grant-current', [ControlAction.Torch]);
    expect(
      validator.validate(
        {
          v: 1,
          grantId: 'grant-current',
          seq: 1,
          action: ControlAction.Torch,
          args: { enabled: true },
        },
        { ...hardware, torch: false },
      ),
    ).toEqual({ accepted: false, reason: 'torch_unsupported' });
  });
});

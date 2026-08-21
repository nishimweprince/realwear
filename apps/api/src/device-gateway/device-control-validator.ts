import { ControlAction } from '../database/entities';

export interface DeviceControlFrame {
  v: 1;
  grantId: string;
  seq: number;
  action: ControlAction;
  args: Record<string, unknown>;
}

export interface DeviceHardwareCapabilities {
  minZoom: number;
  maxZoom: number;
  torch: boolean;
  capture: boolean;
}

export class DeviceControlValidator {
  private grantId: string | null = null;
  private actions = new Set<ControlAction>();
  private lastSequence = 0;

  openGrant(grantId: string, actions: ControlAction[]) {
    this.grantId = grantId;
    this.actions = new Set(actions);
    this.lastSequence = 0;
  }

  revoke(grantId: string) {
    if (this.grantId === grantId) {
      this.grantId = null;
      this.actions.clear();
    }
  }

  validate(frame: DeviceControlFrame, hardware: DeviceHardwareCapabilities) {
    if (frame.v !== 1)
      return { accepted: false as const, reason: 'unsupported_version' };
    if (!this.grantId || frame.grantId !== this.grantId) {
      return { accepted: false as const, reason: 'stale_grant' };
    }
    if (frame.seq <= this.lastSequence) {
      return { accepted: false as const, reason: 'replayed_or_out_of_order' };
    }
    if (!this.actions.has(frame.action)) {
      return { accepted: false as const, reason: 'action_not_granted' };
    }
    if (frame.action === ControlAction.Torch && !hardware.torch) {
      return { accepted: false as const, reason: 'torch_unsupported' };
    }
    if (frame.action === ControlAction.Capture && !hardware.capture) {
      return { accepted: false as const, reason: 'capture_unsupported' };
    }
    this.lastSequence = frame.seq;
    if (frame.action === ControlAction.Zoom) {
      const requested = Number(frame.args.level);
      if (!Number.isFinite(requested)) {
        return { accepted: false as const, reason: 'invalid_zoom' };
      }
      const level = Math.min(
        hardware.maxZoom,
        Math.max(hardware.minZoom, requested),
      );
      return { accepted: true as const, action: frame.action, args: { level } };
    }
    return { accepted: true as const, action: frame.action, args: frame.args };
  }
}

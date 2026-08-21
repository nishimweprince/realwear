import { ConflictException } from '@nestjs/common';
import { CallStatus } from '../database/entities';
import { CallStateMachine } from './call-state-machine';

describe('CallStateMachine', () => {
  const machine = new CallStateMachine();

  it('accepts the Phase 2 lifecycle', () => {
    expect(() =>
      machine.assertTransition(CallStatus.Created, CallStatus.Ringing),
    ).not.toThrow();
    expect(() =>
      machine.assertTransition(CallStatus.Ringing, CallStatus.Active),
    ).not.toThrow();
    expect(() =>
      machine.assertTransition(CallStatus.Active, CallStatus.Ended),
    ).not.toThrow();
  });

  it('rejects illegal transitions', () => {
    expect(() =>
      machine.assertTransition(CallStatus.Created, CallStatus.Active),
    ).toThrow(ConflictException);
    expect(() =>
      machine.assertTransition(CallStatus.Ended, CallStatus.Active),
    ).toThrow(ConflictException);
  });
});

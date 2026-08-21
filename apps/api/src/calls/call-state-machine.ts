import { ConflictException, Injectable } from '@nestjs/common';
import { CallStatus } from '../database/entities';

const ALLOWED_TRANSITIONS: Record<CallStatus, readonly CallStatus[]> = {
  [CallStatus.Created]: [CallStatus.Ringing, CallStatus.Failed],
  [CallStatus.Ringing]: [CallStatus.Active, CallStatus.Failed],
  [CallStatus.Active]: [CallStatus.Ended],
  [CallStatus.Ended]: [],
  [CallStatus.Failed]: [],
};

@Injectable()
export class CallStateMachine {
  assertTransition(from: CallStatus, to: CallStatus) {
    if (from === to) return;
    if (!ALLOWED_TRANSITIONS[from].includes(to)) {
      throw new ConflictException(
        `Illegal call transition from ${from} to ${to}`,
      );
    }
  }

  isTerminal(status: CallStatus) {
    return status === CallStatus.Ended || status === CallStatus.Failed;
  }
}

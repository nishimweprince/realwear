export * from './audit-log.entity';
export * from './call-asset.entity';
export * from './call-participant.entity';
export * from './call.entity';
export * from './contact-group.entity';
export * from './contact.entity';
export * from './device.entity';
export * from './enums';
export * from './organization.entity';
export * from './permission.entity';
export * from './refresh-session.entity';
export * from './role.entity';
export * from './user.entity';

import { AuditLog } from './audit-log.entity';
import { CallAsset } from './call-asset.entity';
import { CallParticipant } from './call-participant.entity';
import { Call } from './call.entity';
import { ContactGroup } from './contact-group.entity';
import { Contact } from './contact.entity';
import { Device } from './device.entity';
import { Organization } from './organization.entity';
import { Permission } from './permission.entity';
import { RefreshSession } from './refresh-session.entity';
import { Role } from './role.entity';
import { User } from './user.entity';

export const ENTITIES = [
  Organization,
  User,
  RefreshSession,
  Permission,
  Role,
  Contact,
  ContactGroup,
  Device,
  Call,
  CallParticipant,
  CallAsset,
  AuditLog,
];

import type { PlatformPermission } from '../database/entities';

export const PLATFORM_PERMISSION_CATALOG = [
  'tenant.read',
  'tenant.create',
  'tenant.update',
  'tenant.suspend',
  'tenant.reactivate',
  'tenant.delete',
  'platform.user.manage',
  'platform.role.manage',
  'platform.audit.read',
  'platform.metrics.read',
] as const;

export type PlatformPermissionKey =
  (typeof PLATFORM_PERMISSION_CATALOG)[number];

export const PLATFORM_STARTER_ROLE_PERMISSIONS: Record<
  'PlatformOwner' | 'PlatformOperator' | 'PlatformAuditor',
  readonly PlatformPermissionKey[]
> = {
  PlatformOwner: PLATFORM_PERMISSION_CATALOG,
  PlatformOperator: [
    'tenant.read',
    'tenant.create',
    'tenant.update',
    'tenant.suspend',
    'tenant.reactivate',
    'platform.metrics.read',
  ],
  PlatformAuditor: [
    'tenant.read',
    'platform.audit.read',
    'platform.metrics.read',
  ],
};

const descriptions: Record<PlatformPermissionKey, string> = {
  'tenant.read': 'View organization metadata and lifecycle state',
  'tenant.create': 'Provision organizations and their first administrator',
  'tenant.update': 'Update organization metadata and common settings',
  'tenant.suspend': 'Suspend organization access',
  'tenant.reactivate': 'Reactivate or cancel deletion for an organization',
  'tenant.delete': 'Schedule organization deletion and purge',
  'platform.user.manage': 'Invite, update, disable, and assign platform users',
  'platform.role.manage': 'Manage platform roles and permission assignments',
  'platform.audit.read': 'Read the platform audit stream',
  'platform.metrics.read': 'Read bounded platform operations metrics',
};

export function describePlatformPermission(
  key: PlatformPermissionKey,
): Pick<PlatformPermission, 'key' | 'resource' | 'action' | 'description'> {
  const [resource, action] = key.split('.');
  return { key, resource, action, description: descriptions[key] };
}

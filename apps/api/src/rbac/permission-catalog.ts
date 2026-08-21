export const PERMISSION_CATALOG = [
  'organization.read',
  'organization.update',
  'user.read',
  'user.create',
  'user.update',
  'user.delete',
  'role.read',
  'role.create',
  'role.update',
  'role.delete',
  'role.assign',
  'contact.read',
  'contact.create',
  'contact.update',
  'contact.delete',
  'contactGroup.read',
  'contactGroup.create',
  'contactGroup.update',
  'contactGroup.delete',
  'device.read',
  'device.create',
  'device.update',
  'device.delete',
  'call.view',
  'call.create',
  'call.join',
  'call.end',
  'asset.capture',
  'asset.download',
  'audit.read',
] as const;

export type PermissionKey = (typeof PERMISSION_CATALOG)[number];

export const STARTER_ROLE_PERMISSIONS: Record<
  string,
  readonly PermissionKey[]
> = {
  OrgAdmin: PERMISSION_CATALOG,
  Operator: [
    'organization.read',
    'user.read',
    'role.read',
    'contact.read',
    'contact.create',
    'contact.update',
    'contact.delete',
    'contactGroup.read',
    'contactGroup.create',
    'contactGroup.update',
    'contactGroup.delete',
    'device.read',
    'device.create',
    'device.update',
    'device.delete',
    'call.view',
    'call.create',
    'call.join',
    'call.end',
    'asset.capture',
    'asset.download',
  ],
  Viewer: [
    'organization.read',
    'user.read',
    'role.read',
    'contact.read',
    'contactGroup.read',
    'device.read',
    'call.view',
  ],
};

export function describePermission(key: string) {
  const [resource, action] = key.split('.');
  return {
    key,
    resource,
    action,
    description:
      action.charAt(0).toUpperCase() + action.slice(1) + ' ' + resource,
  };
}

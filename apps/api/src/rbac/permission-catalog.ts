export const PERMISSION_CATALOG = [
  // Organization workspace and readiness
  'organization.read',
  'organization.update',
  // Workspace membership
  'user.read',
  'user.create',
  'user.update',
  'user.delete',
  // Authorization catalog, roles, and assignment
  'permission.read',
  'role.read',
  'role.create',
  'role.update',
  'role.delete',
  'role.assign',
  // Contact directory
  'contact.read',
  'contact.create',
  'contact.update',
  'contact.delete',
  'contactGroup.read',
  'contactGroup.create',
  'contactGroup.update',
  'contactGroup.delete',
  'contactGroup.assign',
  // Field devices
  'device.read',
  'device.create',
  'device.update',
  'device.delete',
  'device.provision',
  'device.revoke',
  'device.call',
  // Consultations
  'call.view',
  'call.create',
  'call.join',
  'call.end',
  'call.record',
  'call.control',
  // Consultation evidence
  'asset.view',
  'asset.capture',
  'asset.download',
  // Audit trail
  'audit.read',
] as const;

export type PermissionKey = (typeof PERMISSION_CATALOG)[number];

const PERMISSION_DESCRIPTIONS: Record<PermissionKey, string> = {
  'organization.read': 'View organization profile, settings, and readiness',
  'organization.update':
    'Update organization profile, capture defaults, and retention',
  'user.read': 'View workspace members',
  'user.create': 'Invite workspace members',
  'user.update': 'Update workspace member details and status',
  'user.delete': 'Remove workspace members',
  'permission.read': 'View the permission catalog',
  'role.read': 'View roles and their permissions',
  'role.create': 'Create roles',
  'role.update': 'Update role details and role permissions',
  'role.delete': 'Delete roles',
  'role.assign': 'Assign roles to workspace members',
  'contact.read': 'View contacts',
  'contact.create': 'Create contacts',
  'contact.update': 'Update contacts',
  'contact.delete': 'Delete contacts',
  'contactGroup.read': 'View contact groups',
  'contactGroup.create': 'Create contact groups',
  'contactGroup.update': 'Update contact group details',
  'contactGroup.delete': 'Delete contact groups',
  'contactGroup.assign': 'Set contact group membership',
  'device.read': 'View devices',
  'device.create': 'Register devices',
  'device.update': 'Update device details and assignment',
  'device.delete': 'Remove devices',
  'device.provision': 'Issue and revoke headset provisioning codes',
  'device.revoke': 'Revoke paired headset credentials',
  'device.call': 'Allow paired headsets to initiate consultations',
  'call.view': 'View consultations, participants, and history',
  'call.create': 'Start consultations and invite participants',
  'call.join': 'Respond to invitations and join consultations',
  'call.end': 'End consultations',
  'call.record': 'Start consultations with screenshot or full capture enabled',
  'call.control': 'Request and operate wearer-granted camera control',
  'asset.view': 'View consultation evidence entries',
  'asset.capture': 'Capture consultation screenshots',
  'asset.download': 'Open protected consultation evidence',
  'audit.read': 'Read the audit trail',
};

export const STARTER_ROLE_PERMISSIONS: Record<
  string,
  readonly PermissionKey[]
> = {
  OrgAdmin: PERMISSION_CATALOG,
  Operator: [
    'organization.read',
    'user.read',
    'permission.read',
    'role.read',
    'contact.read',
    'contact.create',
    'contact.update',
    'contact.delete',
    'contactGroup.read',
    'contactGroup.create',
    'contactGroup.update',
    'contactGroup.delete',
    'contactGroup.assign',
    'device.read',
    'device.create',
    'device.update',
    'device.delete',
    'device.provision',
    'device.revoke',
    'device.call',
    'call.view',
    'call.create',
    'call.join',
    'call.end',
    'call.record',
    'call.control',
    'asset.view',
    'asset.capture',
    'asset.download',
  ],
  Viewer: [
    'organization.read',
    'user.read',
    'permission.read',
    'role.read',
    'contact.read',
    'contactGroup.read',
    'device.read',
    'call.view',
    'asset.view',
  ],
};

export function describePermission(key: string) {
  const [resource, action] = key.split('.');
  return {
    key,
    resource,
    action,
    description:
      PERMISSION_DESCRIPTIONS[key as PermissionKey] ??
      action.charAt(0).toUpperCase() + action.slice(1) + ' ' + resource,
  };
}

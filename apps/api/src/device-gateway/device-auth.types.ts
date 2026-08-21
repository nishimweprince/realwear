export interface AuthenticatedDevice {
  id: string;
  organizationId: string;
  contactId: string;
  label: string;
  capabilities: string[];
  principalType: 'device';
}

export interface DeviceAccessTokenPayload {
  aud: 'device';
  sub: `device:${string}`;
  organizationId: string;
  type: 'access';
}

export interface AuthenticatedPlatformUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
  permissions: string[];
  principalType: 'platform';
}

export interface PlatformAccessTokenPayload {
  sub: string;
  type: 'access';
  aud: 'platform';
  credentialVersion: number;
}

export interface PlatformRefreshTokenPayload {
  sub: string;
  sid: string;
  familyId: string;
  type: 'refresh';
  aud: 'platform';
  credentialVersion: number;
}

export interface AuthenticatedUser {
  id: string;
  organizationId: string;
  email: string;
  firstName: string;
  lastName: string;
  organizationName: string;
  organizationSlug: string;
  roles: string[];
  permissions: string[];
}

export interface AccessTokenPayload {
  sub: string;
  organizationId: string;
  type: 'access';
  aud: 'user';
  credentialVersion: number;
}

export interface RefreshTokenPayload {
  sub: string;
  organizationId: string;
  sid: string;
  familyId: string;
  credentialVersion: number;
  type: 'refresh';
}

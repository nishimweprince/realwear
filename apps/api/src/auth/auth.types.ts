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
}

export interface RefreshTokenPayload {
  sub: string;
  organizationId: string;
  sid: string;
  type: 'refresh';
}

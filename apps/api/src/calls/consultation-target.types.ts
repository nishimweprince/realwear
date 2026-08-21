export type ConsultationTargetSource = 'user' | 'contact' | 'group' | 'device';
export type ConsultationRouteType = 'user' | 'device';

export interface ConsultationTargetSelection {
  key: string;
  routeIds?: string[];
}

export interface ConsultationRoute {
  type: ConsultationRouteType;
  id: string;
  label: string;
  availability: 'available' | 'online' | 'offline';
  recommended: boolean;
}

export interface ConsultationTarget {
  key: string;
  sourceType: ConsultationTargetSource;
  sourceId: string;
  targetType: 'person' | 'group' | 'endpoint';
  displayName: string;
  detail: string;
  availability: 'available' | 'online' | 'offline' | 'mixed' | 'unavailable';
  selectable: boolean;
  unavailableReason: string | null;
  routes: ConsultationRoute[];
  memberCount?: number;
  reachableMemberCount?: number;
}

export interface ResolvedConsultationInvitee {
  identityKey: string;
  userId: string | null;
  contactId: string | null;
  displayName: string;
  routes: ConsultationRoute[];
}

export interface ResolvedConsultationTargets {
  selectedKeys: string[];
  invitees: ResolvedConsultationInvitee[];
  warnings: string[];
  userIds: string[];
  deviceIds: string[];
}

export interface TargetPrincipal {
  type: 'user' | 'device';
  id: string;
  contactId?: string;
}

import type { PageMeta } from "../api/types";

export interface PlatformUserIdentity {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
  permissions: string[];
  principalType: "platform";
}

export interface PlatformAuthSession {
  id: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  current: boolean;
  ip: string | null;
  userAgent: string | null;
}

export interface PlatformSecurityOverview {
  mfa: {
    required: true;
    enrolledAt: string;
    recoveryCodesRemaining: number;
  };
}

export interface PlatformRole {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: PlatformPermission[];
}

export interface PlatformPermission {
  id: string;
  key: string;
  resource: string;
  action: string;
  description: string;
}

export interface PlatformUserRecord {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: "invited" | "active" | "disabled";
  invitationAcceptedAt: string | null;
  mfaEnrolledAt: string | null;
  lastLoginAt: string | null;
  disabledReason: string | null;
  roles: Array<{ id: string; name: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformTenant {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended";
  settings: {
    defaultRecordingMode: "off" | "screenshots" | "full";
    retentionDays: number;
    timezone: string;
  };
  deletedAt: string | null;
  purgeStatus: "none" | "scheduled" | "processing" | "failed";
  purgeScheduledAt: string | null;
  purgeNextAttemptAt: string | null;
  purgeLastAttemptAt: string | null;
  purgeAttempts: number;
  purgeFailureCode: string | null;
  userCount: number;
  invitedUserCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformAuditRecord {
  id: string;
  platformUserId: string | null;
  organizationId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  ip: string | null;
  userAgent: string | null;
  context: Record<string, unknown>;
  createdAt: string;
  actor?: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    status: string;
    roles: string[];
  } | null;
}

export interface Page<T> {
  data: T[];
  meta: PageMeta;
}

export interface PlatformMetrics {
  organizations: {
    active: number;
    suspended: number;
    deletionScheduled: number;
    purgeFailed: number;
  };
  platformUsers: { active: number };
  consultations: { total: number };
  adoption: {
    tenantUsers: number;
    devices: number;
    conversations: number;
    messages: number;
  };
  trends: {
    organizations: Array<{ date: string; created: number }>;
    consultations: Array<{
      date: string;
      started: number;
      completed: number;
      failed: number;
    }>;
  };
  assets: { readyBytes: string };
  generatedAt: string;
}

export interface PlatformOperations {
  providers: { media: string; assets: string; email: string };
  recordingIngestion: { pending: number; failed: number };
  organizationPurge: { scheduled: number; failed: number };
  checkedAt: string;
}

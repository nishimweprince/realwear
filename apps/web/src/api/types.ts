export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

export interface PageResponse<T> {
  data: T[];
  meta: PageMeta;
}

export interface SessionUser {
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

export interface EntityBase {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface RoleSummary {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissionCount: number;
}

export interface Role extends Omit<RoleSummary, "permissionCount"> {
  permissions: Permission[];
}

export interface Permission {
  id: string;
  key: string;
  resource: string;
  action: string;
  description: string;
}

export interface User extends EntityBase {
  email: string;
  firstName: string;
  lastName: string;
  status: "invited" | "active" | "disabled";
  lastLoginAt: string | null;
  roles: Role[];
  invitation: {
    id: string;
    state: "pending" | "expired" | "revoked" | "accepted" | "delivery_failed";
    expiresAt: string;
    lastSentAt: string | null;
    sendCount: number;
    deliveryStatus: "pending" | "sent" | "failed" | null;
  } | null;
}

export type AuthTokenState =
  "valid" | "invalid" | "expired" | "used" | "revoked";

export interface AuthTokenInspection {
  state: AuthTokenState;
  email?: string;
  firstName?: string;
  lastName?: string;
  organizationName?: string;
  workspaceSlug?: string;
  expiresAt?: string;
}

export interface AuthSession {
  id: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  current: boolean;
  ip: string | null;
  userAgent: string | null;
}

export interface Contact extends EntityBase {
  displayName: string;
  email: string | null;
  phone: string | null;
  externalRef: string | null;
  metadata: Record<string, unknown>;
  linkedUserId: string | null;
  linkedUser?: Pick<
    User,
    "id" | "firstName" | "lastName" | "email" | "status"
  > | null;
  deviceCount?: number;
}

export interface ContactGroup extends EntityBase {
  name: string;
  description: string;
  members?: Contact[];
  memberCount?: number;
}

// What the browser can observe and is allowed to send to the server. Mirrors
// HardwareProfileDto in apps/api/src/device-gateway/dto/device-auth.dto.ts —
// the API's ValidationPipe rejects unknown properties, so this must not gain
// fields the DTO doesn't declare.
export interface CollectedHardwareProfile {
  userAgent: string | null;
  manufacturer: string | null;
  platform: string | null;
  platformVersion: string | null;
  model: string | null;
  browserBrands: { brand: string; version: string }[];
  mobile: boolean | null;
  screen: { width: number; height: number; pixelRatio: number } | null;
  hardwareConcurrency: number | null;
  deviceMemoryGb: number | null;
  languages: string[];
  timeZone: string | null;
  media: {
    videoInputs: number;
    audioInputs: number;
    audioOutputs: number;
  } | null;
}

// The persisted/returned shape, mirroring HardwareProfile in
// apps/api/src/database/entities/device.entity.ts. capturedFrom is assigned
// server-side (see toHardwareProfile in device-auth.service.ts), never sent
// by the client.
export interface HardwareProfile extends CollectedHardwareProfile {
  capturedFrom: "browser" | "headset";
}

export interface Device extends EntityBase {
  contactId: string;
  label: string;
  type: "realwear" | "web" | "mobile" | "other";
  identifier: string;
  internalId: string | null;
  status: "unprovisioned" | "online" | "offline";
  hardwareProfile: HardwareProfile | null;
  hardwareProfileCapturedAt: string | null;
  lastSeenAt: string | null;
  appVersion: string | null;
  contact: Contact;
}

export interface Call extends EntityBase {
  initiatedByUserId: string | null;
  initiatedByDeviceId: string | null;
  /** Required on new consultations; null is retained for legacy records only. */
  agenda: string | null;
  context: Record<string, unknown>;
  mode: "audio" | "video";
  recordingMode: "off" | "screenshots" | "full";
  status: "created" | "ringing" | "active" | "ended" | "failed";
  roomName: string | null;
  startedAt: string | null;
  endedAt: string | null;
  endReason: string | null;
  consentAcknowledged: boolean;
  participantCount?: number;
  assetCount?: number;
  joinability?: {
    canJoin: boolean;
    action: "none" | "join" | "rejoin";
    role: "host" | "participant" | null;
  };
}

export interface ConsultationRoute {
  type: "user" | "device";
  id: string;
  label: string;
  availability: "available" | "online" | "offline";
  recommended: boolean;
}

export interface ConsultationTarget {
  key: string;
  sourceType: "user" | "contact" | "group" | "device";
  sourceId: string;
  targetType: "person" | "group" | "endpoint";
  displayName: string;
  detail: string;
  availability: "available" | "online" | "offline" | "mixed" | "unavailable";
  selectable: boolean;
  unavailableReason: string | null;
  routes: ConsultationRoute[];
  memberCount?: number;
  reachableMemberCount?: number;
}

export interface ConsultationTargetSelection {
  key: string;
  routeIds?: string[];
}

export interface ConsultationPreview {
  agenda: string;
  selectedKeys: string[];
  invitees: Array<{
    identityKey: string;
    userId: string | null;
    contactId: string | null;
    displayName: string;
    routes: ConsultationRoute[];
  }>;
  warnings: string[];
  recordingMode: Call["recordingMode"];
  consentRequired: boolean;
  consentAcknowledged: boolean;
  logicalInviteeCount: number;
  deliveryCount: number;
}

export interface MediaConnection {
  token: string;
  url: string;
  roomName: string;
  identity: string;
  provider: "fake" | "livekit";
  expiresAt: string;
}

export interface CallConnectionResponse {
  call: Call;
  connection: MediaConnection;
}

export interface CallInvitation extends EntityBase {
  callId: string;
  invitedUserId: string | null;
  invitedDeviceId: string | null;
  invitedContactId: string | null;
  status:
    | "invited"
    | "accepted"
    | "declined"
    | "cancelled"
    | "superseded"
    | "expired";
  expiresAt: string;
  respondedAt: string | null;
  call: Call;
  host: {
    id: string;
    firstName: string;
    lastName: string;
  } | null;
}

export type ControlAction = "zoom" | "torch" | "capture";

export interface ControlGrant {
  id: string;
  callId: string;
  deviceId: string;
  holderUserId: string;
  holderName: string;
  deviceLabel: string;
  status: "requested" | "granted" | "active" | "revoked" | "lapsed";
  requestedActions: ControlAction[];
  grantedActions: ControlAction[];
  requestedAt: string;
  grantedAt: string | null;
  expiresAt: string;
  releasedAt: string | null;
  releaseReason: string | null;
  lastIssuedSequence: number;
  lastExecutedSequence: number;
}

/**
 * A single invitation, presented three ways: the spoken pair code, the QR of
 * setupUrl, and the copyable link. All three retire together.
 */
export interface EnrollmentInvitation {
  id: string;
  code: string;
  token: string;
  setupUrl: string;
  expiresAt: string;
  capabilities: string[];
}

export type ProvisioningCode = EnrollmentInvitation;

export interface ResolvedEnrollment {
  organizationName: string;
  deviceId: string;
  label: string;
  type: Device["type"];
  internalId: string | null;
  identifier: string;
  status: Device["status"];
  alreadyPaired: boolean;
  expiresAt: string;
  capabilities: string[];
}

export interface ClaimedEnrollment {
  device: {
    id: string;
    label: string;
    internalId: string | null;
    identifier: string;
    organizationId: string;
  };
  credential: string;
  accessToken: string;
  expiresAt: string;
}

export interface DeviceAccessToken {
  accessToken: string;
  expiresAt: string;
}

export interface CallRingPayload {
  callId: string;
  callerUserId: string | null;
  callerDeviceId: string | null;
  callerName: string;
  agenda: string;
  mode: "audio" | "video";
  recordingMode: "off" | "screenshots" | "full";
  expiresInSeconds: number;
}

export interface ConsultationQueueEntry {
  invitationId: string;
  callId: string;
  agenda: string;
  legacyAgenda: boolean;
  mode: Call["mode"];
  recordingMode: Call["recordingMode"];
  invitationStatus: "invited" | "accepted";
  callStatus: "ringing" | "active";
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
  action: "none" | "join" | "switch" | "rejoin";
  actionReason: string | null;
  caller: {
    type: "user" | "device";
    id: string;
    displayName: string;
    endpointLabel: string;
  };
}

export interface ConsultationQueueResponse {
  serverTime: string;
  entries: ConsultationQueueEntry[];
}

export interface CallEndedPayload {
  callId: string;
  status: "ended" | "failed";
  endReason: string | null;
  endedAt: string;
}

export interface DeviceGatewayReadyMessage {
  type: "gateway.ready";
  heartbeatIntervalSeconds: number;
  serverTime: string;
}

export interface DeviceHeartbeatAckMessage {
  type: "heartbeat.ack";
  serverTime: string;
}

export interface DeviceGatewayErrorMessage {
  type: "gateway.error";
  code: "unsupported_message" | "invalid_json";
}

export interface DeviceGatewayEventMessage {
  type: string;
  deviceId: string;
  organizationId: string;
  payload: Record<string, unknown>;
  occurredAt: string;
}

export interface CallParticipant {
  id: string;
  participantType: "user" | "device" | "contact";
  userId: string | null;
  deviceId: string | null;
  contactId: string | null;
  joinedAt: string | null;
  leftAt: string | null;
  role: "host" | "participant" | "observer";
  displayName: string;
  endpointLabel?: string | null;
  mediaIdentity: string | null;
  mediaParticipantSid: string | null;
}

export interface CallAsset {
  id: string;
  type: "screenshot" | "recording";
  resourceType: "image" | "video" | "raw";
  format: string | null;
  sizeBytes: string | null;
  capturedAt: string | null;
  capturedByUserId: string | null;
  status: "pending" | "ready" | "failed" | "deleted";
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface AssetAccess {
  url: string;
  expiresAt: string;
}

export interface ScreenshotUpload {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  publicId: string;
  resourceType: "image";
  deliveryType: "authenticated";
}

export interface ScreenshotRequest {
  asset: CallAsset;
  upload: ScreenshotUpload;
}

export interface AuditLog {
  id: string;
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  ip: string | null;
  userAgent: string | null;
  context: Record<string, unknown>;
  createdAt: string;
}

export interface AuditActor {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: "invited" | "active" | "disabled";
  lastLoginAt: string | null;
  deletedAt: string | null;
  roles: { id: string; name: string }[];
}

export interface AuditLogDetail extends AuditLog {
  organizationId: string;
  actor: AuditActor | null;
  relatedTargetEvents: AuditLog[];
  actorRecentEvents: AuditLog[];
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended";
  settings: {
    defaultRecordingMode: "off" | "screenshots" | "full";
    retentionDays: number;
    timezone: string;
  };
}

export interface ReadinessStage {
  key: string;
  label: string;
  complete: boolean;
  evidence: string;
  href: string;
  action: string;
}

export interface Readiness {
  ready: boolean;
  stages: ReadinessStage[];
  nextAction: ReadinessStage | null;
}

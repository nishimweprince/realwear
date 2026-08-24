export enum OrganizationStatus {
  Active = 'active',
  Suspended = 'suspended',
}

export enum OrganizationPurgeStatus {
  None = 'none',
  Scheduled = 'scheduled',
  Processing = 'processing',
  Failed = 'failed',
}

export enum UserStatus {
  Invited = 'invited',
  Active = 'active',
  Disabled = 'disabled',
}

export enum ConversationType {
  Direct = 'direct',
  Group = 'group',
}

export enum PlatformUserStatus {
  Invited = 'invited',
  Active = 'active',
  Disabled = 'disabled',
}

export enum PlatformMfaChallengePurpose {
  Login = 'login',
  Enroll = 'enroll',
}

export enum EmailDeliveryType {
  UserInvitation = 'user_invitation',
  PlatformInvitation = 'platform_invitation',
  PasswordReset = 'password_reset',
  PasswordChanged = 'password_changed',
}

export enum EmailDeliveryStatus {
  Pending = 'pending',
  Sent = 'sent',
  Failed = 'failed',
}

export enum DeviceType {
  RealWear = 'realwear',
  Web = 'web',
  Mobile = 'mobile',
  Other = 'other',
}

export enum DeviceStatus {
  Unprovisioned = 'unprovisioned',
  Online = 'online',
  Offline = 'offline',
}

export enum ControlGrantStatus {
  Requested = 'requested',
  Granted = 'granted',
  Active = 'active',
  Revoked = 'revoked',
  Lapsed = 'lapsed',
}

export enum ControlAction {
  Zoom = 'zoom',
  Torch = 'torch',
  Capture = 'capture',
}

export enum CallMode {
  Audio = 'audio',
  Video = 'video',
}

export enum RecordingMode {
  Off = 'off',
  Screenshots = 'screenshots',
  Full = 'full',
}

export enum CallStatus {
  Created = 'created',
  Ringing = 'ringing',
  Active = 'active',
  Ended = 'ended',
  Failed = 'failed',
}

export enum CallInvitationStatus {
  Invited = 'invited',
  Accepted = 'accepted',
  Declined = 'declined',
  Cancelled = 'cancelled',
  Superseded = 'superseded',
  Expired = 'expired',
}

export enum CallInviteeStatus {
  Invited = 'invited',
  Accepted = 'accepted',
  Joined = 'joined',
  Declined = 'declined',
  Cancelled = 'cancelled',
  Expired = 'expired',
  Unreachable = 'unreachable',
}

export enum ParticipantType {
  User = 'user',
  Device = 'device',
  Contact = 'contact',
}

export enum ParticipantRole {
  Host = 'host',
  Participant = 'participant',
  Observer = 'observer',
}

export enum AssetType {
  Screenshot = 'screenshot',
  Recording = 'recording',
}

export enum AssetResourceType {
  Image = 'image',
  Video = 'video',
  Raw = 'raw',
}

export enum AssetStatus {
  Pending = 'pending',
  Ready = 'ready',
  Failed = 'failed',
  Deleted = 'deleted',
}

export enum RecordingJobStatus {
  Starting = 'starting',
  Recording = 'recording',
  Ready = 'ready',
  Processing = 'processing',
  Retry = 'retry',
  Completed = 'completed',
  Failed = 'failed',
}

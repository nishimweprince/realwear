import type { CallMode, RecordingMode } from '../database/entities';

export const MEDIA_PROVIDER = Symbol('MEDIA_PROVIDER');

export type MediaRole = 'host' | 'participant' | 'observer';
export type MediaProviderKind = 'fake' | 'livekit';

export interface CreateRoomOptions {
  organizationId: string;
  callId: string;
  recordingMode: RecordingMode;
}

export interface JoinToken {
  token: string;
  url: string;
  roomName: string;
  identity: string;
  provider: MediaProviderKind;
  expiresAt: string;
}

export interface StartRecordingOptions {
  assetId: string;
  mode: CallMode;
}

export interface MediaWebhookEvent {
  eventId: string;
  type:
    | 'room_started'
    | 'room_finished'
    | 'participant_joined'
    | 'participant_left'
    | 'participant_connection_aborted'
    | 'egress_started'
    | 'egress_updated'
    | 'egress_ended';
  occurredAt: Date;
  roomName: string;
  participant?: {
    identity: string;
    sid: string;
    name?: string;
  };
  egress?: {
    egressId: string;
    status:
      | 'starting'
      | 'active'
      | 'ending'
      | 'complete'
      | 'failed'
      | 'aborted'
      | 'limit_reached';
    error?: string;
  };
}

export interface RoomState {
  exists: boolean;
  participantCount: number;
}

export interface MediaProvider {
  readonly kind: MediaProviderKind;
  createRoom(options: CreateRoomOptions): Promise<{ roomName: string }>;
  issueToken(params: {
    roomName: string;
    identity: string;
    name: string;
    role: MediaRole;
    canPublish: boolean;
    canSubscribe: boolean;
    canPublishData: boolean;
  }): Promise<JoinToken>;
  startRecording(
    roomName: string,
    options: StartRecordingOptions,
  ): Promise<{ egressId: string }>;
  stopRecording(egressId: string): Promise<void>;
  endRoom(roomName: string): Promise<void>;
  verifyWebhook(
    rawBody: Buffer,
    authorization?: string,
  ): Promise<MediaWebhookEvent>;
  /**
   * Queries the provider directly for whether a room is still live, instead
   * of relying on a webhook having arrived — used by the stuck-call
   * reconciliation sweep to tell "genuinely still active" apart from
   * "webhook never came" before force-ending a call.
   */
  getRoomState(roomName: string): Promise<RoomState>;
}

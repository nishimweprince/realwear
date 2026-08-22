import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AccessToken,
  EgressClient,
  EgressStatus,
  EncodedFileOutput,
  EncodedFileType,
  RoomServiceClient,
  WebhookReceiver,
} from 'livekit-server-sdk';
import { CallMode } from '../database/entities';
import type {
  CreateRoomOptions,
  JoinToken,
  MediaProvider,
  MediaWebhookEvent,
  StartRecordingOptions,
} from './media-provider';

const EGRESS_STATUS: Record<
  number,
  NonNullable<MediaWebhookEvent['egress']>['status']
> = {
  [EgressStatus.EGRESS_STARTING]: 'starting',
  [EgressStatus.EGRESS_ACTIVE]: 'active',
  [EgressStatus.EGRESS_ENDING]: 'ending',
  [EgressStatus.EGRESS_COMPLETE]: 'complete',
  [EgressStatus.EGRESS_FAILED]: 'failed',
  [EgressStatus.EGRESS_ABORTED]: 'aborted',
  [EgressStatus.EGRESS_LIMIT_REACHED]: 'limit_reached',
};

@Injectable()
export class LiveKitMediaProvider implements MediaProvider {
  readonly kind = 'livekit' as const;
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly wsUrl: string;
  private readonly tokenTtlSeconds: number;
  private readonly recordingMountPath: string;
  private readonly rooms: RoomServiceClient;
  private readonly egress: EgressClient;
  private readonly receiver: WebhookReceiver;

  constructor(config: ConfigService) {
    const apiUrl = config.getOrThrow<string>('LIVEKIT_API_URL');
    this.wsUrl = config.getOrThrow<string>('LIVEKIT_WS_URL');
    this.apiKey = config.getOrThrow<string>('LIVEKIT_API_KEY');
    this.apiSecret = config.getOrThrow<string>('LIVEKIT_API_SECRET');
    this.tokenTtlSeconds = config.get<number>('LIVEKIT_TOKEN_TTL_SECONDS', 300);
    this.recordingMountPath = config.get<string>(
      'RECORDING_EGRESS_MOUNT_PATH',
      '/recordings',
    );
    this.rooms = new RoomServiceClient(apiUrl, this.apiKey, this.apiSecret);
    this.egress = new EgressClient(apiUrl, this.apiKey, this.apiSecret);
    this.receiver = new WebhookReceiver(
      config.get<string>('LIVEKIT_WEBHOOK_KEY') || this.apiKey,
      config.get<string>('LIVEKIT_WEBHOOK_SECRET') || this.apiSecret,
    );
  }

  async createRoom(options: CreateRoomOptions) {
    const roomName = `consultation-${options.callId}`;
    await this.rooms.createRoom({
      name: roomName,
      emptyTimeout: 15 * 60,
      departureTimeout: 60,
      maxParticipants: 25,
      metadata: JSON.stringify({
        organizationId: options.organizationId,
        callId: options.callId,
        recordingMode: options.recordingMode,
      }),
    });
    return { roomName };
  }

  async issueToken(params: {
    roomName: string;
    identity: string;
    name: string;
    role: 'host' | 'participant' | 'observer';
    canPublish: boolean;
    canSubscribe: boolean;
    canPublishData: boolean;
  }): Promise<JoinToken> {
    const token = new AccessToken(this.apiKey, this.apiSecret, {
      identity: params.identity,
      name: params.name,
      ttl: this.tokenTtlSeconds,
      metadata: JSON.stringify({ role: params.role }),
    });
    token.addGrant({
      roomJoin: true,
      room: params.roomName,
      canPublish: params.canPublish,
      canSubscribe: params.canSubscribe,
      canPublishData: params.canPublishData,
    });
    return {
      token: await token.toJwt(),
      url: this.wsUrl,
      roomName: params.roomName,
      identity: params.identity,
      provider: this.kind,
      expiresAt: new Date(
        Date.now() + this.tokenTtlSeconds * 1000,
      ).toISOString(),
    };
  }

  async startRecording(roomName: string, options: StartRecordingOptions) {
    const output = new EncodedFileOutput({
      fileType: EncodedFileType.MP4,
      filepath: `${this.recordingMountPath}/${options.assetId}.mp4`,
      disableManifest: true,
    });
    const result = await this.egress.startRoomCompositeEgress(
      roomName,
      { file: output },
      {
        layout: 'grid',
        audioOnly: options.mode === CallMode.Audio,
      },
    );
    return { egressId: result.egressId };
  }

  async stopRecording(egressId: string) {
    await this.egress.stopEgress(egressId);
  }

  async endRoom(roomName: string) {
    await this.rooms.deleteRoom(roomName);
  }

  async getRoomState(roomName: string) {
    try {
      const [room] = await this.rooms.listRooms([roomName]);
      return {
        exists: Boolean(room),
        participantCount: room?.numParticipants ?? 0,
      };
    } catch {
      return { exists: false, participantCount: 0 };
    }
  }

  async verifyWebhook(
    rawBody: Buffer,
    authorization?: string,
  ): Promise<MediaWebhookEvent> {
    const event = await this.receiver.receive(
      rawBody.toString('utf8'),
      authorization,
    );
    const roomName = event.room?.name ?? event.egressInfo?.roomName ?? '';
    const type = event.event as MediaWebhookEvent['type'];
    if (!event.id || !roomName || !this.isSupported(type)) {
      throw new Error('Unsupported or incomplete LiveKit webhook event');
    }
    return {
      eventId: event.id,
      type,
      occurredAt: new Date(Number(event.createdAt) * 1000),
      roomName,
      participant: event.participant
        ? {
            identity: event.participant.identity,
            sid: event.participant.sid,
            name: event.participant.name || undefined,
          }
        : undefined,
      egress: event.egressInfo
        ? {
            egressId: event.egressInfo.egressId,
            status: EGRESS_STATUS[event.egressInfo.status] ?? 'failed',
            error: event.egressInfo.error || undefined,
          }
        : undefined,
    };
  }

  private isSupported(type: string): type is MediaWebhookEvent['type'] {
    return [
      'room_started',
      'room_finished',
      'participant_joined',
      'participant_left',
      'participant_connection_aborted',
      'egress_started',
      'egress_updated',
      'egress_ended',
    ].includes(type);
  }
}

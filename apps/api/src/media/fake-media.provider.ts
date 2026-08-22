import { Injectable } from '@nestjs/common';
import type {
  CreateRoomOptions,
  JoinToken,
  MediaProvider,
  MediaWebhookEvent,
  StartRecordingOptions,
} from './media-provider';

@Injectable()
export class FakeMediaProvider implements MediaProvider {
  readonly kind = 'fake' as const;
  readonly rooms = new Set<string>();
  readonly issuedTokens: JoinToken[] = [];
  readonly recordings = new Map<string, string>();
  readonly endedRooms: string[] = [];
  shouldFail: 'create' | 'token' | 'recording' | 'end' | null = null;

  createRoom(options: CreateRoomOptions) {
    this.failIf('create');
    const roomName = `consultation-${options.callId}`;
    this.rooms.add(roomName);
    return Promise.resolve({ roomName });
  }

  issueToken(params: {
    roomName: string;
    identity: string;
    name: string;
    role: 'host' | 'participant' | 'observer';
    canPublish: boolean;
    canSubscribe: boolean;
    canPublishData: boolean;
  }): Promise<JoinToken> {
    this.failIf('token');
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
    const result: JoinToken = {
      token: `fake.${params.roomName}.${params.identity}.${params.role}`,
      url: 'ws://fake-media.invalid',
      roomName: params.roomName,
      identity: params.identity,
      provider: this.kind,
      expiresAt,
    };
    this.issuedTokens.push(result);
    return Promise.resolve(result);
  }

  startRecording(roomName: string, options: StartRecordingOptions) {
    this.failIf('recording');
    const existing = this.recordings.get(roomName);
    if (existing) return Promise.resolve({ egressId: existing });
    const egressId = `EG_fake_${options.assetId}`;
    this.recordings.set(roomName, egressId);
    return Promise.resolve({ egressId });
  }

  stopRecording(egressId: string) {
    void egressId;
    this.failIf('recording');
    return Promise.resolve();
  }

  endRoom(roomName: string) {
    this.failIf('end');
    this.rooms.delete(roomName);
    this.endedRooms.push(roomName);
    return Promise.resolve();
  }

  getRoomState(roomName: string) {
    const exists = this.rooms.has(roomName);
    return Promise.resolve({ exists, participantCount: exists ? 1 : 0 });
  }

  verifyWebhook(
    rawBody: Buffer,
    authorization?: string,
  ): Promise<MediaWebhookEvent> {
    if (authorization !== 'Bearer fake-media-webhook') {
      throw new Error('Invalid fake media webhook authorization');
    }
    const parsed = JSON.parse(rawBody.toString('utf8')) as Record<
      string,
      unknown
    >;
    if (!parsed.eventId || !parsed.type || !parsed.roomName) {
      throw new Error('Invalid fake media webhook body');
    }
    const occurredAt = parsed.occurredAt;
    return Promise.resolve({
      ...(parsed as unknown as MediaWebhookEvent),
      occurredAt:
        typeof occurredAt === 'string' || typeof occurredAt === 'number'
          ? new Date(occurredAt)
          : new Date(),
    });
  }

  private failIf(operation: NonNullable<FakeMediaProvider['shouldFail']>) {
    if (this.shouldFail === operation) {
      throw new Error(`Fake media provider ${operation} failure`);
    }
  }
}

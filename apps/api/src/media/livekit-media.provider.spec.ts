import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { AccessToken, TokenVerifier } from 'livekit-server-sdk';
import { LiveKitMediaProvider } from './livekit-media.provider';

describe('LiveKitMediaProvider', () => {
  const values: Record<string, string | number> = {
    LIVEKIT_API_URL: 'http://127.0.0.1:7880',
    LIVEKIT_WS_URL: 'ws://127.0.0.1:7880',
    LIVEKIT_API_KEY: 'phase2-test-key',
    LIVEKIT_API_SECRET: 'phase2-test-secret-with-more-than-32-characters',
    LIVEKIT_TOKEN_TTL_SECONDS: 300,
    RECORDING_EGRESS_MOUNT_PATH: '/recordings',
  };
  const config = {
    get: (key: string, fallback?: unknown) => values[key] ?? fallback,
    getOrThrow: (key: string) => {
      const value = values[key];
      if (value === undefined) throw new Error(`Missing ${key}`);
      return value;
    },
  } as ConfigService;

  it('issues a short-lived least-privilege room token', async () => {
    const provider = new LiveKitMediaProvider(config);
    const result = await provider.issueToken({
      roomName: 'consultation-call-1',
      identity: 'user:00000000-0000-4000-8000-000000000001',
      name: 'Test Operator',
      role: 'participant',
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
    const grants = await new TokenVerifier(
      String(values.LIVEKIT_API_KEY),
      String(values.LIVEKIT_API_SECRET),
    ).verify(result.token);
    expect(grants.video).toMatchObject({
      roomJoin: true,
      room: 'consultation-call-1',
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
    expect(grants.exp! - grants.nbf!).toBeLessThanOrEqual(300);
    expect(result).toMatchObject({
      provider: 'livekit',
      url: 'ws://127.0.0.1:7880',
    });
  });

  it('keeps device data publishing disabled', async () => {
    const provider = new LiveKitMediaProvider(config);
    const result = await provider.issueToken({
      roomName: 'consultation-call-1',
      identity: 'device:00000000-0000-4000-8000-000000000002',
      name: 'Headset 2',
      role: 'participant',
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
    });
    const grants = await new TokenVerifier(
      String(values.LIVEKIT_API_KEY),
      String(values.LIVEKIT_API_SECRET),
    ).verify(result.token);

    expect(grants.video).toMatchObject({
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
    });
  });

  it('verifies the exact webhook body hash before normalizing the event', async () => {
    const provider = new LiveKitMediaProvider(config);
    const body = JSON.stringify({
      event: 'participant_joined',
      room: { name: 'consultation-call-1' },
      participant: {
        identity: 'user:00000000-0000-4000-8000-000000000001',
        sid: 'PA_verified',
      },
      id: 'event-verified',
      created_at: Math.floor(Date.now() / 1000),
    });
    const webhookToken = new AccessToken(
      String(values.LIVEKIT_API_KEY),
      String(values.LIVEKIT_API_SECRET),
    );
    webhookToken.sha256 = createHash('sha256').update(body).digest('base64');
    const authorization = await webhookToken.toJwt();

    await expect(
      provider.verifyWebhook(Buffer.from(body), authorization),
    ).resolves.toMatchObject({
      eventId: 'event-verified',
      type: 'participant_joined',
      roomName: 'consultation-call-1',
      participant: { sid: 'PA_verified' },
    });
    await expect(
      provider.verifyWebhook(Buffer.from(body + ' '), authorization),
    ).rejects.toThrow();
  });
});

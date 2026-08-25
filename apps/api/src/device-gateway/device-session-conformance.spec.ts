import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function headsetSource(file: string) {
  return readFileSync(
    resolve(
      process.cwd(),
      '../headset-android/app/src/main/java/com/fieldline/headset',
      file,
    ),
    'utf8',
  );
}

describe('RealWear session lifecycle conformance', () => {
  const client = headsetSource('FieldlineClient.kt');
  const activity = headsetSource('MainActivity.kt');
  const models = headsetSource('Models.kt');

  it('retains HTTP status and parses the nested API error envelope', () => {
    expect(client).toContain('class FieldlineException(');
    expect(client).toContain('val status: Int');
    expect(client).toContain('val code: String');
    expect(client).toContain('optJSONObject("error")');
    expect(client).toContain('envelope?.optString("message")');
  });

  it('tracks expiry and serializes refresh with bounded retry', () => {
    expect(client).toContain('accessTokenExpiresAtMillis');
    expect(client).toContain('MAX_TOKEN_SKEW_MILLIS = 120_000L');
    expect(client).toContain('private val refreshMutex = Mutex()');
    expect(client).toContain('refreshMutex.withLock');
    expect(client).toContain('retryAfterRefresh = false');
    expect(client).toContain('refreshRejectedAccessToken(requestToken)');
  });

  it('guards socket generations and applies bounded full-jitter reconnect', () => {
    expect(client).toContain('gatewayGeneration');
    expect(client).toContain('isCurrent(webSocket, generation)');
    expect(client).toContain('Random.nextLong(ceiling)');
    expect(client).toContain('MIN_RECONNECT_DELAY_MILLIS = 1_000L');
    expect(client).toContain('MAX_RECONNECT_DELAY_MILLIS = 30_000L');
    expect(client).toContain('reconnectAttempt = 0');
  });

  it('treats explicit revocation as terminal and other closes as retryable', () => {
    expect(client).toContain('4001 -> terminateRevokedCredential()');
    expect(client).toContain('4000 -> scheduleReconnect(generation)');
    expect(client).toContain('terminateRevokedCredential()');
    expect(client).toContain('scheduleReconnect(generation)');
  });

  it('waits for gateway.ready and honors its heartbeat interval', () => {
    const readyIndex = client.indexOf(
      'event.optString("type") == "gateway.ready"',
    );
    const heartbeatIndex = client.indexOf('scheduleAtFixedRate', readyIndex);
    expect(readyIndex).toBeGreaterThan(-1);
    expect(heartbeatIndex).toBeGreaterThan(readyIndex);
    expect(client).toContain('optLong("heartbeatIntervalSeconds", 30)');
  });

  it('derives runtime identity and sends headset hardware metadata', () => {
    expect(activity).toContain('Settings.Secure.ANDROID_ID');
    expect(activity).toContain('BuildConfig.WORKSPACE');
    expect(activity).not.toContain('DEVICE_IDENTIFIER');
    expect(activity).toContain('.put("manufacturer", Build.MANUFACTURER)');
    expect(activity).toContain('.put("model", Build.MODEL)');
    expect(activity).toContain('hardwareProfile()');
  });

  it('uses one command mapping for rendering and WearHF registration', () => {
    expect(activity).toContain('private fun commandsFor(');
    expect(activity).toContain('val commands = commandsFor(screen)');
    expect(activity).toContain('commandsFor(value).forEach');
    expect(models).toContain('val commands: List<String>');
    expect(activity).not.toContain('Say \\"Try again\\"');
  });
});

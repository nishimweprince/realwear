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

describe('RealWear agenda contract', () => {
  it('sends the selected normalized agenda on device-originated calls', () => {
    const source = headsetSource('FieldlineClient.kt');
    expect(source).toContain(
      'startCall(userIds: List<String>, agenda: String)',
    );
    expect(source).toContain('.put("agenda", agenda.trim())');
  });

  it('parses ring agendas and renders them before acceptance', () => {
    const source = headsetSource('MainActivity.kt');
    expect(source).toContain(
      'payload.optString("agenda", "Agenda not recorded")',
    );
    expect(source.indexOf('line(value.agenda, 34')).toBeLessThan(
      source.indexOf(
        'commandsFor(value).forEach',
        source.indexOf('is HeadsetScreen.Ring'),
      ),
    );
  });

  it('offers literal WearHF quick-agenda commands and keeps the selection on the waiting screen', () => {
    const source = headsetSource('MainActivity.kt');
    expect(source).toContain('command == "Agenda ${it.command}"');
    expect(source).toContain(
      'HeadsetScreen.Waiting(name, agenda, "Calling · waiting for answer")',
    );
    expect(source).toContain('root.addView(line(value.agenda, 34');
    expect(source).toContain('QuickAgenda("equipment inspection"');
  });
});

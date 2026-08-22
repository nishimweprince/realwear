import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateCallDto, DeviceCreateCallDto } from './call.dto';

function validateAgenda(
  type: typeof CreateCallDto | typeof DeviceCreateCallDto,
  agenda: unknown,
) {
  const dto = plainToInstance(type, {
    agenda,
    mode: 'video',
    consentAcknowledged: false,
    invitedUserIds: [],
  });
  return { dto, errors: validateSync(dto) };
}

describe.each([
  ['portal', CreateCallDto],
  ['device', DeviceCreateCallDto],
] as const)('%s call agenda validation', (_, type) => {
  it('trims a valid agenda', () => {
    const { dto, errors } = validateAgenda(type, '  Inspect pump seal  ');

    expect(errors).toHaveLength(0);
    expect(dto.agenda).toBe('Inspect pump seal');
  });

  it.each([undefined, '', '   '])(
    'rejects a missing or blank agenda',
    (agenda) => {
      const { errors } = validateAgenda(type, agenda);

      expect(errors.some((error) => error.property === 'agenda')).toBe(true);
    },
  );

  it('rejects non-string coercion', () => {
    const { errors } = validateAgenda(type, 42);

    expect(errors[0].constraints).toMatchObject({
      isString: 'Agenda must be text',
    });
  });

  it('rejects agendas longer than 500 characters', () => {
    const { errors } = validateAgenda(type, 'a'.repeat(501));

    expect(errors[0].constraints).toMatchObject({
      maxLength: 'Agenda must be 500 characters or fewer',
    });
  });
});

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateContactDto } from './contact.dto';

function validate(payload: Record<string, unknown>) {
  const dto = plainToInstance(CreateContactDto, {
    displayName: 'Field Contact',
    ...payload,
  });
  return { dto, errors: validateSync(dto) };
}

describe('CreateContactDto phone', () => {
  it('stores a submitted number in E.164', () => {
    const { dto, errors } = validate({ phone: '+1 (312) 555-0142' });
    expect(errors).toHaveLength(0);
    expect(dto.phone).toBe('+13125550142');
  });

  it('rejects a number that cannot be dialed', () => {
    const { errors } = validate({ phone: '+1 555' });
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('phone');
  });

  it('rejects a number without a country calling code', () => {
    const { errors } = validate({ phone: '3125550142' });
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('phone');
  });

  it('accepts a contact with no number on file', () => {
    expect(validate({ phone: '' }).errors).toHaveLength(0);
    expect(validate({}).errors).toHaveLength(0);
  });
});

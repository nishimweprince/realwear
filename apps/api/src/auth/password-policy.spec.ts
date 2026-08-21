import { BadRequestException } from '@nestjs/common';
import { assertPasswordPolicy } from './password-policy';

describe('assertPasswordPolicy', () => {
  it('accepts spaces and password-manager generated values', () => {
    expect(() =>
      assertPasswordPolicy('correct horse battery staple'),
    ).not.toThrow();
    expect(() => assertPasswordPolicy('x'.repeat(128))).not.toThrow();
  });

  it('enforces only the centralized 12–128 character boundary', () => {
    expect(() => assertPasswordPolicy('x'.repeat(11))).toThrow(
      BadRequestException,
    );
    expect(() => assertPasswordPolicy('x'.repeat(129))).toThrow(
      BadRequestException,
    );
  });
});

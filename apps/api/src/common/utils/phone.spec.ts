import { normalizePhoneNumber } from './phone';

describe('normalizePhoneNumber', () => {
  it('rewrites a dialable number to E.164', () => {
    expect(normalizePhoneNumber('+1 312 555 0142')).toBe('+13125550142');
    expect(normalizePhoneNumber(' +250 788 123 456 ')).toBe('+250788123456');
  });

  it('treats a blank number as no number on file', () => {
    expect(normalizePhoneNumber('')).toBeUndefined();
    expect(normalizePhoneNumber('   ')).toBeUndefined();
  });

  it('passes through values validation has to reject', () => {
    expect(normalizePhoneNumber('3125550142')).toBe('3125550142');
    expect(normalizePhoneNumber('+1 999')).toBe('+1 999');
    expect(normalizePhoneNumber(42)).toBe(42);
  });
});

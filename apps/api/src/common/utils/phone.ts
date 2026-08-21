import { parsePhoneNumberFromString } from 'libphonenumber-js';

/**
 * Canonicalizes a submitted number to E.164 so a contact reached from the
 * control plane dials the same way regardless of how it was typed. Values that
 * cannot be parsed are passed through untouched for validation to reject.
 */
export function normalizePhoneNumber(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = parsePhoneNumberFromString(trimmed);
  return parsed?.isValid() ? parsed.number : trimmed;
}

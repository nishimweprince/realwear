import {
  formatPhoneNumberIntl,
  isValidPhoneNumber,
} from "react-phone-number-input";

/**
 * Formats a stored number for display. Records written before numbers were
 * normalized are shown as they were entered rather than dropped.
 */
export function formatPhone(value?: string | null) {
  if (!value) return "";
  return formatPhoneNumberIntl(value) || value;
}

/**
 * A blank number means the contact has none on file; anything else has to be a
 * number that can actually be dialed in the selected country.
 */
export function isPhoneValid(value: string) {
  return value.trim() === "" || isValidPhoneNumber(value);
}
